// Test delle regole di sicurezza sull'emulatore Firestore.
// Progetto "demo-scriptanavigant": il prefisso demo- garantisce che non si tocchi la produzione.
// Si eseguono con: npm run test:regole
//
// L'ospite usa firestore/lite, lo stesso SDK del sito: ogni lettura è una
// richiesta indipendente. Con l'SDK completo (connessione persistente)
// l'emulatore continuava a rifiutare la lettura anche dopo l'arrivo.
// I dati di partenza si preparano invece con l'SDK completo fornito da
// @firebase/rules-unit-testing, a regole disattivate (prefisso F.).
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import * as F from 'firebase/firestore';
import { initializeApp } from 'firebase/app';
import {
  getFirestore, connectFirestoreEmulator,
  doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  writeBatch, serverTimestamp, Timestamp,
} from 'firebase/firestore/lite';

const ANNO = 31536000;
const C = 'Ab3dEf7hIj1lMn0p'; // codice di prova
const ALTRO = 'Zz9yXx8wVv7uTt6s'; // codice che non esiste

let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-scriptanavigant',
    firestore: {
      rules: readFileSync(fileURLToPath(new URL('../firestore.rules', import.meta.url)), 'utf8'),
    },
  });
});
after(() => env?.cleanup());
beforeEach(() => env.clearFirestore());

// --- utilità ---------------------------------------------------------------

let numeroOspite = 0;
/** Un visitatore del sito: client Lite nuovo, non autenticato. */
function ospite() {
  const [host, porta] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  const app = initializeApp({ projectId: 'demo-scriptanavigant' }, `ospite-${++numeroOspite}`);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, host, Number(porta));
  return db;
}
const fa = (secondi) => Timestamp.fromMillis(Date.now() - secondi * 1000);
const faF = (secondi) => F.Timestamp.fromMillis(Date.now() - secondi * 1000);
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));
const bottigliaRef = (db, codice = C) => doc(db, 'bottiglie', codice);
const messaggioRef = (db, numero, codice = C) => doc(db, 'bottiglie', codice, 'messaggi', String(numero));

/** Prepara i dati ignorando le regole (come fa lo script genera-codici). */
async function prepara(bottiglia, messaggi = {}, codice = C) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await F.setDoc(F.doc(db, 'bottiglie', codice), bottiglia);
    for (const [numero, m] of Object.entries(messaggi)) {
      await F.setDoc(F.doc(db, 'bottiglie', codice, 'messaggi', numero), m);
    }
  });
}

/** Legge ignorando le regole, per verificare l'esito di una scrittura. */
async function leggiAdmin(percorso) {
  let dati;
  await env.withSecurityRulesDisabled(async (ctx) => {
    const s = await F.getDoc(F.doc(ctx.firestore(), percorso));
    dati = s.exists() ? s.data() : undefined;
  });
  return dati;
}

const nuova = (durataSecondi = ANNO) => prepara({ viaggio: 0, partenza: null, durataSecondi });

const inViaggio = () => prepara(
  { viaggio: 1, partenza: faF(60), durataSecondi: ANNO },
  { 1: { testo: 'in viaggio', creato: faF(60) } },
);

const arrivata = () => prepara(
  { viaggio: 1, partenza: faF(ANNO + 60), durataSecondi: ANNO },
  { 1: { testo: 'primo messaggio', creato: faF(ANNO + 60) } },
);

/** Il lancio come lo farà il sito: una sola scrittura atomica. */
function lancio(db, viaggioAttuale, testo, { codice = C, numero, messaggio = {}, bottiglia = {} } = {}) {
  const b = writeBatch(db);
  b.set(messaggioRef(db, numero ?? viaggioAttuale + 1, codice), { testo, creato: serverTimestamp(), ...messaggio });
  b.update(bottigliaRef(db, codice), { viaggio: viaggioAttuale + 1, partenza: serverTimestamp(), ...bottiglia });
  return b.commit();
}

// --- devono riuscire -------------------------------------------------------

describe('devono riuscire', () => {
  test('primo lancio di una bottiglia mai usata', async () => {
    await nuova();
    await assertSucceeds(lancio(ospite(), 0, 'Auguri dottore!'));
    const b = await leggiAdmin(`bottiglie/${C}`);
    assert.equal(b.viaggio, 1);
    assert.ok(b.partenza instanceof F.Timestamp);
    assert.equal(b.durataSecondi, ANNO);
  });

  test('lettura dello stato conoscendo il codice', async () => {
    await inViaggio();
    const s = await assertSucceeds(getDoc(bottigliaRef(ospite())));
    assert.equal(s.data().viaggio, 1);
  });

  test('lettura dello stato di un codice inesistente: permessa, documento assente', async () => {
    const s = await assertSucceeds(getDoc(bottigliaRef(ospite(), ALTRO)));
    assert.equal(s.exists(), false);
  });

  test('lettura del messaggio dopo l\'arrivo', async () => {
    await arrivata();
    const s = await assertSucceeds(getDoc(messaggioRef(ospite(), 1)));
    assert.equal(s.data().testo, 'primo messaggio');
  });

  test('nuovo lancio dopo l\'arrivo, con il vecchio messaggio ancora leggibile', async () => {
    await arrivata();
    const db = ospite();
    await assertSucceeds(lancio(db, 1, 'secondo messaggio'));
    assert.equal((await leggiAdmin(`bottiglie/${C}`)).viaggio, 2);
    const vecchio = await assertSucceeds(getDoc(messaggioRef(db, 1)));
    assert.equal(vecchio.data().testo, 'primo messaggio');
    await assertFails(getDoc(messaggioRef(db, 2))); // il nuovo è in viaggio
  });

  test('messaggio di 2000 caratteri', async () => {
    await nuova();
    await assertSucceeds(lancio(ospite(), 0, 'a'.repeat(2000)));
  });

  test('messaggio di 2000 lettere accentate', async () => {
    await nuova();
    await assertSucceeds(lancio(ospite(), 0, 'è'.repeat(2000)));
  });

  test('messaggio di 2000 unità UTF-16 fatto di emoji (limite del browser)', async () => {
    await nuova();
    const testo = '😀'.repeat(1000);
    assert.equal(testo.length, 2000);
    await assertSucceeds(lancio(ospite(), 0, testo));
  });

  test('con durata di 2 secondi: lettura rifiutata subito, riuscita dopo l\'attesa', async () => {
    await nuova(2);
    const db = ospite();
    await assertSucceeds(lancio(db, 0, 'messaggio veloce'));
    await assertFails(getDoc(messaggioRef(db, 1)));
    await attendi(2500);
    const s = await assertSucceeds(getDoc(messaggioRef(db, 1)));
    assert.equal(s.data().testo, 'messaggio veloce');
  });

  test('due lanci simultanei sulla stessa bottiglia: ne passa uno solo', async () => {
    await nuova();
    const esiti = await Promise.allSettled([
      lancio(ospite(), 0, 'primo ospite'),
      lancio(ospite(), 0, 'secondo ospite'),
    ]);
    assert.equal(esiti.filter((e) => e.status === 'fulfilled').length, 1);
    assert.equal((await leggiAdmin(`bottiglie/${C}`)).viaggio, 1);
  });

  for (const s of [15724800, 31536000, 63072000]) {
    test(`lancio con durata ${s}`, async () => {
      await nuova();
      await assertSucceeds(lancio(ospite(), 0, 'ciao', { bottiglia: { durataSecondi: s } }));
      assert.equal((await leggiAdmin(`bottiglie/${C}`)).durataSecondi, s);
    });
  }

  for (const s of [60, 120, 240]) {
    test(`bottiglia di prova con durata ${s}`, async () => {
      await nuova(120);
      await assertSucceeds(lancio(ospite(), 0, 'ciao', { bottiglia: { durataSecondi: s } }));
    });
  }

  test('lancio senza durataSecondi (sito vecchio in cache)', async () => {
    await nuova();
    await assertSucceeds(lancio(ospite(), 0, 'ciao'));
  });
});

// --- devono essere rifiutati ----------------------------------------------

describe('devono essere rifiutati', () => {
  test('lettura del messaggio durante il viaggio', async () => {
    await inViaggio();
    await assertFails(getDoc(messaggioRef(ospite(), 1)));
  });

  test('nuovo lancio durante il viaggio', async () => {
    await inViaggio();
    await assertFails(lancio(ospite(), 1, 'troppo presto'));
  });

  test('secondo lancio di chi aveva ancora lo stato vecchio', async () => {
    await nuova();
    await assertSucceeds(lancio(ospite(), 0, 'primo ospite'));
    await assertFails(lancio(ospite(), 0, 'secondo ospite'));
    assert.equal((await leggiAdmin(`bottiglie/${C}/messaggi/1`)).testo, 'primo ospite');
  });

  test('elenco delle bottiglie', async () => {
    await arrivata();
    await assertFails(getDocs(collection(ospite(), 'bottiglie')));
  });

  test('elenco dei messaggi', async () => {
    await arrivata();
    await assertFails(getDocs(collection(ospite(), 'bottiglie', C, 'messaggi')));
  });

  test('creazione di una bottiglia', async () => {
    await assertFails(setDoc(bottigliaRef(ospite(), ALTRO), { viaggio: 0, partenza: null, durataSecondi: ANNO }));
  });

  test('lancio su un codice inesistente', async () => {
    await assertFails(lancio(ospite(), 0, 'nel vuoto', { codice: ALTRO }));
    const db = ospite();
    const b = writeBatch(db);
    b.set(messaggioRef(db, 1, ALTRO), { testo: 'nel vuoto', creato: serverTimestamp() });
    b.set(bottigliaRef(db, ALTRO), { viaggio: 1, partenza: serverTimestamp(), durataSecondi: ANNO });
    await assertFails(b.commit());
  });

  test('modifica di una bottiglia', async () => {
    await arrivata();
    await assertFails(updateDoc(bottigliaRef(ospite()), { viaggio: 5 }));
    await assertFails(updateDoc(bottigliaRef(ospite()), { partenza: serverTimestamp() }));
  });

  test('cancellazione di una bottiglia', async () => {
    await arrivata();
    await assertFails(deleteDoc(bottigliaRef(ospite())));
  });

  test('modifica di un messaggio', async () => {
    await arrivata();
    await assertFails(updateDoc(messaggioRef(ospite(), 1), { testo: 'riscritto' }));
    await assertFails(setDoc(messaggioRef(ospite(), 1), { testo: 'riscritto', creato: serverTimestamp() }));
  });

  test('cancellazione di un messaggio', async () => {
    await arrivata();
    await assertFails(deleteDoc(messaggioRef(ospite(), 1)));
  });

  test('cambio di durataSecondi', async () => {
    await nuova();
    await assertFails(lancio(ospite(), 0, 'ciao', { bottiglia: { durataSecondi: 1 } }));
    await assertFails(updateDoc(bottigliaRef(ospite()), { durataSecondi: 1 }));
  });

  test('durata fuori elenco', async () => {
    await nuova();
    await assertFails(lancio(ospite(), 0, 'ciao', { bottiglia: { durataSecondi: 86400 } }));
  });

  test('bottiglia vera con durata di prova', async () => {
    await nuova();
    await assertFails(lancio(ospite(), 0, 'ciao', { bottiglia: { durataSecondi: 120 } }));
  });

  test('bottiglia di prova con durata vera', async () => {
    await nuova(120);
    await assertFails(lancio(ospite(), 0, 'ciao', { bottiglia: { durataSecondi: 31536000 } }));
  });

  test('partenza con data diversa dall\'ora del server', async () => {
    await nuova();
    await assertFails(lancio(ospite(), 0, 'ciao', { bottiglia: { partenza: fa(ANNO + 60) } }));
    await assertFails(lancio(ospite(), 0, 'ciao', { bottiglia: { partenza: Timestamp.now() } }));
  });

  test('creato con data diversa dall\'ora del server', async () => {
    await nuova();
    await assertFails(lancio(ospite(), 0, 'ciao', { messaggio: { creato: fa(60) } }));
  });

  test('lancio senza messaggio', async () => {
    await nuova();
    await assertFails(updateDoc(bottigliaRef(ospite()), { viaggio: 1, partenza: serverTimestamp() }));
  });

  test('messaggio senza lancio', async () => {
    await nuova();
    await assertFails(setDoc(messaggioRef(ospite(), 1), { testo: 'ciao', creato: serverTimestamp() }));
    await arrivata();
    await assertFails(setDoc(messaggioRef(ospite(), 2), { testo: 'ciao', creato: serverTimestamp() }));
  });

  test('numero di viaggio saltato', async () => {
    await nuova();
    const db = ospite();
    const b = writeBatch(db);
    b.set(messaggioRef(db, 2), { testo: 'salto', creato: serverTimestamp() });
    b.update(bottigliaRef(db), { viaggio: 2, partenza: serverTimestamp() });
    await assertFails(b.commit());
  });

  test('messaggio con numero diverso dal viaggio', async () => {
    await nuova();
    await assertFails(lancio(ospite(), 0, 'numero sbagliato', { numero: 7 }));
    await assertFails(lancio(ospite(), 0, 'zero iniziale', { numero: '01' }));
  });

  test('messaggio intruso nello stesso lancio', async () => {
    await nuova();
    const db = ospite();
    const b = writeBatch(db);
    b.set(messaggioRef(db, 1), { testo: 'uno', creato: serverTimestamp() });
    b.set(messaggioRef(db, 7), { testo: 'intruso', creato: serverTimestamp() });
    b.update(bottigliaRef(db), { viaggio: 1, partenza: serverTimestamp() });
    await assertFails(b.commit());
  });

  test('testo vuoto', async () => {
    await nuova();
    await assertFails(lancio(ospite(), 0, ''));
  });

  test('testo di 2001 caratteri', async () => {
    await nuova();
    await assertFails(lancio(ospite(), 0, 'a'.repeat(2001)));
  });

  test('testo che non è una stringa', async () => {
    await nuova();
    await assertFails(lancio(ospite(), 0, 12345));
  });

  test('campi extra nel messaggio', async () => {
    await nuova();
    await assertFails(lancio(ospite(), 0, 'ciao', { messaggio: { autore: 'Mario' } }));
  });

  test('campi extra nella bottiglia', async () => {
    await nuova();
    await assertFails(lancio(ospite(), 0, 'ciao', { bottiglia: { nota: 'extra' } }));
  });

  test('lettura e scrittura in qualsiasi altra raccolta', async () => {
    await arrivata();
    await env.withSecurityRulesDisabled(async (ctx) => {
      await F.setDoc(F.doc(ctx.firestore(), 'altro', 'x'), { a: 1 });
      await F.setDoc(F.doc(ctx.firestore(), 'bottiglie', C, 'segreti', 'x'), { a: 1 });
    });
    const db = ospite();
    await assertFails(getDoc(doc(db, 'altro', 'x')));
    await assertFails(getDocs(collection(db, 'altro')));
    await assertFails(setDoc(doc(db, 'altro', 'y'), { a: 1 }));
    await assertFails(getDoc(doc(db, 'bottiglie', C, 'segreti', 'x')));
    await assertFails(setDoc(doc(db, 'bottiglie', C, 'segreti', 'y'), { a: 1 }));
  });
});

// --- registro pubblico del mare ---------------------------------------------

const M = 'Mare0123456789abcdEF'; // id del registro (20 caratteri, non deriva dal codice)
const mareRef = (db, id = M) => doc(db, 'mare', id);

/** Prepara una voce del registro ignorando le regole (come fa lo script collega-mare). */
async function preparaMare(dati = { partenza: null, durataSecondi: ANNO }, id = M) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await F.setDoc(F.doc(ctx.firestore(), 'mare', id), dati);
  });
}

/** Bottiglia mai lanciata collegata al registro. */
async function nuovaCollegata() {
  await prepara({ viaggio: 0, partenza: null, durataSecondi: ANNO, mare: M });
  await preparaMare();
}

describe('registro del mare', () => {
  test('si legge e si elenca', async () => {
    await preparaMare();
    await assertSucceeds(getDoc(mareRef(ospite())));
    await assertSucceeds(getDocs(collection(ospite(), 'mare')));
  });

  test('aggiornamento con ora del server e durata ammessa', async () => {
    await preparaMare();
    await assertSucceeds(updateDoc(mareRef(ospite()), { partenza: serverTimestamp(), durataSecondi: 31536000 }));
  });

  test('lancio che aggiorna anche il registro', async () => {
    await nuovaCollegata();
    const db = ospite();
    const b = writeBatch(db);
    b.set(messaggioRef(db, 1), { testo: 'ciao', creato: serverTimestamp() });
    b.update(bottigliaRef(db), { viaggio: 1, partenza: serverTimestamp(), durataSecondi: 63072000 });
    b.update(mareRef(db), { partenza: serverTimestamp(), durataSecondi: 63072000 });
    await assertSucceeds(b.commit());
    assert.equal((await leggiAdmin(`mare/${M}`)).durataSecondi, 63072000);
  });

  test('lancio senza toccare il registro (sito vecchio in cache)', async () => {
    await nuovaCollegata();
    await assertSucceeds(lancio(ospite(), 0, 'ciao'));
  });

  test('creare o cancellare voci: rifiutato', async () => {
    await preparaMare();
    await assertFails(setDoc(mareRef(ospite(), 'Nuova0123456789abcde'), { partenza: null, durataSecondi: ANNO }));
    await assertFails(deleteDoc(mareRef(ospite())));
  });

  test('durata non ammessa: rifiutato', async () => {
    await preparaMare();
    await assertFails(updateDoc(mareRef(ospite()), { partenza: serverTimestamp(), durataSecondi: 120 }));
  });

  test('campo in più: rifiutato', async () => {
    await preparaMare();
    await assertFails(updateDoc(mareRef(ospite()), { partenza: serverTimestamp(), durataSecondi: ANNO, x: 1 }));
  });

  test('partenza diversa dall\'ora del server: rifiutato', async () => {
    await preparaMare();
    await assertFails(updateDoc(mareRef(ospite()), { partenza: fa(10), durataSecondi: ANNO }));
  });

  test('il lancio non può cambiare il collegamento al registro', async () => {
    await nuovaCollegata();
    await assertFails(lancio(ospite(), 0, 'ciao', { bottiglia: { mare: 'Altro0123456789abcde' } }));
  });
});

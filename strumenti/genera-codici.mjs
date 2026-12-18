// Genera i codici delle bottiglie e le crea nel database.
//
// Uso:
//   node strumenti/genera-codici.mjs --quanti 18 --scorta 2 --base-url https://UTENTE.github.io/scriptanavigant/
//   node strumenti/genera-codici.mjs --prova --base-url https://UTENTE.github.io/scriptanavigant/
// Opzioni:
//   --quanti N     bottiglie per gli invitati
//   --scorta M     bottiglie di scorta (righe con invitato = "scorta")
//   --prova        una sola bottiglia di prova da 120 secondi (numero P1, P2, ...)
//   --base-url U   indirizzo del sito; il link è U?b=CODICE
//   --conferma     senza questa opzione mostra solo il riepilogo e non scrive nulla
//
// Sicurezza:
//   - Salva PRIMA il CSV, POI crea le bottiglie: se si interrompe, rilanciandolo
//     con le stesse opzioni completa solo quelle mancanti.
//   - Non sovrascrive mai una bottiglia esistente (usa create, che fallisce se esiste).
//   - Collega ogni bottiglia vera al registro pubblico del mare (strumenti/mare.mjs);
//     quelle già collegate restano come sono, quelle di prova restano fuori.
//   - Se la variabile FIRESTORE_EMULATOR_HOST è impostata lavora sull'emulatore
//     (progetto demo-scriptanavigant) e scrive in ~/.scriptanavigant/emulatore/.
//   - In produzione usa la chiave ~/.scriptanavigant/chiave-servizio.json, che non viene mai stampata.

import { parseArgs } from 'node:util';
import { randomInt } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { collegaMare } from './mare.mjs';

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const COLONNE = ['numero', 'codice', 'url', 'invitato', 'prova'];
// Durata iniziale: indica solo la famiglia (vera o di prova). Chi lancia sceglie poi
// 6 mesi / 1 anno / 2 anni (prova: 1 / 2 / 4 minuti), come accettano le regole.
const DURATA_VERA = 31536000;
const DURATA_PROVA = 120;

// --- opzioni ---------------------------------------------------------------

const { values: opz } = parseArgs({
  options: {
    quanti: { type: 'string' },
    scorta: { type: 'string', default: '0' },
    prova: { type: 'boolean', default: false },
    'base-url': { type: 'string' },
    conferma: { type: 'boolean', default: false },
  },
});

function esci(messaggio) {
  console.error(`Errore: ${messaggio}`);
  process.exit(1);
}

function intero(nome, valore, minimo) {
  if (!/^\d+$/.test(valore ?? '') || Number(valore) < minimo) esci(`--${nome} deve essere un intero >= ${minimo}`);
  return Number(valore);
}

const baseUrl = opz['base-url'];
if (!baseUrl) esci('serve --base-url, per esempio https://UTENTE.github.io/scriptanavigant/');
let base;
try { base = new URL(baseUrl); } catch { esci(`--base-url non valido: ${baseUrl}`); }
if (base.search || base.hash) esci('--base-url non deve contenere ? o #');
if (!base.pathname.endsWith('/')) base.pathname += '/';

if (opz.prova && opz.quanti !== undefined) esci('usa --prova da solo, senza --quanti');
const quanti = opz.prova ? 0 : intero('quanti', opz.quanti, 1);
const scorta = opz.prova ? 0 : intero('scorta', opz.scorta, 0);
const durataSecondi = opz.prova ? DURATA_PROVA : DURATA_VERA;
const delTipo = (r) => (r.prova === 'si') === opz.prova; // righe gestite da questa esecuzione

// --- ambiente: emulatore o produzione -------------------------------------

const emulatore = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const cartella = join(homedir(), '.scriptanavigant', ...(emulatore ? ['emulatore'] : []));
const fileCsv = join(cartella, 'codici.csv');

let progetto;
if (emulatore) {
  progetto = 'demo-scriptanavigant';
  initializeApp({ projectId: progetto });
} else {
  const fileChiave = join(homedir(), '.scriptanavigant', 'chiave-servizio.json');
  if (!existsSync(fileChiave)) esci(`chiave di servizio non trovata in ${fileChiave}`);
  const chiave = JSON.parse(readFileSync(fileChiave, 'utf8'));
  progetto = chiave.project_id;
  initializeApp({ credential: cert(chiave), projectId: progetto });
}
const db = getFirestore();

// --- CSV --------------------------------------------------------------------

function campoCsv(v) {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

function leggiCsv(testo) {
  const righe = [];
  let riga = [], campo = '', virgolette = false;
  for (let i = 0; i < testo.length; i++) {
    const c = testo[i];
    if (virgolette) {
      if (c === '"' && testo[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') virgolette = false;
      else campo += c;
    } else if (c === '"') virgolette = true;
    else if (c === ',') { riga.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && testo[i + 1] === '\n') i++;
      riga.push(campo); campo = '';
      if (riga.some((x) => x !== '')) righe.push(riga);
      riga = [];
    } else campo += c;
  }
  if (campo !== '' || riga.length) { riga.push(campo); if (riga.some((x) => x !== '')) righe.push(riga); }
  const [intestazione, ...dati] = righe;
  if (!intestazione || intestazione.join(',') !== COLONNE.join(',')) {
    esci(`intestazione inattesa in ${fileCsv}: servono le colonne ${COLONNE.join(',')}`);
  }
  return dati.map((r) => Object.fromEntries(COLONNE.map((k, i) => [k, r[i] ?? ''])));
}

function scriviCsv(righe) {
  mkdirSync(cartella, { recursive: true });
  const testo = [COLONNE.join(','), ...righe.map((r) => COLONNE.map((k) => campoCsv(r[k])).join(','))].join('\n') + '\n';
  const temporaneo = `${fileCsv}.tmp`;
  writeFileSync(temporaneo, testo, 'utf8');
  renameSync(temporaneo, fileCsv);
}

// --- codici -----------------------------------------------------------------

function nuovoCodice() {
  let c = '';
  for (let i = 0; i < 16; i++) c += ALFABETO[randomInt(ALFABETO.length)];
  return c;
}

const link = (codice) => `${base.href}?b=${codice}`;

// --- pianificazione -----------------------------------------------------------

const esistenti = existsSync(fileCsv) ? leggiCsv(readFileSync(fileCsv, 'utf8')) : [];
const usati = new Set(esistenti.map((r) => r.codice));
for (const r of esistenti) {
  if (!/^[A-Za-z0-9]{16}$/.test(r.codice)) esci(`codice non valido nel CSV alla riga numero ${r.numero}`);
}

function codiceUnico() {
  let c;
  do { c = nuovoCodice(); } while (usati.has(c));
  usati.add(c);
  return c;
}

const nuove = [];
if (opz.prova) {
  const n = esistenti.filter((r) => r.prova === 'si').length + 1;
  const codice = codiceUnico();
  nuove.push({ numero: `P${n}`, codice, url: link(codice), invitato: '', prova: 'si' });
} else {
  const definitive = esistenti.filter((r) => r.prova !== 'si');
  const totale = quanti + scorta;
  if (definitive.length === 0) {
    for (let i = 1; i <= totale; i++) {
      const codice = codiceUnico();
      nuove.push({ numero: String(i), codice, url: link(codice), invitato: i > quanti ? 'scorta' : '', prova: 'no' });
    }
  } else if (definitive.length !== totale) {
    esci(`${fileCsv} contiene già ${definitive.length} codici definitivi, ma ne hai chiesti ${totale}. ` +
      'Per completare un\'esecuzione interrotta usa gli stessi numeri.');
  }
}

const tutte = [...esistenti, ...nuove];
const daControllare = tutte.filter(delTipo);

// Quali bottiglie di questo tipo mancano nel database?
const riferimenti = daControllare.map((r) => db.collection('bottiglie').doc(r.codice));
const istantanee = riferimenti.length ? await db.getAll(...riferimenti) : [];
const mancanti = daControllare.filter((_, i) => !istantanee[i].exists);

// --- riepilogo ----------------------------------------------------------------

console.log(`Ambiente:            ${emulatore ? 'EMULATORE' : 'PRODUZIONE'} (progetto ${progetto})`);
console.log(`File codici:         ${fileCsv}${esistenti.length ? ` (già ${esistenti.length} righe)` : ' (nuovo)'}`);
console.log(`Codici nuovi:        ${nuove.length}${opz.prova ? ' (bottiglia di prova, 120 secondi)' : ` (${quanti} invitati + ${scorta} scorta)`}`);
console.log(`Bottiglie da creare: ${mancanti.length} (già presenti: ${daControllare.length - mancanti.length})`);
console.log(`Esempio di link:     ${base.href}?b=${'•'.repeat(16)}`);

if (!opz.conferma) {
  console.log('\nNessuna scrittura: aggiungi --conferma per procedere.');
  process.exit(0);
}

// --- scrittura: prima il CSV, poi il database -------------------------------------

if (nuove.length) {
  scriviCsv(tutte);
  console.log(`CSV salvato: ${fileCsv}`);
}

let create = 0, giaPresenti = 0;
for (const r of mancanti) {
  try {
    await db.collection('bottiglie').doc(r.codice).create({ viaggio: 0, partenza: null, durataSecondi });
    create++;
  } catch (e) {
    if (e.code === 6) giaPresenti++; // ALREADY_EXISTS: non si tocca
    else throw e;
  }
}
console.log(`Bottiglie create: ${create}${giaPresenti ? `, già presenti e lasciate intatte: ${giaPresenti}` : ''}`);

if (!opz.prova) {
  let collegate = 0;
  for (const r of daControllare) if (await collegaMare(db, r.codice) === 'collegata') collegate++;
  console.log(`Collegate al registro del mare: ${collegate}`);
}

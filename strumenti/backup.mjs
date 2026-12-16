// Backup e ripristino di bottiglie e messaggi.
//
// Uso:
//   node strumenti/backup.mjs                                 scarica tutto in ~/.scriptanavigant/backup/AAAA-MM-GG.json
//   node strumenti/backup.mjs --ripristina FILE               mostra cosa ricreerebbe, senza scrivere
//   node strumenti/backup.mjs --ripristina FILE --conferma    ricrea SOLO i documenti mancanti
//
// Il ripristino non tocca mai i documenti esistenti (usa create, che fallisce se esiste).
// Se FIRESTORE_EMULATOR_HOST è impostata lavora sull'emulatore (progetto demo-scriptanavigant)
// e usa ~/.scriptanavigant/emulatore/. In produzione usa ~/.scriptanavigant/chiave-servizio.json,
// che non viene mai stampata.

import { parseArgs } from 'node:util';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

const { values: opz } = parseArgs({
  options: {
    ripristina: { type: 'string' },
    conferma: { type: 'boolean', default: false },
  },
});

function esci(messaggio) {
  console.error(`Errore: ${messaggio}`);
  process.exit(1);
}

// --- ambiente ---------------------------------------------------------------

const emulatore = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const cartella = join(homedir(), '.scriptanavigant', ...(emulatore ? ['emulatore'] : []), 'backup');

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
console.log(`Ambiente: ${emulatore ? 'EMULATORE' : 'PRODUZIONE'} (progetto ${progetto})`);

// --- conversione senza perdite dei timestamp -----------------------------------

function inJson(dati) {
  return Object.fromEntries(Object.entries(dati).map(([k, v]) => [
    k,
    v instanceof Timestamp ? { _timestamp: { secondi: v.seconds, nanosecondi: v.nanoseconds } } : v,
  ]));
}

function daJson(dati) {
  return Object.fromEntries(Object.entries(dati).map(([k, v]) => [
    k,
    v && typeof v === 'object' && v._timestamp ? new Timestamp(v._timestamp.secondi, v._timestamp.nanosecondi) : v,
  ]));
}

// --- backup -------------------------------------------------------------------

async function backup() {
  const copia = { formato: 1, progetto, creato: new Date().toISOString(), bottiglie: {} };
  let nMessaggi = 0;
  const bottiglie = await db.collection('bottiglie').get();
  for (const b of bottiglie.docs) {
    const messaggi = await b.ref.collection('messaggi').get();
    copia.bottiglie[b.id] = {
      dati: inJson(b.data()),
      messaggi: Object.fromEntries(messaggi.docs.map((m) => [m.id, inJson(m.data())])),
    };
    nMessaggi += messaggi.size;
  }
  mkdirSync(cartella, { recursive: true });
  const file = join(cartella, `${copia.creato.slice(0, 10)}.json`);
  writeFileSync(`${file}.tmp`, JSON.stringify(copia, null, 2) + '\n', 'utf8');
  renameSync(`${file}.tmp`, file);
  console.log(`Salvate ${bottiglie.size} bottiglie e ${nMessaggi} messaggi in ${file}`);
}

// --- ripristino -----------------------------------------------------------------

async function ripristina(percorso) {
  const file = resolve(percorso);
  if (!existsSync(file)) esci(`file non trovato: ${file}`);
  const copia = JSON.parse(readFileSync(file, 'utf8'));
  if (copia.formato !== 1 || typeof copia.bottiglie !== 'object') esci('file di backup non riconosciuto');
  if (copia.progetto !== progetto) console.log(`Attenzione: il backup viene dal progetto ${copia.progetto}`);

  const documenti = [];
  for (const [codice, { dati, messaggi }] of Object.entries(copia.bottiglie)) {
    const rif = db.collection('bottiglie').doc(codice);
    documenti.push({ rif, dati: daJson(dati) });
    for (const [numero, m] of Object.entries(messaggi ?? {})) {
      documenti.push({ rif: rif.collection('messaggi').doc(numero), dati: daJson(m) });
    }
  }

  const istantanee = documenti.length ? await db.getAll(...documenti.map((d) => d.rif)) : [];
  const mancanti = documenti.filter((_, i) => !istantanee[i].exists);
  console.log(`Documenti nel backup: ${documenti.length}, mancanti nel database: ${mancanti.length}`);

  if (!opz.conferma) {
    console.log('Nessuna scrittura: aggiungi --conferma per ricreare i mancanti.');
    return;
  }
  let creati = 0, giaPresenti = 0;
  for (const d of mancanti) {
    try {
      await d.rif.create(d.dati);
      creati++;
    } catch (e) {
      if (e.code === 6) giaPresenti++; // ALREADY_EXISTS: non si tocca
      else throw e;
    }
  }
  console.log(`Ricreati ${creati} documenti${giaPresenti ? `, già presenti e lasciati intatti: ${giaPresenti}` : ''}`);
}

if (opz.ripristina) await ripristina(opz.ripristina);
else {
  if (opz.conferma) esci('--conferma serve solo con --ripristina');
  await backup();
}

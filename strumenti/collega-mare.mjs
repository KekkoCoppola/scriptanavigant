// Collega al registro pubblico del mare le bottiglie vere che non lo sono ancora
// (quelle create prima del registro) e ripara i collegamenti rotti (voce mancante, per esempio
// dopo un ripristino dal backup: senza la voce i lanci fallirebbero). Rilanciarlo non cambia nulla.
//
// Uso:
//   node strumenti/collega-mare.mjs              riepilogo, nessuna scrittura
//   node strumenti/collega-mare.mjs --conferma   collega le bottiglie mancanti
//
// Sicurezza:
//   - Senza --conferma legge soltanto.
//   - Per ogni bottiglia crea una voce `mare/{id}` (id casuale, partenza e durata copiate dalla bottiglia)
//     e scrive `mare: id` nella bottiglia, in una transazione. Le bottiglie di prova restano fuori.
//   - Non stampa mai i codici delle bottiglie.
//   - Se la variabile FIRESTORE_EMULATOR_HOST è impostata lavora sull'emulatore (progetto demo-scriptanavigant).
//   - In produzione usa la chiave ~/.scriptanavigant/chiave-servizio.json, che non viene mai stampata.

import { parseArgs } from 'node:util';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { collegaMare } from './mare.mjs';

const { values: opz } = parseArgs({ options: { conferma: { type: 'boolean', default: false } } });

function esci(messaggio) {
  console.error(`Errore: ${messaggio}`);
  process.exit(1);
}

// --- ambiente: emulatore o produzione -------------------------------------

const emulatore = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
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

// --- riepilogo ----------------------------------------------------------------

const bottiglie = (await db.collection('bottiglie').get()).docs;
const idVoci = new Set((await db.collection('mare').select().get()).docs.map((d) => d.id));
const daCollegare = [];
const rotti = [];
let giaCollegate = 0, prova = 0;
for (const d of bottiglie) {
  const b = d.data();
  if (typeof b.mare === 'string') {
    if (idVoci.has(b.mare)) giaCollegate++;
    else rotti.push(d.id);
  } else if (typeof b.durataSecondi !== 'number' || b.durataSecondi < 3600) prova++;
  else daCollegare.push(d.id);
}
const voci = idVoci.size;

console.log(`Ambiente:          ${emulatore ? 'EMULATORE' : 'PRODUZIONE'} (progetto ${progetto})`);
console.log(`Bottiglie:         ${bottiglie.length}`);
console.log(`Già collegate:     ${giaCollegate}`);
console.log(`Di prova (fuori):  ${prova}`);
console.log(`Da collegare:      ${daCollegare.length}`);
console.log(`Da riparare:       ${rotti.length}${rotti.length ? ' (voce mancante: i lanci fallirebbero)' : ''}`);
console.log(`Voci nel registro: ${voci}`);

if (!opz.conferma) {
  console.log('\nNessuna scrittura: aggiungi --conferma per procedere.');
  process.exit(0);
}

// --- scrittura ------------------------------------------------------------------

const esiti = { collegata: 0, ricollegata: 0, 'gia-collegata': 0, prova: 0, mancante: 0 };
for (const codice of [...daCollegare, ...rotti]) esiti[await collegaMare(db, codice)]++;
const intatte = esiti['gia-collegata'] + esiti.prova + esiti.mancante;
console.log(`\nCollegate ora: ${esiti.collegata}, riparate: ${esiti.ricollegata}` +
  (intatte ? ` (cambiate nel frattempo e lasciate intatte: ${intatte})` : ''));

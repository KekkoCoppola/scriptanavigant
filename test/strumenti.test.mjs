// Script del registro del mare: firebase-admin sull'emulatore, come gli script veri.
// Si avvia con `npm run test:regole` (FIRESTORE_EMULATOR_HOST impostato da emulators:exec).

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { collegaMare } from '../strumenti/mare.mjs';

const ANNO = 31536000;
const radice = fileURLToPath(new URL('..', import.meta.url));
let db;
let numero = 0;

before(() => {
  db = getFirestore(initializeApp({ projectId: 'demo-scriptanavigant' }, 'strumenti'));
});

/** Una bottiglia nuova con un codice mai usato in questo file. */
async function bottiglia(dati) {
  const codice = `Strum${String(++numero).padStart(11, '0')}`;
  await db.collection('bottiglie').doc(codice).set(dati);
  return codice;
}
const leggi = async (codice) => (await db.collection('bottiglie').doc(codice).get()).data();
const voci = async () => (await db.collection('mare').count().get()).data().count;

test('bottiglia vera mai lanciata: collegata con una voce anonima', async () => {
  const codice = await bottiglia({ viaggio: 0, partenza: null, durataSecondi: ANNO });
  assert.equal(await collegaMare(db, codice), 'collegata');
  const { mare } = await leggi(codice);
  assert.match(mare, /^[A-Za-z0-9]{20}$/);
  assert.notEqual(mare, codice);
  const voce = (await db.collection('mare').doc(mare).get()).data();
  assert.deepEqual(voce, { partenza: null, durataSecondi: ANNO });
});

test('seconda volta: già collegata, nessuna voce nuova', async () => {
  const codice = await bottiglia({ viaggio: 0, partenza: null, durataSecondi: ANNO });
  await collegaMare(db, codice);
  const prima = await voci();
  assert.equal(await collegaMare(db, codice), 'gia-collegata');
  assert.equal(await voci(), prima);
});

test('bottiglia in viaggio: la voce copia partenza e durata', async () => {
  const partenza = Timestamp.fromMillis(Date.now() - 86400000);
  const codice = await bottiglia({ viaggio: 1, partenza, durataSecondi: 63072000 });
  assert.equal(await collegaMare(db, codice), 'collegata');
  const voce = (await db.collection('mare').doc((await leggi(codice)).mare).get()).data();
  assert.equal(voce.partenza.toMillis(), partenza.toMillis());
  assert.equal(voce.durataSecondi, 63072000);
});

test('bottiglia di prova: resta fuori dal registro', async () => {
  const codice = await bottiglia({ viaggio: 0, partenza: null, durataSecondi: 120 });
  const prima = await voci();
  assert.equal(await collegaMare(db, codice), 'prova');
  assert.equal((await leggi(codice)).mare, undefined);
  assert.equal(await voci(), prima);
});

test('collegamento rotto (voce cancellata o non ripristinata): voce ricreata con lo stesso id', async () => {
  const partenza = Timestamp.fromMillis(Date.now() - 3600000);
  const codice = await bottiglia({ viaggio: 1, partenza, durataSecondi: ANNO, mare: 'Rotto0123456789abcde' });
  assert.equal(await collegaMare(db, codice), 'ricollegata');
  const voce = (await db.collection('mare').doc('Rotto0123456789abcde').get()).data();
  assert.equal(voce.partenza.toMillis(), partenza.toMillis());
  assert.equal(voce.durataSecondi, ANNO);
  assert.equal((await leggi(codice)).mare, 'Rotto0123456789abcde');
  assert.equal(await collegaMare(db, codice), 'gia-collegata');
});

test('codice inesistente: mancante', async () => {
  assert.equal(await collegaMare(db, 'Inesistente00000'), 'mancante');
});

test('collega-mare.mjs: senza --conferma non scrive, con --conferma collega', async () => {
  const codice = await bottiglia({ viaggio: 0, partenza: null, durataSecondi: ANNO });
  const esegui = (...arg) => spawnSync(process.execPath, ['strumenti/collega-mare.mjs', ...arg], {
    cwd: radice, env: process.env, encoding: 'utf8',
  });

  const prova = esegui();
  assert.equal(prova.status, 0, prova.stderr);
  assert.match(prova.stdout, /EMULATORE/);
  assert.match(prova.stdout, /Nessuna scrittura/);
  assert.equal((await leggi(codice)).mare, undefined);
  assert.ok(!prova.stdout.includes(codice), 'i codici non si stampano');

  assert.match(prova.stdout, /Da riparare:\s+\d+/);

  const vero = esegui('--conferma');
  assert.equal(vero.status, 0, vero.stderr);
  assert.match((await leggi(codice)).mare, /^[A-Za-z0-9]{20}$/);
  assert.ok(!vero.stdout.includes(codice), 'i codici non si stampano');
});

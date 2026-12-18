// Test di calcolaStato e codiceValido (funzioni pure, nessun emulatore).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { calcolaStato, codiceValido, LUNGHEZZA_MASSIMA, opzioniDurata, bottiglieInMare, POSTI_MARE } from '../docs/js/stato.js';

const ANNO = 31536000; // 365 giorni in secondi
const PARTENZA = Date.UTC(2027, 0, 1, 12, 0, 0);
const ARRIVO = PARTENZA + ANNO * 1000;
const lanciata = { viaggio: 1, partenza: PARTENZA, durataSecondi: ANNO };

describe('calcolaStato', () => {
  test('mai lanciata: pergamena', () => {
    const s = calcolaStato({ viaggio: 0, partenza: null, durataSecondi: ANNO }, PARTENZA);
    assert.deepEqual(s, { scena: 'pergamena', arrivo: null, progresso: 0 });
  });

  test('appena partita: viaggio, progresso 0', () => {
    const s = calcolaStato(lanciata, PARTENZA);
    assert.equal(s.scena, 'viaggio');
    assert.equal(s.progresso, 0);
    assert.equal(s.arrivo.getTime(), ARRIVO);
  });

  test('a metà: viaggio, progresso 0.5', () => {
    const s = calcolaStato(lanciata, PARTENZA + (ANNO * 1000) / 2);
    assert.equal(s.scena, 'viaggio');
    assert.equal(s.progresso, 0.5);
  });

  test('un istante prima dell\'arrivo: ancora viaggio', () => {
    const s = calcolaStato(lanciata, ARRIVO - 1);
    assert.equal(s.scena, 'viaggio');
    assert.ok(s.progresso < 1 && s.progresso > 0.999);
  });

  test('all\'istante esatto dell\'arrivo: spiaggia', () => {
    const s = calcolaStato(lanciata, ARRIVO);
    assert.deepEqual(s, { scena: 'spiaggia', arrivo: new Date(ARRIVO), progresso: 1 });
  });

  test('molto dopo l\'arrivo: spiaggia', () => {
    const s = calcolaStato(lanciata, ARRIVO + 10 * ANNO * 1000);
    assert.equal(s.scena, 'spiaggia');
    assert.equal(s.progresso, 1);
  });

  test('orologio del telefono prima della partenza: viaggio, progresso 0', () => {
    const s = calcolaStato(lanciata, PARTENZA - 3600 * 1000);
    assert.equal(s.scena, 'viaggio');
    assert.equal(s.progresso, 0);
  });

  test('accetta sia Date sia millisecondi', () => {
    const conDate = calcolaStato(
      { viaggio: 2, partenza: new Date(PARTENZA), durataSecondi: ANNO },
      new Date(PARTENZA + 1000),
    );
    const conMs = calcolaStato({ viaggio: 2, partenza: PARTENZA, durataSecondi: ANNO }, PARTENZA + 1000);
    assert.deepEqual(conDate, conMs);
  });

  test('bottiglia di prova da 120 secondi', () => {
    const prova = { viaggio: 1, partenza: PARTENZA, durataSecondi: 120 };
    assert.equal(calcolaStato(prova, PARTENZA + 60_000).progresso, 0.5);
    assert.equal(calcolaStato(prova, PARTENZA + 120_000).scena, 'spiaggia');
  });

  test('dati incoerenti: errore esplicito', () => {
    assert.throws(() => calcolaStato(null, PARTENZA), TypeError);
    assert.throws(() => calcolaStato({ viaggio: -1, partenza: null, durataSecondi: ANNO }, PARTENZA), TypeError);
    assert.throws(() => calcolaStato({ viaggio: 1.5, partenza: PARTENZA, durataSecondi: ANNO }, PARTENZA), TypeError);
    assert.throws(() => calcolaStato({ viaggio: 1, partenza: null, durataSecondi: ANNO }, PARTENZA), TypeError);
    assert.throws(() => calcolaStato({ viaggio: 1, partenza: PARTENZA, durataSecondi: 0 }, PARTENZA), TypeError);
    assert.throws(() => calcolaStato(lanciata, 'adesso'), TypeError);
  });
});

describe('codiceValido', () => {
  test('16 caratteri alfanumerici: valido', () => {
    assert.equal(codiceValido('Ab3dEf7hIj1lMn0p'), true);
    assert.equal(codiceValido('0000000000000000'), true);
  });

  test('formato sbagliato: non valido', () => {
    for (const c of [
      undefined, null, 42, '',
      'Ab3dEf7hIj1lMn0',   // 15
      'Ab3dEf7hIj1lMn0pq', // 17
      'Ab3dEf7hIj1lMn0-',  // simbolo
      'Ab3dEf7hIj1lMn0à',  // lettera accentata
      ' Ab3dEf7hIj1lMn0p', // spazio
      'Ab3dEf7hIj1lMn0p\n',
    ]) {
      assert.equal(codiceValido(c), false, `atteso non valido: ${JSON.stringify(c)}`);
    }
  });
});

test('limite messaggio allineato alle regole', () => {
  assert.equal(LUNGHEZZA_MASSIMA, 2000);
});

describe('opzioniDurata', () => {
  test('opzioni per bottiglia vera', () => {
    const ora = new Date('2026-12-18T10:00:00Z');
    const o = opzioniDurata(31536000, ora);
    assert.deepEqual(o.map((x) => x.secondi), [15724800, 31536000, 63072000]);
    assert.deepEqual(o.map((x) => x.etichetta), ['6 mesi', '1 anno', '2 anni']);
    assert.equal(o[2].arrivo.getTime(), ora.getTime() + 63072000 * 1000);
  });

  test('opzioni per bottiglia di prova', () => {
    const o = opzioniDurata(120, 0);
    assert.deepEqual(o.map((x) => x.secondi), [60, 120, 240]);
    assert.deepEqual(o.map((x) => x.etichetta), ['1 minuto', '2 minuti', '4 minuti']);
    assert.equal(o[0].arrivo.getTime(), 60000);
  });

  test('opzioni con durata non valida', () => {
    assert.throws(() => opzioniDurata(0, 0), TypeError);
  });
});

describe('bottiglieInMare', () => {
  const ora = Date.UTC(2027, 5, 1);
  const v = (id, giorniFa, durataGiorni = 365) => ({
    id,
    partenza: giorniFa === null ? null : new Date(ora - giorniFa * 86400000),
    durataSecondi: durataGiorni * 86400,
  });

  test('solo le altre in mare, posto stabile', () => {
    const r = bottiglieInMare([v('c', null), v('a', 10), v('b', 400), v('m', 5)], 'm', ora);
    assert.deepEqual(r, { posti: [0], totale: 2 });
  });

  test('la propria non è disegnata né contata due volte', () => {
    assert.deepEqual(bottiglieInMare([v('m', 5)], 'm', ora), { posti: [], totale: 1 });
  });

  test('al massimo 19 posti', () => {
    assert.equal(POSTI_MARE, 19);
    const voci = Array.from({ length: 25 }, (_, i) => v(`id${String(i).padStart(2, '0')}`, 1));
    const r = bottiglieInMare(voci, null, ora);
    assert.equal(r.totale, 26);
    assert.deepEqual(r.posti, Array.from({ length: 19 }, (_, i) => i));
  });

  test('voci malformate ignorate', () => {
    assert.deepEqual(bottiglieInMare([{ id: 'x' }, v('a', 1)], null, ora), { posti: [0], totale: 2 });
  });

  test('il posto non cambia quando altre bottiglie arrivano', () => {
    const prima = bottiglieInMare([v('a', 10), v('b', 10), v('c', 10)], null, ora);
    const dopo = bottiglieInMare([v('a', 400), v('b', 400), v('c', 10)], null, ora);
    assert.deepEqual(prima.posti, [0, 1, 2]);
    assert.deepEqual(dopo, { posti: [2], totale: 2 });
  });
});

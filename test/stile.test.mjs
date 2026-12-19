// Test dello stile: legno per ciò che si tocca, pergamena per ciò che si legge (nessun browser).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { testoArrivo } from '../docs/js/scene/viaggio.js';

const radice = new URL('../docs/', import.meta.url);
const leggi = (percorso) => readFileSync(new URL(percorso, radice), 'utf8');
const base = leggi('css/base.css');
const mondo = leggi('css/mondo.css');

/** Il colore esadecimale di una variabile dichiarata in :root. */
function colore(nome) {
  const radiceCss = /:root\s*\{([\s\S]*?)\}/.exec(base)[1];
  const trovato = new RegExp(`${nome}:\\s*(#[0-9a-f]{6})\\b`, 'i').exec(radiceCss);
  assert.ok(trovato, `${nome} manca in :root`);
  return trovato[1];
}

/** Contrasto WCAG tra due colori esadecimali. */
function contrasto(a, b) {
  const luminanza = (hex) => {
    const [r, g, bl] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [chiaro, scuro] = [luminanza(a), luminanza(b)].sort((x, y) => y - x);
  return (chiaro + 0.05) / (scuro + 0.05);
}

test('contrasto almeno 4,5:1 su legno e pergamena', () => {
  for (const [testo, fondo] of [
    ['--inciso', '--legno'], ['--inciso', '--legno-scuro'], ['--inchiostro', '--legno-chiaro'],
    ['--inchiostro', '--carta'], ['--tenue', '--carta'], ['--errore', '--carta'],
  ]) assert.ok(contrasto(colore(testo), colore(fondo)) >= 4.5, `${testo} su ${fondo}`);
});

test('font nel sito: woff2 veri, leggeri, con licenza', () => {
  for (const nome of ['marck-script', 'im-fell-english']) {
    const f = readFileSync(new URL(`fonts/${nome}.woff2`, radice));
    assert.equal(f.subarray(0, 4).toString('latin1'), 'wOF2');
    assert.ok(f.length < 60_000, `${nome}: ${f.length} byte`);
    assert.match(leggi(`fonts/OFL-${nome}.txt`), /SIL OPEN FONT LICENSE/i);
    assert.ok(base.includes(`../fonts/${nome}.woff2`), `${nome} non usato in base.css`);
  }
  assert.equal(base.match(/font-display:\s*swap/g)?.length, 2);
});

test('nessuna risorsa remota e nessuna variante scura', () => {
  assert.doesNotMatch(base + mondo, /url\(\s*["']?(https?:)?\/\//);
  assert.doesNotMatch(base, /prefers-color-scheme/);
});

test('un cartiglio vuoto non si vede', () => {
  assert.match(base, /\.cartiglio:empty\s*\{[^}]*background:\s*none/);
});

test('mondo.css non ridisegna i tasti e non usa vetro', () => {
  assert.doesNotMatch(mondo, /backdrop-filter/);
  assert.doesNotMatch(mondo, /Segoe Print|Bradley Hand/);
  // i tasti si posizionano qui, ma il loro aspetto sta solo in base.css
  for (const [regola, selettore, corpo] of mondo.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    if (!/button|\.secondario|\.audio\b(?! svg)|\.freccia-pergamena(?! svg)/.test(selettore)) continue;
    assert.doesNotMatch(corpo, /(^|[\s;])(background|color|border|font|box-shadow|text-shadow)[\w-]*:/, regola);
  }
});

test('nelle scene 3D ciò che si legge sta su un cartiglio', () => {
  for (const [file, classi] of Object.entries({
    'comune.js': ["'cartiglio'"],
    'viaggio.js': ["'avviso-mondo cartiglio'", "'data-arrivo cartiglio'", "'contatore-mare cartiglio piccolo'"],
    'spiaggia.js': ["'cartiglio'", "'indicatore-pergamene cartiglio piccolo'", "'freccia-pergamena tondo'"],
    'lancio.js': ["'avviso-mondo cartiglio stato-pergamena in-basso'"],
    'pergamena.js': ["'avviso-mondo cartiglio stato-pergamena'"],
    'caricamento.js': ["'avviso-mondo cartiglio'"],
    'errore.js': ["'pannello-mondo cartiglio'"],
  })) {
    const sorgente = leggi(`js/scene3d/${file}`);
    for (const c of classi) assert.ok(sorgente.includes(c), `${file}: ${c}`);
  }
});

test('la data di arrivo non si spezza a fine riga', () => {
  const testo = testoArrivo(new Date(2027, 6, 26, 13, 34));
  assert.match(testo, /^Arriverà a riva il 26\u00a0luglio\u00a02027 /);
});

test('note ed errori si leggono anche dove la carta disegnata è più scura', () => {
  // #c9a04c: il punto più scuro misurato dietro al testo del foglio
  for (const nome of ['--tenue', '--errore']) assert.ok(contrasto(colore(nome), '#c9a04c') >= 4.5, nome);
});

test('su uno schermo basso i tasti del foglio restano raggiungibili', () => {
  const foglio = /\n\.foglio \{([^}]*)\}/.exec(mondo)[1];
  assert.match(foglio, /overflow: hidden auto/);
});

test('la carta disegnata non si ripete sui cartigli larghi', () => {
  assert.match(base, /var\(--trama-carta\) center \/ max\(24rem, 1\d\d%\) auto/);
});

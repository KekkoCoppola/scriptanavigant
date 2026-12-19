// Test dello stile: legno per ciò che si tocca, pergamena per ciò che si legge (nessun browser).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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

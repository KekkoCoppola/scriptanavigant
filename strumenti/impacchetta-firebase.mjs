// Genera docs/vendor/firebase.js: l'SDK Firebase impacchettato e congelato.
//
// Si esegue UNA volta (npm run impacchetta) e il risultato si committa.
// Il sito poi lo importa così com'è: nessuna CDN, nessuna compilazione.
//
// Esporta solo ciò che serve al sito, dalla versione Lite di Firestore.

import { build } from 'esbuild';
import { readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const destinazione = join(radice, 'docs', 'vendor', 'firebase.js');

const versione = JSON.parse(
  readFileSync(join(radice, 'node_modules', 'firebase', 'package.json'), 'utf8')
).version;

const ingresso = `
export { initializeApp } from 'firebase/app';
export {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  collection,
  getDoc,
  getDocs,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore/lite';
`;

const oggi = new Date().toISOString().slice(0, 10);

await build({
  stdin: { contents: ingresso, resolveDir: radice, loader: 'js', sourcefile: 'ingresso.js' },
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2020'],
  minify: true,
  legalComments: 'eof',
  charset: 'utf8',
  outfile: destinazione,
  banner: {
    js: `// Firebase JS SDK ${versione} (app + firestore/lite), impacchettato il ${oggi}.\n` +
        `// File generato da strumenti/impacchetta-firebase.mjs: non modificarlo a mano.\n` +
        `// Licenza Apache-2.0, vedi i commenti legali in fondo al file.`,
  },
  logLevel: 'warning',
});

const contenuto = readFileSync(destinazione);
const kb = (n) => (n / 1024).toFixed(1) + ' KB';
console.log(`Creato ${destinazione}`);
console.log(`SDK ${versione}: ${kb(statSync(destinazione).size)}, compresso gzip ${kb(gzipSync(contenuto).length)}`);

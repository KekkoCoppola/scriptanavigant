// Genera docs/vendor/three.js: le parti di Three.js usate dal mondo 3D, impacchettate e congelate.
//
// Si esegue quando cambia l'elenco qui sotto (npm run impacchetta:three) e il risultato si committa.
// Il sito poi lo importa così com'è: nessuna CDN, nessuna compilazione.

import { build } from 'esbuild';
import { readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const destinazione = join(radice, 'docs', 'vendor', 'three.js');

const versione = JSON.parse(
  readFileSync(join(radice, 'node_modules', 'three', 'package.json'), 'utf8')
).version;

// Solo ciò che usa docs/js/mondo/. Aggiungere qui un nome prima di usarlo.
const USATI = [
  'WebGLRenderer', 'WebGLRenderTarget', 'Scene', 'PerspectiveCamera', 'OrthographicCamera',
  'Group', 'Mesh', 'Object3D', 'InstancedMesh', 'Points',
  'BufferGeometry', 'BufferAttribute', 'Float32BufferAttribute',
  'PlaneGeometry', 'LatheGeometry', 'CylinderGeometry', 'SphereGeometry', 'ConeGeometry',
  'IcosahedronGeometry', 'DodecahedronGeometry', 'TorusGeometry',
  'MeshStandardMaterial', 'MeshBasicMaterial', 'MeshLambertMaterial', 'MeshDepthMaterial', 'ShaderMaterial', 'PointsMaterial',
  'HemisphereLight', 'DirectionalLight', 'AmbientLight', 'PCFSoftShadowMap', 'PMREMGenerator', 'RGBADepthPacking',
  'Color', 'Fog', 'Vector2', 'Vector3', 'Vector4', 'Quaternion', 'Euler', 'Matrix4', 'MathUtils',
  'Raycaster', 'CanvasTexture', 'DataTexture',
  'DoubleSide', 'BackSide', 'FrontSide',
  'SRGBColorSpace', 'LinearSRGBColorSpace', 'NoColorSpace',
  'ACESFilmicToneMapping', 'NoToneMapping',
  'LinearFilter', 'LinearMipmapLinearFilter', 'NearestFilter',
  'RepeatWrapping', 'ClampToEdgeWrapping',
  'AdditiveBlending', 'NormalBlending',
  'HalfFloatType', 'UnsignedByteType', 'RGBAFormat',
];

const ingresso = `export { ${USATI.join(', ')} } from 'three';\n`;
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
    js: `// Three.js ${versione} (solo le parti usate), impacchettato il ${oggi}.\n` +
        `// File generato da strumenti/impacchetta-three.mjs: non modificarlo a mano.\n` +
        `// Licenza MIT, Copyright 2010-${new Date().getFullYear()} Three.js Authors.`,
  },
  logLevel: 'warning',
});

const contenuto = readFileSync(destinazione);
const kb = (n) => (n / 1024).toFixed(1) + ' KB';
console.log(`Creato ${destinazione}`);
console.log(`Three.js ${versione}: ${kb(statSync(destinazione).size)}, compresso gzip ${kb(gzipSync(contenuto).length)}`);

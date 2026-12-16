// Test della logica pura del mondo 3D (nessun WebGL, nessun browser).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { supportaMondo } from '../docs/js/mondo/supporto.js';
import { deveDisegnare, limitaDensita } from '../docs/js/mondo/ritmo.js';
import { ONDE, altezzaOnda } from '../docs/js/mondo/onde.js';
import {
  RIVA_X, DISTANZA_MIN, DISTANZA_MAX,
  progressoTrascinamento, spingiTappo, forzaLancio, traiettoria,
} from '../docs/js/mondo/gioco.js';
import { prossimoGabbiano } from '../docs/js/mondo/audio.js';
import { glslOnde, glslNormaleOnde } from '../docs/js/mondo/onde.js';
import {
  PENDENZA, FONDO, distanzaRiva, xPerDistanza, altezzaSabbia, glslRiva,
} from '../docs/js/mondo/riva.js';

// Traduce un'espressione GLSL semplice (solo sin, p.x, p.y, uniform scalari) in una funzione JS.
function daGlsl(espressione, nomi) {
  let js = espressione.replace(/\bsin\(/g, 'Math.sin(').replace(/p\.x/g, 'x').replace(/p\.y/g, 'z');
  for (const [glsl, nome] of Object.entries(nomi)) js = js.replaceAll(glsl, nome);
  return new Function('x', 'z', 't', 'lato', 'fase', `return ${js};`);
}

test('glslOnde calcola la stessa altezza di altezzaOnda', () => {
  const corpo = /return ([\s\S]*?);\s*\}/.exec(glslOnde())[1];
  const f = daGlsl(corpo, {});
  for (const [x, z, t] of [[0, 0, 0], [3.7, -2.1, 5.3], [-12, 8, 41.9], [25, -30, 1200.5]]) {
    assert.ok(Math.abs(f(x, z, t) - altezzaOnda(x, z, t)) < 1e-4, `(${x}, ${z}, ${t})`);
  }
});

test('distanzaRiva: positiva sulla sabbia, negativa in acqua, per entrambi i lati', () => {
  for (const fase of [0, 2]) {
    assert.ok(distanzaRiva(-5, 0, { lato: -1, fase }) > 0);
    assert.ok(distanzaRiva(5, 0, { lato: -1, fase }) < 0);
    assert.ok(distanzaRiva(5, 0, { lato: 1, fase }) > 0);
    assert.ok(distanzaRiva(-5, 0, { lato: 1, fase }) < 0);
  }
});

test('xPerDistanza è l\'inversa di distanzaRiva', () => {
  for (const riva of [{ lato: -1, fase: 0 }, { lato: 1, fase: 2 }]) {
    for (const [s, z] of [[2.6, -0.2], [-3, -14], [12, -30]]) {
      assert.ok(Math.abs(distanzaRiva(xPerDistanza(s, z, riva), z, riva) - s) < 1e-9);
    }
  }
});

test('altezzaSabbia vicino all\'acqua è PENDENZA · distanza, e non scende sotto FONDO', () => {
  const riva = { lato: -1, fase: 0 };
  for (const [s, z] of [[0.9, 0], [0, -7], [-4, 3], [-20, -50]]) {
    const x = xPerDistanza(s, z, riva);
    assert.ok(Math.abs(altezzaSabbia(x, z, riva) - Math.max(PENDENZA * s, FONDO)) < 1e-9);
  }
  assert.equal(altezzaSabbia(xPerDistanza(-200, 0, riva), 0, riva), FONDO);
});

test('glslRiva calcola la stessa distanza dalla riva di distanzaRiva', () => {
  const corpo = /float distanzaRiva\(vec2 p\) \{\s*return ([\s\S]*?);\s*\}/.exec(glslRiva())[1];
  const f = daGlsl(corpo, { uLato: 'lato', uFase: 'fase' });
  for (const riva of [{ lato: -1, fase: 0 }, { lato: 1, fase: 2 }]) {
    for (const [x, z] of [[0, 0], [-3.2, 4.4], [7.5, -22]]) {
      assert.ok(Math.abs(f(x, z, 0, riva.lato, riva.fase) - distanzaRiva(x, z, riva)) < 1e-4);
    }
  }
});

test('prossimoGabbiano: ritardo, suono, volume e posizione restano negli intervalli', () => {
  for (const r of [0, 0.5, 0.999]) {
    const g = prossimoGabbiano(() => r);
    assert.ok(g.ritardoMs >= 8000 && g.ritardoMs <= 25000, `ritardo ${g.ritardoMs}`);
    assert.ok([0, 1, 2].includes(g.indice), `indice ${g.indice}`);
    assert.ok(g.volume >= 0.35 && g.volume <= 0.8, `volume ${g.volume}`);
    assert.ok(g.pan >= -0.8 && g.pan <= 0.8, `pan ${g.pan}`);
  }
});

// Finestra finta: riduci movimento e contesti WebGL configurabili.
function finestra({ riduci = false, contesti = [] } = {}) {
  return {
    matchMedia: (q) => ({ matches: riduci && q.includes('prefers-reduced-motion') }),
    document: {
      createElement: () => ({ getContext: (tipo) => (contesti.includes(tipo) ? {} : null) }),
    },
  };
}

test('supportaMondo: falso con riduci movimento anche se WebGL c\'è', () => {
  assert.equal(supportaMondo(finestra({ riduci: true, contesti: ['webgl2'] })), false);
});

test('supportaMondo: falso senza WebGL', () => {
  assert.equal(supportaMondo(finestra({ contesti: [] })), false);
});

test('supportaMondo: vero con webgl2, falso col solo webgl (Three.js richiede WebGL2)', () => {
  assert.equal(supportaMondo(finestra({ contesti: ['webgl2'] })), true);
  assert.equal(supportaMondo(finestra({ contesti: ['webgl'] })), false);
});

test('deveDisegnare rispetta il limite di fotogrammi', () => {
  assert.equal(deveDisegnare(1000, 990, 60), false);
  assert.equal(deveDisegnare(1000, 983, 60), true);
  assert.equal(deveDisegnare(1000, 967, 30), true);
  assert.equal(deveDisegnare(1000, 980, 30), false);
});

test('limitaDensita: massimo 2, massimo 1,5 se lento, mai sopra lo schermo', () => {
  assert.equal(limitaDensita(3, false), 2);
  assert.equal(limitaDensita(3, true), 1.5);
  assert.equal(limitaDensita(1, true), 1);
});

test('altezzaOnda è limitata dalla somma delle ampiezze', () => {
  const massimo = ONDE.reduce((s, o) => s + o.ampiezza, 0);
  for (let x = -20; x <= 20; x += 2.5) {
    for (let z = -20; z <= 20; z += 2.5) {
      for (let t = 0; t < 30; t += 1.7) {
        assert.ok(Math.abs(altezzaOnda(x, z, t)) <= massimo + 1e-9);
      }
    }
  }
});

test('altezzaOnda è continua nel tempo', () => {
  for (let t = 0; t < 10; t += 0.37) {
    assert.ok(Math.abs(altezzaOnda(3, -2, t) - altezzaOnda(3, -2, t + 0.001)) < 0.05);
  }
});

test('progressoTrascinamento: solo verso l\'alto, tra 0 e 1', () => {
  const h = 800;
  assert.equal(progressoTrascinamento(0, h, 0.25), 0);
  assert.equal(progressoTrascinamento(-0.25 * h, h, 0.25), 1);
  assert.equal(progressoTrascinamento(-h, h, 0.25), 1);
  assert.equal(progressoTrascinamento(100, h, 0.25), 0);
  assert.ok(Math.abs(progressoTrascinamento(-0.125 * h, h, 0.25) - 0.5) < 1e-9);
});

test('spingiTappo: tre spinte lo chiudono, verso l\'alto non fa nulla, mai oltre 1', () => {
  const h = 800;
  const una = spingiTappo(0, 0.15 * h, h);
  assert.ok(Math.abs(una - 0.4) < 1e-9);
  let p = 0;
  for (let i = 0; i < 3; i++) p = spingiTappo(p, 0.15 * h, h);
  assert.equal(p, 1);
  assert.equal(spingiTappo(0.4, -200, h), 0.4);
  assert.equal(spingiTappo(0.9, 5 * h, h), 1);
});

test('forzaLancio: 0 da fermo, 1 a 0,35 dello schermo, limitata', () => {
  const h = 800;
  assert.equal(forzaLancio(0, h), 0);
  assert.equal(forzaLancio(0.35 * h, h), 1);
  assert.equal(forzaLancio(2 * h, h), 1);
  assert.equal(forzaLancio(-50, h), 0);
});

test('traiettoria: anche il lancio più debole finisce in acqua, oltre la riva', () => {
  assert.ok(traiettoria(0, 1).x >= RIVA_X + DISTANZA_MIN - 1e-9);
  assert.ok(traiettoria(0, 1).x > RIVA_X);
});

test('traiettoria: più forza, più lontano; atterra a quota 0; vola sopra l\'acqua', () => {
  assert.ok(traiettoria(1, 1).x > traiettoria(0, 1).x);
  assert.ok(traiettoria(1, 1).x <= RIVA_X + DISTANZA_MAX + 1e-9);
  for (const f of [0, 0.5, 1]) {
    assert.equal(traiettoria(f, 1).y, 0);
    assert.ok(traiettoria(f, 0.5).y > 0);
  }
});

test('glslNormaleOnde usa le derivate esatte di altezzaOnda', () => {
  const termini = [...glslNormaleOnde().matchAll(
    /a = ([^;]+);\s*g \+= ([-\d.e]+) \* cos\(a\) \* vec2\(([-\d.e]+), ([-\d.e]+)\);/g,
  )];
  assert.equal(termini.length, ONDE.length);
  const gradiente = (x, z, t) => termini.reduce(([gx, gz], m) => {
    const c = Number(m[2]) * Math.cos(daGlsl(m[1], {})(x, z, t));
    return [gx + c * Number(m[3]), gz + c * Number(m[4])];
  }, [0, 0]);
  const e = 1e-4;
  for (const [x, z, t] of [[1, 2, 3], [-7, 4, 20.5], [30, -12, 300]]) {
    const [gx, gz] = gradiente(x, z, t);
    assert.ok(Math.abs(gx - (altezzaOnda(x + e, z, t) - altezzaOnda(x - e, z, t)) / (2 * e)) < 1e-3);
    assert.ok(Math.abs(gz - (altezzaOnda(x, z + e, t) - altezzaOnda(x, z - e, t)) / (2 * e)) < 1e-3);
  }
});

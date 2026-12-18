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
import { flussoPergamena, flussoLancio, flussoSpiaggia } from '../docs/js/mondo/flussi.js';
import { voloDa, galleggiamento, frenoDeriva } from '../docs/js/mondo/gioco.js';
import { smorzamentoOnde } from '../docs/js/mondo/riva.js';
import { piegaRotolo, rettangoloInCamera } from '../docs/js/mondo/carta.js';
import { eTocco } from '../docs/js/mondo/gesti.js';
import { mescolaColore, mescolaLuce, campionaOre } from '../docs/js/mondo/ore.js';
import { scattoPasso } from '../docs/js/mondo/aptica.js';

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

// --- Tappa 2: pergamena ---------------------------------------------------------------------------

test('flussoPergamena: il percorso completo, dal tocco al salvataggio riuscito', () => {
  const f = flussoPergamena({ viaggio: 0, errore: null });
  assert.equal(f.stato, 'attesa');
  for (const [evento, atteso] of [
    ['tocca', 'inMano'], ['sfila', 'sfilata'], ['srotola', 'scrittura'],
    ['conferma', 'salvataggio'], ['riesce', 'salvato'],
  ]) {
    assert.equal(f.invia(evento), true, evento);
    assert.equal(f.stato, atteso);
  }
});

test('flussoPergamena: se il salvataggio fallisce si torna a scrivere, e si può riprovare', () => {
  const f = flussoPergamena({ viaggio: 0, errore: null });
  for (const e of ['tocca', 'sfila', 'srotola', 'conferma']) f.invia(e);
  assert.equal(f.invia('fallisce'), true);
  assert.equal(f.stato, 'scrittura');
  assert.equal(f.invia('conferma'), true);
  assert.equal(f.stato, 'salvataggio');
});

test('flussoPergamena: nuovo messaggio dalla spiaggia d\'arrivo parte con la bottiglia in mano', () => {
  assert.equal(flussoPergamena({ viaggio: 2, errore: null }).stato, 'inMano');
});

test('flussoPergamena: con un avviso si parte già dalla scrittura', () => {
  assert.equal(flussoPergamena({ viaggio: 0, errore: 'La bottiglia è già partita' }).stato, 'scrittura');
});

test('flussoPergamena: un evento fuori posto non cambia stato', () => {
  const f = flussoPergamena({ viaggio: 0, errore: null });
  assert.equal(f.invia('conferma'), false);
  assert.equal(f.invia('riesce'), false);
  assert.equal(f.stato, 'attesa');
  for (const e of ['tocca', 'sfila', 'srotola', 'conferma', 'riesce']) f.invia(e);
  assert.equal(f.invia('fallisce'), false);
  assert.equal(f.stato, 'salvato');
});

test('piegaRotolo: la parte già srotolata è piatta', () => {
  for (const s of [0, 0.05, 0.1, 0.2]) {
    assert.deepEqual(piegaRotolo(s, 0.2, 0.02), { lungo: s, fuori: 0 });
  }
});

test('piegaRotolo: continua dove inizia il rotolo, e il rotolo resta nel suo cilindro', () => {
  const aperto = 0.1;
  const r = 0.02;
  const appena = piegaRotolo(aperto + 1e-6, aperto, r);
  assert.ok(Math.abs(appena.lungo - aperto) < 1e-5);
  assert.ok(Math.abs(appena.fuori) < 1e-5);
  for (let s = aperto; s < 0.5; s += 0.003) {
    const { lungo, fuori } = piegaRotolo(s, aperto, r);
    assert.ok(Math.abs(lungo - aperto) <= r + 1e-9, `lungo ${lungo} a s=${s}`);
    assert.ok(fuori >= -1e-9 && fuori <= 2 * r + 1e-9, `fuori ${fuori} a s=${s}`);
  }
});

test('piegaRotolo: continuo lungo la carta (nessun salto tra punti vicini)', () => {
  let prima = piegaRotolo(0, 0.05, 0.02);
  for (let s = 0.001; s < 0.4; s += 0.001) {
    const ora = piegaRotolo(s, 0.05, 0.02);
    assert.ok(Math.hypot(ora.lungo - prima.lungo, ora.fuori - prima.fuori) <= 0.0011, `salto a s=${s}`);
    prima = ora;
  }
});

test('rettangoloInCamera: tutto lo schermo copre il campo visivo a quella distanza', () => {
  const d = 0.5;
  const fov = 60;
  const r = rettangoloInCamera({ left: 0, top: 0, width: 400, height: 800 }, { larghezza: 400, altezza: 800 }, fov, d);
  const alto = 2 * d * Math.tan((fov / 2) * Math.PI / 180);
  assert.ok(Math.abs(r.altezza - alto) < 1e-9);
  assert.ok(Math.abs(r.larghezza - alto * 0.5) < 1e-9);
  assert.ok(Math.abs(r.x + r.larghezza / 2) < 1e-9);
  assert.ok(Math.abs(r.y - r.altezza / 2) < 1e-9);
});

test('rettangoloInCamera: un riquadro al centro dello schermo è centrato', () => {
  const r = rettangoloInCamera({ left: 100, top: 300, width: 200, height: 200 }, { larghezza: 400, altezza: 800 }, 60, 0.4);
  assert.ok(Math.abs(r.x + r.larghezza / 2) < 1e-9);
  assert.ok(Math.abs(r.y - r.altezza / 2) < 1e-9);
  assert.ok(Math.abs(r.larghezza - r.altezza) < 1e-9);
});

test('eTocco: poco movimento in poco tempo è un tocco, altrimenti un trascinamento', () => {
  assert.equal(eTocco(0, 0, 120), true);
  assert.equal(eTocco(5, -6, 300), true);
  assert.equal(eTocco(0, -30, 150), false);
  assert.equal(eTocco(2, 2, 900), false);
});

// --- Tappa 3: tappo, lancio, viaggio ------------------------------------------------------------------

test('flussoLancio: inserimento → tappo → fionda → volo → in mare', () => {
  const f = flussoLancio();
  assert.equal(f.stato, 'inserimento');
  for (const [evento, atteso] of [
    ['inserita', 'tappo'], ['tappata', 'fionda'], ['lanciata', 'volo'], ['ammarata', 'inMare'],
  ]) {
    assert.equal(f.invia(evento), true, evento);
    assert.equal(f.stato, atteso);
  }
});

test('flussoLancio: non si lancia una bottiglia aperta', () => {
  const f = flussoLancio();
  f.invia('inserita');
  assert.equal(f.invia('lanciata'), false);
  assert.equal(f.stato, 'tappo');
});

const RIVE = [{ lato: -1, fase: 0 }, { lato: 1, fase: 2 }];

test('voloDa: parte dalla mano e finisce a quota 0, sempre in acqua, da tutte e due le spiagge', () => {
  for (const riva of RIVE) {
    const partenza = { x: -riva.lato * -2.6, y: 0.9, z: 0.6 };
    for (const forza of [0, 0.3, 1]) {
      const inizio = voloDa(partenza, forza, 0, riva);
      assert.deepEqual(inizio, partenza);
      const fine = voloDa(partenza, forza, 1, riva);
      assert.ok(Math.abs(fine.y) < 1e-9);
      assert.ok(distanzaRiva(fine.x, fine.z, riva) < -1.5, `lato ${riva.lato}, forza ${forza}: troppo vicino a riva`);
    }
  }
});

test('voloDa: più forza, più lontano dalla riva; a metà vola più in alto della partenza', () => {
  for (const riva of RIVE) {
    const partenza = { x: riva.lato * 2.6, y: 0.9, z: 0.6 };
    const debole = voloDa(partenza, 0.1, 1, riva);
    const forte = voloDa(partenza, 0.9, 1, riva);
    assert.ok(distanzaRiva(forte.x, forte.z, riva) < distanzaRiva(debole.x, debole.z, riva));
    assert.ok(voloDa(partenza, 0.1, 0.5, riva).y > partenza.y);
  }
});

test('smorzamentoOnde: pieno al largo, 0,3 sulla riva, 1 senza riva', () => {
  const riva = { lato: -1, fase: 0 };
  assert.equal(smorzamentoOnde(0, 0, null), 1);
  assert.ok(Math.abs(smorzamentoOnde(xPerDistanza(-30, 0, riva), 0, riva) - 1) < 1e-9);
  assert.ok(Math.abs(smorzamentoOnde(xPerDistanza(0, 0, riva), 0, riva) - 0.3) < 1e-9);
  let prima = 0.3;
  for (let s = 0; s >= -20; s -= 1) {
    const ora = smorzamentoOnde(xPerDistanza(s, 3, riva), 3, riva);
    assert.ok(ora >= prima - 1e-9);
    prima = ora;
  }
});

test('galleggiamento: senza riva è la superficie delle onde, con pendenze coerenti', () => {
  for (const [x, z, t] of [[0, 0, 0], [3.3, -1.2, 7.5], [-12, 40, 100]]) {
    const g = galleggiamento(x, z, t, null);
    assert.ok(Math.abs(g.y - altezzaOnda(x, z, t)) < 1e-12);
    const e = 1e-4;
    const dx = (altezzaOnda(x + e, z, t) - altezzaOnda(x - e, z, t)) / (2 * e);
    const dz = (altezzaOnda(x, z + e, t) - altezzaOnda(x, z - e, t)) / (2 * e);
    assert.ok(Math.abs(g.pendenzaX - dx) < 1e-3);
    assert.ok(Math.abs(g.pendenzaZ - dz) < 1e-3);
  }
});

test('galleggiamento: vicino a riva le onde sono smorzate come nel mare disegnato', () => {
  const riva = { lato: -1, fase: 0 };
  const x = xPerDistanza(-2, 0, riva);
  for (const t of [0, 1.7, 9]) {
    const g = galleggiamento(x, 0, t, riva);
    assert.ok(Math.abs(g.y - altezzaOnda(x, 0, t) * smorzamentoOnde(x, 0, riva)) < 1e-12);
  }
});

test('frenoDeriva: verso terra rallenta fino a fermarsi a 1,5 m dalla riva; al largo o verso il mare non frena', () => {
  for (const riva of RIVE) {
    const versoTerra = riva.lato; // vx con lo stesso segno di lato porta verso la sabbia
    const a = (s) => xPerDistanza(s, 0, riva);
    assert.equal(frenoDeriva(a(-10), 0, riva, versoTerra), 1);
    assert.equal(frenoDeriva(a(-1.5), 0, riva, versoTerra), 0);
    assert.equal(frenoDeriva(a(-0.5), 0, riva, versoTerra), 0);
    const mezzo = frenoDeriva(a(-2.25), 0, riva, versoTerra);
    assert.ok(mezzo > 0 && mezzo < 1);
    assert.equal(frenoDeriva(a(-1), 0, riva, -versoTerra), 1);
  }
  assert.equal(frenoDeriva(0, 0, null, 1), 1);
});

// --- Tappa 4: spiaggia di arrivo -----------------------------------------------------------------------

test('flussoSpiaggia: attesa → in mano → stappata → lettura → chiusura → rilettura', () => {
  const f = flussoSpiaggia();
  assert.equal(f.stato, 'attesa');
  for (const [evento, atteso] of [
    ['tocca', 'inMano'],
    ['stappa', 'stappata'],
    ['srotola', 'lettura'],
    ['chiudi', 'chiusa'],
    ['rileggi', 'stappata'],
    ['srotola', 'lettura'],
  ]) {
    assert.equal(f.invia(evento), true, evento);
    assert.equal(f.stato, atteso);
  }
});

test('flussoSpiaggia: non si stappa una bottiglia ancora nella sabbia, né due volte', () => {
  const f = flussoSpiaggia();
  assert.equal(f.invia('stappa'), false);
  assert.equal(f.stato, 'attesa');
  f.invia('tocca');
  f.invia('stappa');
  assert.equal(f.invia('stappa'), false);
  assert.equal(f.stato, 'stappata');
});

// --- ore che passano (transizione col cielo) ----------------------------------------------------------

const lucePiena = (colore, x, y, z, numero) => ({
  zenit: colore, orizzonte: colore, sole: colore, nuvole: colore, copertura: numero,
  soleDir: { x, y, z }, nebbia: [numero * 10, numero * 100], luceSole: numero,
});

test('mescolaColore: estremi esatti e metà strada in sRGB', () => {
  assert.equal(mescolaColore('#000000', '#ffffff', 0), '#000000');
  assert.equal(mescolaColore('#000000', '#ffffff', 1), '#ffffff');
  assert.equal(mescolaColore('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(mescolaColore('#ff0000', '#0000ff', 0.25), '#bf0040');
});

test('mescolaLuce: colori, numeri, nebbia e sole (sempre di lunghezza 1)', () => {
  const a = lucePiena('#000000', 1, 0, 0, 1);
  const b = { ...lucePiena('#ffffff', 0, 1, 0, 3), stelle: 1 };
  const m = mescolaLuce(a, b, 0.5);
  assert.equal(m.zenit, '#808080');
  assert.equal(m.copertura, 2);
  assert.deepEqual(m.nebbia, [20, 200]);
  assert.equal(m.stelle, 0.5, 'una chiave assente vale 0');
  assert.ok(Math.abs(Math.hypot(m.soleDir.x, m.soleDir.y, m.soleDir.z) - 1) < 1e-9);
  assert.ok(Math.abs(m.soleDir.x - m.soleDir.y) < 1e-9, 'a metà tra x e y');
  assert.deepEqual(mescolaLuce(a, b, 0).soleDir, { x: 1, y: 0, z: 0 });
});

test('campionaOre: parte dalla prima luce, passa per quelle in mezzo, finisce esatta sull\'ultima', () => {
  const seq = [lucePiena('#000000', 1, 0, 0, 0), lucePiena('#808080', 0, 1, 0, 1), lucePiena('#ffffff', 0, 0, 1, 2)];
  assert.equal(campionaOre(seq, 0).zenit, '#000000');
  assert.equal(campionaOre(seq, 0.5).zenit, '#808080');
  assert.equal(campionaOre(seq, 0.5).copertura, 1);
  assert.equal(campionaOre(seq, 1).zenit, '#ffffff');
  assert.deepEqual(campionaOre(seq, 1).soleDir, { x: 0, y: 0, z: 1 });
  assert.equal(campionaOre(seq, 1.7).zenit, '#ffffff', 'oltre la fine resta sull\'ultima');
  assert.equal(campionaOre(seq, -1).zenit, '#000000');
  assert.equal(campionaOre([seq[2]], 0.4).zenit, '#ffffff', 'una luce sola');
});

test('scattoPasso rileva il superamento di una tacca aptica durante il trascinamento', () => {
  assert.equal(scattoPasso(0.01, 0.05, 0.085), false);
  assert.equal(scattoPasso(0.08, 0.09, 0.085), true);
  assert.equal(scattoPasso(0.25, 0.25, 0.085), false);
});

// --- flottiglia: posti delle bottiglie degli altri nel viaggio ----------------
import { POSTI_FLOTTIGLIA } from '../docs/js/mondo/gioco.js';
import { POSTI_MARE } from '../docs/js/stato.js';

test('flottiglia: un posto per ognuno dei POSTI_MARE, tutti sullo sfondo', () => {
  assert.equal(POSTI_FLOTTIGLIA.length, POSTI_MARE);
  for (const p of POSTI_FLOTTIGLIA) {
    assert.ok(p.z <= -1.5, `posto troppo vicino: z=${p.z}`);
    assert.ok(p.z >= -15, `posto troppo lontano, sarebbe un puntino: z=${p.z}`);
    assert.ok(p.scala >= 1 && p.scala <= 2, `scala fuori misura: ${p.scala}`);
  }
});

test('flottiglia: ogni posto dentro l\'inquadratura laterale su telefono in verticale', () => {
  // camera laterale: 1,45 m davanti alla bottiglia, 0,2 m a sinistra, ruotata di ~12° verso +x;
  // in verticale (375x812) vede ~±18° in orizzontale: a profondità d la x visibile va da
  // -0,2 - 0,107 d a -0,2 + 0,598 d. Si tiene un margine per la lunghezza della bottiglia.
  for (const p of POSTI_FLOTTIGLIA) {
    const d = 1.45 - p.z;
    const f = (p.x + 0.2) / d;
    assert.ok(f >= -0.06 && f <= 0.5, `posto fuori quadro: x=${p.x} z=${p.z}`);
  }
});

test('flottiglia: posti tutti diversi', () => {
  const chiavi = new Set(POSTI_FLOTTIGLIA.map((p) => `${p.x.toFixed(2)}|${p.z.toFixed(2)}`));
  assert.equal(chiavi.size, POSTI_FLOTTIGLIA.length);
});

test('flottiglia: copie della bottiglia vera, mostra solo posti validi, smontaggio senza toccare la vera', async () => {
  const THREE = await import('../docs/vendor/three.js');
  const { creaFlottiglia } = await import('../docs/js/mondo/flottiglia.js');
  const scena = new THREE.Scene();
  const callback = new Set();
  // bottiglia vera finta: vetro, un dettaglio minuto (toro) e il luccichio additivo
  const matVetro = new THREE.MeshBasicMaterial();
  const corpo = new THREE.Group();
  corpo.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3), matVetro));
  corpo.add(new THREE.Mesh(new THREE.TorusGeometry(0.01, 0.001), matVetro));
  corpo.add(new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending })));
  corpo.traverse((o) => o.layers.set(1));
  corpo.position.set(5, 5, 5);
  let distrutti = 0;
  matVetro.addEventListener('dispose', () => distrutti++);
  const mondo = {
    scena,
    bottiglia: { gruppo: { position: new THREE.Vector3(10, 0, -2) }, corpo },
    ogniFotogramma(fn) { callback.add(fn); return () => callback.delete(fn); },
  };

  const f = creaFlottiglia(mondo);
  const posti = scena.children[0].children;
  assert.equal(posti.length, POSTI_FLOTTIGLIA.length);
  assert.ok(posti.every((b) => !b.visible), 'nascoste finché non arrivano i posti');
  const mesh = [];
  posti[0].traverse((o) => { if (o.isMesh) mesh.push(o); });
  assert.equal(mesh.length, 1, 'solo il vetro: niente dettagli minuti né luccichio');
  assert.equal(mesh[0].material, matVetro, 'stesso materiale della bottiglia vera');
  assert.equal(mesh[0].layers.mask, 1, 'strato normale, come lo sfondo');

  f.mostra([3, 0, 3, 99, -1, 1.5]);
  assert.deepEqual(posti.map((b, i) => (b.visible ? i : -1)).filter((i) => i >= 0), [0, 3]);
  for (const fn of callback) fn(5, 1 / 30);
  assert.ok(Math.abs(posti[0].position.x - (10 + POSTI_FLOTTIGLIA[0].x)) < 0.6, `x: ${posti[0].position.x}`);
  assert.ok(Math.abs(posti[0].position.z - (-2 + POSTI_FLOTTIGLIA[0].z)) < 0.6, `z: ${posti[0].position.z}`);

  f.distruggi();
  assert.equal(scena.children.length, 0);
  assert.equal(callback.size, 0);
  assert.equal(distrutti, 0, 'i materiali sono della bottiglia vera: non si distruggono');
  assert.equal(corpo.children.length, 3, 'la bottiglia vera resta intatta');
});

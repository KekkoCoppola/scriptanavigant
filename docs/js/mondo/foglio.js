// Il foglio della pergamena in 3D: carta invecchiata ad alta definizione (768x1280) condivisa
// esattamente tra il rotolo 3D e il foglio HTML, così la transizione resta invisibile.

import * as THREE from '../../vendor/three.js';
import { piegaRotolo } from './carta.js';
import { STRATO_BOTTIGLIA } from './bottiglia.js';

const SEGMENTI = 88; // lungo la carta, per una spirale morbida senza spigoli

let carta = null;

function casuale(seme) {
  return () => {
    seme = (seme + 0x6d2b79f5) | 0;
    let t = Math.imul(seme ^ (seme >>> 15), 1 | seme);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** L'immagine della carta (canvas 768x1280), disegnata una volta sola. */
export function cartaCanvas() {
  if (carta) return carta;
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 1280;
  const g = c.getContext('2d');
  const rng = casuale(7);

  // fondo pergamena caldo giallastro antico, allineato al rotolo nella bottiglia
  const base = g.createRadialGradient(c.width * 0.5, c.height * 0.45, 40, c.width * 0.5, c.height * 0.5, c.height * 0.7);
  base.addColorStop(0, '#eed387');
  base.addColorStop(0.68, '#e2be67');
  base.addColorStop(1, '#cb9e46');
  g.fillStyle = base;
  g.fillRect(0, 0, c.width, c.height);

  // macchie d'acqua di mare e aloni ambrati morbidi
  for (let i = 0; i < 42; i++) {
    const x = rng() * c.width;
    const y = rng() * c.height;
    const r = 36 + rng() * 170;
    const m = g.createRadialGradient(x, y, 0, x, y, r);
    m.addColorStop(0, `rgba(148, 88, 22, ${0.035 + rng() * 0.055})`);
    m.addColorStop(0.7, `rgba(160, 102, 32, ${0.015 + rng() * 0.025})`);
    m.addColorStop(1, 'rgba(160, 102, 32, 0)');
    g.fillStyle = m;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }

  // grana fine e fibre di cellulosa
  for (let i = 0; i < 4200; i++) {
    const chiaro = rng() > 0.65;
    g.fillStyle = chiaro
      ? `rgba(255, 240, 186, ${rng() * 0.14})`
      : `rgba(98, 58, 16, ${rng() * 0.1})`;
    g.fillRect(rng() * c.width, rng() * c.height, 1 + rng() * 2, 1 + rng() * 2);
  }

  g.lineWidth = 1.2;
  for (let i = 0; i < 95; i++) {
    g.strokeStyle = `rgba(128, 82, 28, ${0.035 + rng() * 0.06})`;
    const x = rng() * c.width;
    const y = rng() * c.height;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(
      x + (rng() - 0.5) * 60, y + (rng() - 0.5) * 20,
      x + (rng() - 0.5) * 110, y + (rng() - 0.5) * 28,
    );
    g.stroke();
  }

  // sottili pieghe orizzontali dell'arrotolamento
  for (let y = 160; y < c.height; y += 220) {
    const pg = g.createLinearGradient(0, y - 14, 0, y + 14);
    pg.addColorStop(0, 'rgba(116, 68, 18, 0)');
    pg.addColorStop(0.5, 'rgba(116, 68, 18, 0.05)');
    pg.addColorStop(1, 'rgba(255, 240, 188, 0.045)');
    g.fillStyle = pg;
    g.fillRect(0, y - 14, c.width, 28);
  }

  // bordi invecchiati e leggera cornice interna appena accennata
  const v = g.createRadialGradient(c.width / 2, c.height / 2, c.height * 0.28, c.width / 2, c.height / 2, c.height * 0.64);
  v.addColorStop(0, 'rgba(116, 68, 18, 0)');
  v.addColorStop(1, 'rgba(116, 68, 18, 0.28)');
  g.fillStyle = v;
  g.fillRect(0, 0, c.width, c.height);

  for (const [x0, y0, x1, y1] of [
    [0, 0, 44, 0], [c.width, 0, c.width - 44, 0], [0, 0, 0, 44], [0, c.height, 0, c.height - 44],
  ]) {
    const b = g.createLinearGradient(x0, y0, x1, y1);
    b.addColorStop(0, 'rgba(102, 58, 14, 0.34)');
    b.addColorStop(1, 'rgba(102, 58, 14, 0)');
    g.fillStyle = b;
    g.fillRect(0, 0, c.width, c.height);
  }

  g.strokeStyle = 'rgba(108, 62, 16, 0.16)';
  g.lineWidth = 2;
  g.strokeRect(24, 24, c.width - 48, c.height - 48);

  carta = c;
  return c;
}

let immagine = null;
/** La stessa carta come immagine per il CSS (data URL: nessuna richiesta di rete). */
export function cartaImmagine() {
  immagine ??= cartaCanvas().toDataURL('image/jpeg', 0.88);
  return immagine;
}

export function creaFoglio() {
  const n = (SEGMENTI + 1) * 2;
  const posizioni = new Float32Array(n * 3);
  const colori = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  const indici = [];
  for (let i = 0; i <= SEGMENTI; i++) {
    for (let u = 0; u < 2; u++) {
      const k = i * 2 + u;
      uv[k * 2] = u;
      uv[k * 2 + 1] = 1 - i / SEGMENTI;
    }
    if (i < SEGMENTI) {
      const a = i * 2;
      indici.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posizioni, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colori, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(indici);

  const mappa = new THREE.CanvasTexture(cartaCanvas());
  mappa.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    map: mappa, vertexColors: true, side: THREE.DoubleSide, fog: false, toneMapped: false,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.layers.set(STRATO_BOTTIGLIA);
  mesh.visible = false;

  let rett = { x: 0, y: 0, larghezza: 0.2, altezza: 0.3 };
  let distanza = 0.4;
  let raggio = 0.02;

  return {
    mesh,
    imposta(r, d, rag) {
      rett = r;
      distanza = d;
      raggio = rag;
    },
    apri(frazione) {
      const aperto = Math.max(0, Math.min(1, frazione)) * rett.altezza;
      for (let i = 0; i <= SEGMENTI; i++) {
        const s = (i / SEGMENTI) * rett.altezza;
        const { lungo, fuori } = piegaRotolo(s, aperto, raggio);
        const a = s > aperto ? (s - aperto) / raggio : 0;
        const luce = s > aperto ? 0.8 + 0.2 * Math.cos(a) : 1.0;
        for (let u = 0; u < 2; u++) {
          const k = (i * 2 + u) * 3;
          posizioni[k] = rett.x + u * rett.larghezza;
          posizioni[k + 1] = rett.y - lungo;
          posizioni[k + 2] = -distanza + fuori;
          colori[k] = colori[k + 1] = colori[k + 2] = luce;
        }
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    },
    distruggi() {
      mesh.removeFromParent();
      geo.dispose();
      mappa.dispose();
      mesh.material.dispose();
    },
  };
}

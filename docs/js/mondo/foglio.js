// Il foglio della pergamena in 3D: si srotola e si arrotola davanti alla camera, esattamente sopra
// il riquadro dove poi compare (o da cui sparisce) il foglio HTML con il campo di testo.
// La carta è la stessa immagine nei due casi, così il passaggio non si nota.

import * as THREE from '../../vendor/three.js';
import { piegaRotolo } from './carta.js';
import { STRATO_BOTTIGLIA } from './bottiglia.js';

const SEGMENTI = 72; // lungo la carta

let carta = null;

function casuale(seme) {
  return () => {
    seme = (seme + 0x6d2b79f5) | 0;
    let t = Math.imul(seme ^ (seme >>> 15), 1 | seme);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** L'immagine della carta (canvas), disegnata una volta sola. */
export function cartaCanvas() {
  if (carta) return carta;
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 640;
  const g = c.getContext('2d');
  const rng = casuale(7);
  g.fillStyle = '#f2e3bd';
  g.fillRect(0, 0, c.width, c.height);
  // macchie larghe e morbide
  for (let i = 0; i < 26; i++) {
    const x = rng() * c.width;
    const y = rng() * c.height;
    const r = 20 + rng() * 90;
    const m = g.createRadialGradient(x, y, 0, x, y, r);
    m.addColorStop(0, `rgba(176, 128, 62, ${0.05 + rng() * 0.07})`);
    m.addColorStop(1, 'rgba(176, 128, 62, 0)');
    g.fillStyle = m;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  // granelli e fibre
  for (let i = 0; i < 1600; i++) {
    g.fillStyle = `rgba(110, 76, 36, ${rng() * 0.12})`;
    g.fillRect(rng() * c.width, rng() * c.height, 1 + rng(), 1 + rng());
  }
  g.strokeStyle = 'rgba(150, 110, 60, 0.08)';
  for (let i = 0; i < 40; i++) {
    const x = rng() * c.width;
    const y = rng() * c.height;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rng() - 0.5) * 60, y + (rng() - 0.5) * 12);
    g.stroke();
  }
  // bordi scuriti dal tempo
  const v = g.createRadialGradient(c.width / 2, c.height / 2, c.height * 0.28, c.width / 2, c.height / 2, c.height * 0.62);
  v.addColorStop(0, 'rgba(140, 92, 38, 0)');
  v.addColorStop(1, 'rgba(140, 92, 38, 0.32)');
  g.fillStyle = v;
  g.fillRect(0, 0, c.width, c.height);
  for (const [x0, y0, x1, y1] of [[0, 0, 22, 0], [c.width, 0, c.width - 22, 0], [0, 0, 0, 22], [0, c.height, 0, c.height - 22]]) {
    const b = g.createLinearGradient(x0, y0, x1, y1);
    b.addColorStop(0, 'rgba(120, 78, 30, 0.35)');
    b.addColorStop(1, 'rgba(120, 78, 30, 0)');
    g.fillStyle = b;
    g.fillRect(0, 0, c.width, c.height);
  }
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
    map: mappa, vertexColors: true, side: THREE.DoubleSide, fog: false,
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
    /** Rettangolo in coordinate camera (vedi rettangoloInCamera), distanza e raggio del rotolo. */
    imposta(r, d, rag) {
      rett = r;
      distanza = d;
      raggio = rag;
    },
    /** Disegna la carta srotolata per la frazione data (0 = tutta arrotolata in alto, 1 = distesa). */
    apri(frazione) {
      const aperto = Math.max(0, Math.min(1, frazione)) * rett.altezza;
      for (let i = 0; i <= SEGMENTI; i++) {
        const s = (i / SEGMENTI) * rett.altezza;
        const { lungo, fuori } = piegaRotolo(s, aperto, raggio);
        const a = s > aperto ? (s - aperto) / raggio : 0;
        const luce = 0.86 + 0.14 * Math.cos(a);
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

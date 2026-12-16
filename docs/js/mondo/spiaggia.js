// Le spiagge dell'isola, in stile low-poly: sabbia a dune, palme, rocce, cespugli, conchiglie.
// Due varianti: 'partenza' (terra a sinistra, giorno) e 'arrivo' (terra a destra, tramonto, composizione diversa).
// Quasi tutto è fuso in un'unica mesh a colori per vertice: poche chiamate di disegno, adatto ai telefoni.

import * as THREE from '../../vendor/three.js';
import { altezzaSabbia, distanzaRiva, xPerDistanza, rumore } from './riva.js';

// --- dati delle due spiagge (s: metri dalla riva verso terra; z: profondità) -----------------------
const VARIANTI = {
  partenza: {
    seme: 11,
    ancora: { s: 2.6, z: -0.2 }, // dove sta la bottiglia
    palme: [
      { s: 3.4, z: -5.4, h: 4.7, piega: 1.0, giro: 0.45 }, // la chioma entra dall'alto
      { s: 2.3, z: -13.5, h: 5.0, piega: 1.25, giro: 0.1 }, // sul bagnasciuga, piegata sull'acqua
      { s: 4.2, z: -21, h: 5.6, piega: 0.7, giro: 0.3 },
      { s: 9.5, z: -6, h: 5.8, piega: 0.45, giro: -0.3 },
      { s: 7.5, z: -28, h: 6.2, piega: 0.55, giro: 0 },
      { s: 5.5, z: -38, h: 5.5, piega: 0.8, giro: 0.2 },
    ],
    rocce: [
      { s: -0.4, z: -12, r: 0.75 }, { s: 0.6, z: -12.9, r: 0.45 }, { s: -1.2, z: -11.1, r: 0.35 },
      { s: -6, z: -30, r: 1.6 }, { s: 1.6, z: -5.6, r: 0.2 }, { s: 13, z: -14, r: 1.1 },
    ],
    tronchi: [],
    conchiglie: [{ s: 1.9, z: -0.9 }, { s: 3.4, z: 0.4 }, { s: 2.2, z: -2.1 }],
    stella: { s: 3.1, z: -0.7 },
  },
  arrivo: {
    seme: 23,
    ancora: { s: 2.7, z: -0.3 },
    palme: [
      { s: 3.0, z: -6.2, h: 5.0, piega: 1.25, giro: 0.4 },
      { s: 6.5, z: -13, h: 5.8, piega: 0.6, giro: 0.2 },
      { s: 4.6, z: -21, h: 5.2, piega: 0.95, giro: -0.3 },
      { s: 11, z: -8, h: 6.5, piega: 0.35, giro: 0 },
      { s: 9, z: -32, h: 5.8, piega: 0.7, giro: 0.1 },
    ],
    rocce: [
      { s: 1.6, z: -9, r: 1.1 }, { s: 0.2, z: -9.9, r: 0.7 }, { s: -1.2, z: -10.6, r: 0.55 },
      { s: 2.9, z: -8.1, r: 0.8 }, { s: -3.2, z: -20, r: 1.2 }, { s: 1.4, z: -1.9, r: 0.15 },
    ],
    tronchi: [{ s: 1.9, z: -4.6, lunghezza: 2.3, angolo: 0.55 }],
    conchiglie: [{ s: 2.0, z: -1.2 }, { s: 3.6, z: 0.2 }],
    stella: { s: 3.3, z: -1.0 },
  },
};

// --- utilità ---------------------------------------------------------------------------------------
function casuale(seme) {
  let a = seme >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const liscio = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const C = (hex) => new THREE.Color(hex);

/** Fonde geometrie non indicizzate in una sola, con colore per vertice. */
function unisci(parti) {
  let n = 0;
  for (const { geo } of parti) n += geo.attributes.position.count;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  let o = 0;
  for (const { geo, colore } of parti) {
    const a = geo.attributes.position;
    for (let i = 0; i < a.count; i++) {
      pos[(o + i) * 3] = a.getX(i);
      pos[(o + i) * 3 + 1] = a.getY(i);
      pos[(o + i) * 3 + 2] = a.getZ(i);
      const c = typeof colore === 'function' ? colore(i, a) : colore;
      col[(o + i) * 3] = c.r;
      col[(o + i) * 3 + 1] = c.g;
      col[(o + i) * 3 + 2] = c.b;
    }
    o += a.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Tubo lungo una curva piana: punti, raggi, lati; `piano` è la normale del piano della curva. */
function tubo(punti, raggi, lati, piano) {
  const pos = [];
  const anelli = punti.map((p, i) => {
    const t = new THREE.Vector3().subVectors(punti[Math.min(i + 1, punti.length - 1)], punti[Math.max(i - 1, 0)]).normalize();
    const n = new THREE.Vector3().crossVectors(t, piano).normalize();
    return Array.from({ length: lati }, (_, k) => {
      const a = (k / lati) * Math.PI * 2;
      return p.clone().addScaledVector(n, Math.cos(a) * raggi[i]).addScaledVector(piano, Math.sin(a) * raggi[i]);
    });
  });
  for (let i = 0; i < anelli.length - 1; i++) {
    for (let k = 0; k < lati; k++) {
      const a = anelli[i][k], b = anelli[i][(k + 1) % lati], c = anelli[i + 1][k], d = anelli[i + 1][(k + 1) % lati];
      pos.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry().setFromPoints(pos);
  g.userData.anello = lati * 6; // vertici per tratto, per colorare ad anelli
  return g;
}

function sasso(rng, raggio, dettaglio = 1) {
  const g = new THREE.IcosahedronGeometry(raggio, dettaglio);
  const a = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < a.count; i++) {
    v.fromBufferAttribute(a, i);
    // stessa deformazione per vertici coincidenti: niente crepe
    const k = 1 + 0.28 * (rumore(v.x * 3.1 + 7, v.y * 3.1 + v.z * 2.3) - 0.5) * 2;
    v.multiplyScalar(k);
    a.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

// --- palme ------------------------------------------------------------------------------------------
function tronco(h, piega, dir) {
  const N = 14;
  const punti = [];
  const raggi = [];
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1);
    const sporgenza = piega * 0.42 * h * u * u;
    punti.push(new THREE.Vector3(dir.x * sporgenza, h * u - 0.3, dir.z * sporgenza));
    raggi.push((0.17 - 0.07 * u) * (i % 2 ? 1 : 1.12));
  }
  const piano = new THREE.Vector3(-dir.z, 0, dir.x);
  const geo = tubo(punti, raggi, 7, piano);
  const chiaro = C('#8f6c49');
  const scuro = C('#6a4d33');
  return { geo, colore: (i) => (Math.floor(i / geo.userData.anello) % 2 ? chiaro : scuro), cima: punti[N - 1] };
}

function chioma(rng, cima) {
  const pos = [];
  const col = [];
  const verdi = [C('#3f7d3a'), C('#4b8f3f'), C('#356b31'), C('#5a9a45')];
  const n = 9;
  const aggiungi = (a, b, c, colore) => {
    pos.push(a, b, c);
    col.push(colore, colore, colore);
  };
  for (let k = 0; k < n + 3; k++) {
    const giovane = k >= n; // tre foglie più corte e dritte al centro
    const theta = (k / n) * Math.PI * 2 + rng() * 0.4;
    const L = giovane ? 0.9 + rng() * 0.3 : 1.7 + rng() * 0.5;
    const alza = giovane ? 0.9 : 0.35;
    const cade = giovane ? 0.2 : 0.75 + rng() * 0.25;
    const W = giovane ? 0.18 : 0.34;
    const dir = new THREE.Vector3(Math.cos(theta), 0, Math.sin(theta));
    const lato = new THREE.Vector3(-dir.z, 0, dir.x);
    const base = verdi[k % verdi.length];
    const S = 8;
    let prec = null;
    for (let i = 0; i <= S; i++) {
      const u = i / S;
      const centro = cima.clone().addScaledVector(dir, L * u).add(new THREE.Vector3(0, L * (alza * u - cade * u * u), 0));
      const w = W * Math.pow(Math.sin(Math.PI * Math.min(u * 1.1, 1)), 0.7) * (i % 2 ? 0.6 : 1);
      const sx = centro.clone().addScaledVector(lato, w).add(new THREE.Vector3(0, -0.1 * w, 0));
      const dx = centro.clone().addScaledVector(lato, -w).add(new THREE.Vector3(0, -0.1 * w, 0));
      if (prec) {
        const c = base.clone().multiplyScalar(0.85 + 0.15 * u);
        aggiungi(prec.centro, prec.sx, centro, c);
        aggiungi(prec.sx, sx, centro, c);
        aggiungi(prec.centro, centro, prec.dx, c.clone().multiplyScalar(0.9));
        aggiungi(prec.dx, centro, dx, c.clone().multiplyScalar(0.9));
      }
      prec = { centro, sx, dx };
    }
  }
  const g = new THREE.BufferGeometry().setFromPoints(pos);
  const colori = new Float32Array(col.length * 3);
  col.forEach((c, i) => colori.set([c.r, c.g, c.b], i * 3));
  g.setAttribute('color', new THREE.BufferAttribute(colori, 3));
  g.computeVertexNormals();
  return g;
}

// --- ombre finte (macchie morbide sulla sabbia) -------------------------------------------------------
let texturaOmbra = null;
function ombraTexture() {
  if (texturaOmbra) return texturaOmbra;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(0,0,0,0.55)');
  r.addColorStop(0.6, 'rgba(0,0,0,0.25)');
  r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  texturaOmbra = new THREE.CanvasTexture(c);
  return texturaOmbra;
}

/** Ombre come piccole griglie che seguono la sabbia. Ognuna: centro, raggi lungo/largo, angolo. */
function ombre(elenco, riva) {
  const pos = [];
  const uv = [];
  const N = 3;
  for (const { x, z, lungo, largo, angolo } of elenco) {
    const ca = Math.cos(angolo), sa = Math.sin(angolo);
    const punto = (i, j) => {
      const u = i / N, v = j / N;
      const a = (u - 0.5) * 2 * lungo, b = (v - 0.5) * 2 * largo;
      const px = x + a * ca - b * sa, pz = z + a * sa + b * ca;
      return { p: [px, altezzaSabbia(px, pz, riva) + 0.025, pz], t: [u, v] };
    };
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const q = [punto(i, j), punto(i + 1, j), punto(i, j + 1), punto(i + 1, j + 1)];
        for (const k of [0, 2, 1, 1, 2, 3]) {
          pos.push(...q[k].p);
          uv.push(...q[k].t);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
    map: ombraTexture(), transparent: true, depthWrite: false, color: 0x5a4630, opacity: 0.55,
  }));
  m.renderOrder = 0.5;
  return m;
}

// --- la spiaggia -------------------------------------------------------------------------------------
/**
 * @param {'partenza'|'arrivo'} variante
 * @param {{lato:number, fase:number}} riva
 * @param {THREE.Vector3} soleDir direzione verso il sole (per le ombre)
 */
export function creaSpiaggia(variante, riva, soleDir) {
  const dati = VARIANTI[variante];
  const rng = casuale(dati.seme);
  const gruppo = new THREE.Group();
  const lato = riva.lato;
  const punto = (s, z) => {
    const x = xPerDistanza(s, z, riva);
    return new THREE.Vector3(x, altezzaSabbia(x, z, riva), z);
  };

  const materiale = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const materialeFoglie = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });

  // sabbia: da 10 m in acqua a 60 m nell'entroterra, da 25 m dietro la camera a 115 m davanti
  const larghezza = 70, profondita = 140;
  const sabbia = new THREE.PlaneGeometry(larghezza, profondita, 56, 100);
  sabbia.rotateX(-Math.PI / 2);
  const centroX = xPerDistanza(25, 0, { lato, fase: 0 }); // il centro della striscia, nell'entroterra
  const centroZ = 25 - profondita / 2;
  const a = sabbia.attributes.position;
  const colori = new Float32Array(a.count * 3);
  const bagnata = C('#b99766'), umida = C('#c9a877'), asciutta = C('#ecd4a2'), erba = C('#b5b06a'), bosco = C('#6f8f47'), scuro = C('#55733a');
  const c = new THREE.Color();
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i) + centroX;
    const z = a.getZ(i) + centroZ;
    a.setXYZ(i, x, altezzaSabbia(x, z, riva), z);
    const s = distanzaRiva(x, z, riva);
    c.copy(bagnata).lerp(umida, liscio(-1.5, 0.2, s)).lerp(asciutta, liscio(0.4, 1.8, s));
    c.multiplyScalar(0.95 + 0.08 * rumore(x * 0.9, z * 0.9));
    c.lerp(erba, liscio(10, 15, s) * 0.8).lerp(bosco, liscio(15, 21, s)).lerp(scuro, liscio(24, 34, s));
    colori.set([c.r, c.g, c.b], i * 3);
  }
  sabbia.setAttribute('color', new THREE.BufferAttribute(colori, 3));
  sabbia.computeVertexNormals();
  gruppo.add(new THREE.Mesh(sabbia, materiale));

  // oggetti fusi in una sola mesh
  const parti = [];
  const listaOmbre = [];
  const chiome = [];
  const versoSole = new THREE.Vector2(soleDir.x, soleDir.z).normalize();
  const alzoSole = Math.max(soleDir.y, 0.15);

  for (const p of dati.palme) {
    const base = punto(p.s, p.z);
    // pende verso il mare, ruotata di `giro`
    const dir = new THREE.Vector3(-lato * Math.cos(p.giro), 0, Math.sin(p.giro)).normalize();
    const t = tronco(p.h, p.piega, dir);
    t.geo.translate(base.x, base.y, base.z);
    parti.push(t);
    const cima = t.cima.clone().add(base);
    // cocchi
    for (let k = 0; k < 3; k++) {
      const g = new THREE.SphereGeometry(0.1, 6, 5).toNonIndexed();
      const ang = k * 2.1 + rng();
      g.translate(cima.x + Math.cos(ang) * 0.13, cima.y - 0.12, cima.z + Math.sin(ang) * 0.13);
      parti.push({ geo: g, colore: C('#5b4026') });
    }
    const foglie = new THREE.Mesh(chioma(rng, new THREE.Vector3()), materialeFoglie);
    foglie.position.copy(cima);
    foglie.userData.fase = rng() * 6;
    chiome.push(foglie);
    gruppo.add(foglie);
    // ombra della chioma proiettata dal sole, più lunga col sole basso
    const lunghezza = Math.min(cima.y / alzoSole, 5);
    listaOmbre.push({
      x: cima.x - versoSole.x * lunghezza, z: cima.z - versoSole.y * lunghezza,
      lungo: 1.6 + lunghezza * 0.15, largo: 1.4, angolo: Math.atan2(versoSole.y, versoSole.x),
    });
  }

  for (const r of dati.rocce) {
    const centro = punto(r.s, r.z);
    const g = sasso(rng, r.r, r.r > 0.5 ? 1 : 0);
    g.scale(1.25, 0.7, 1);
    g.rotateY(rng() * 6);
    g.translate(centro.x, centro.y + r.r * 0.15, centro.z);
    const grigio = C('#8b8f88').multiplyScalar(0.9 + rng() * 0.2);
    const umido = C('#5f625c');
    parti.push({ geo: g, colore: (i, att) => (att.getY(i) < 0.12 ? umido : grigio) });
    if (r.r > 0.3) listaOmbre.push({ x: centro.x, z: centro.z, lungo: r.r * 1.5, largo: r.r * 1.2, angolo: 0 });
  }

  // cespugli e boscaglia nell'entroterra
  for (let k = 0; k < 26; k++) {
    const s = 11 + rng() * 22;
    const z = 4 - rng() * 70;
    const centro = punto(s, z);
    const r = s > 20 ? 1.2 + rng() * 1.8 : 0.45 + rng() * 0.5;
    for (let j = 0; j < 3; j++) {
      const g = sasso(rng, r * (0.6 + rng() * 0.4), 0);
      g.scale(1, 0.75, 1);
      g.translate(centro.x + (rng() - 0.5) * r * 1.4, centro.y + r * 0.4, centro.z + (rng() - 0.5) * r * 1.4);
      parti.push({ geo: g, colore: C(j % 2 ? '#4d7a38' : '#3d6630').multiplyScalar(0.9 + rng() * 0.25) });
    }
  }
  // due colline verdi in fondo: l'isola
  for (const [s, z, r, h] of [[48, -30, 22, 9], [42, -75, 18, 7]]) {
    const centro = punto(s, z);
    const g = sasso(rng, 1, 1);
    g.scale(r, h, r * 0.8);
    g.translate(centro.x, centro.y - 1, centro.z);
    parti.push({ geo: g, colore: C('#557a3d') });
  }

  for (const t of dati.tronchi) {
    const inizio = punto(t.s, t.z);
    const dir = new THREE.Vector3(Math.cos(t.angolo), 0, Math.sin(t.angolo));
    const punti = [0, 0.33, 0.66, 1].map((u) => {
      const p = inizio.clone().addScaledVector(dir, t.lunghezza * u);
      p.y = altezzaSabbia(p.x, p.z, riva) + 0.08 + 0.05 * Math.sin(u * 3);
      return p;
    });
    const piano = new THREE.Vector3(0, 1, 0);
    const g = tubo(punti, [0.13, 0.12, 0.11, 0.09], 7, piano);
    parti.push({ geo: g, colore: C('#9c8b76') });
    listaOmbre.push({ x: inizio.x + dir.x * t.lunghezza / 2, z: inizio.z + dir.z * t.lunghezza / 2, lungo: t.lunghezza * 0.6, largo: 0.35, angolo: t.angolo });
  }

  // conchiglie e una stella marina, vicino alla bottiglia
  for (const q of dati.conchiglie) {
    const p = punto(q.s, q.z);
    const g = new THREE.ConeGeometry(0.035, 0.06, 6).toNonIndexed();
    g.rotateZ(Math.PI / 2 - 0.3);
    g.rotateY(rng() * 6);
    g.translate(p.x, p.y + 0.015, p.z);
    parti.push({ geo: g, colore: C(rng() > 0.5 ? '#f3d2c1' : '#efe4cf') });
  }
  if (dati.stella) {
    const p = punto(dati.stella.s, dati.stella.z);
    const v = [];
    const raggio = (k) => (k % 2 ? 0.035 : 0.09);
    const centro = new THREE.Vector3(p.x, p.y + 0.025, p.z);
    const rotazione = rng() * 6;
    for (let k = 0; k < 10; k++) {
      const a0 = rotazione + (k / 10) * Math.PI * 2, a1 = rotazione + ((k + 1) / 10) * Math.PI * 2;
      const q0 = new THREE.Vector3(p.x + Math.cos(a0) * raggio(k), p.y + 0.008, p.z + Math.sin(a0) * raggio(k));
      const q1 = new THREE.Vector3(p.x + Math.cos(a1) * raggio(k + 1), p.y + 0.008, p.z + Math.sin(a1) * raggio(k + 1));
      v.push(centro, q1, q0);
    }
    parti.push({ geo: new THREE.BufferGeometry().setFromPoints(v), colore: C('#e98a4f') });
  }

  gruppo.add(new THREE.Mesh(unisci(parti), materiale));
  gruppo.add(ombre(listaOmbre, riva));

  const ancora = punto(dati.ancora.s, dati.ancora.z);

  return {
    gruppo,
    riva,
    ancora,
    /** Le chiome ondeggiano piano nel vento. */
    aggiorna(t) {
      for (const f of chiome) {
        f.rotation.z = 0.035 * Math.sin(t * 0.9 + f.userData.fase);
        f.rotation.x = 0.025 * Math.sin(t * 0.7 + f.userData.fase * 1.3);
      }
    },
  };
}

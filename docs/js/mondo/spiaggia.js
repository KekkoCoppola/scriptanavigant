// Le spiagge AAA: sabbia PBR con dune scolpite, battigia bagnata dinamica synced con le onde e scintillio di quarzo,
// palme con corteccia fibrosa e fronde traslucide mosse dal vento con ombre morbide reali,
// scogli con fascia di marea bagnata, legni spiaggiati, conchiglie scanalate, stella marina ed erba costiera instanziata.

import * as THREE from '../../vendor/three.js';
import { altezzaSabbia, distanzaRiva, xPerDistanza, rumore, glslRiva } from './riva.js';
import { glslEsclusioneBottiglia } from './bottiglia.js';
import { textureSabbia, textureCorteccia, textureFoglia, textureRoccia, textureLegno } from './texture.js';

// --- dati delle due spiagge (s: metri dalla riva verso terra; z: profondità) -----------------------
const VARIANTI = {
  partenza: {
    seme: 11,
    ancora: { s: 2.6, z: -0.2 },
    palme: [
      { s: 3.4, z: -5.4, h: 4.7, piega: 1.0, giro: 0.45 },
      { s: 2.3, z: -13.5, h: 5.0, piega: 1.25, giro: 0.1 },
      { s: 4.2, z: -21, h: 5.6, piega: 0.7, giro: 0.3 },
      { s: 9.5, z: -6, h: 5.8, piega: 0.45, giro: -0.3 },
      { s: 7.5, z: -28, h: 6.2, piega: 0.55, giro: 0 },
      { s: 5.5, z: -38, h: 5.5, piega: 0.8, giro: 0.2 },
    ],
    rocce: [
      { s: -0.4, z: -12, r: 0.75 }, { s: 0.6, z: -12.9, r: 0.45 }, { s: -1.2, z: -11.1, r: 0.35 },
      { s: -6, z: -30, r: 1.6 }, { s: 1.6, z: -5.6, r: 0.22 }, { s: 13, z: -14, r: 1.1 },
    ],
    tronchi: [{ s: 4.5, z: -10.5, lunghezza: 1.5, angolo: -0.55 }],
    conchiglie: [{ s: 1.9, z: -0.9 }, { s: 3.4, z: 0.4 }, { s: 2.2, z: -2.1 }, { s: 2.95, z: 0.55 }],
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
      { s: 2.9, z: -8.1, r: 0.8 }, { s: -3.2, z: -20, r: 1.2 }, { s: 1.4, z: -1.9, r: 0.16 },
    ],
    tronchi: [{ s: 5.2, z: -4.2, lunghezza: 1.45, angolo: 1.18 }],
    conchiglie: [{ s: 2.0, z: -1.2 }, { s: 3.6, z: 0.2 }, { s: 2.4, z: 0.65 }],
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

/** Fonde geometrie non indicizzate conservando position, uv, normali e colore per vertice. */
function unisci(parti) {
  let n = 0;
  for (const { geo } of parti) n += geo.attributes.position.count;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  let o = 0;
  for (const { geo, colore } of parti) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const a = g.attributes.position;
    const u = g.attributes.uv;
    for (let i = 0; i < a.count; i++) {
      const idx = o + i;
      const x = a.getX(i), y = a.getY(i), z = a.getZ(i);
      pos[idx * 3] = x;
      pos[idx * 3 + 1] = y;
      pos[idx * 3 + 2] = z;
      if (u) {
        uv[idx * 2] = u.getX(i);
        uv[idx * 2 + 1] = u.getY(i);
      } else {
        uv[idx * 2] = x * 0.6 + z * 0.25;
        uv[idx * 2 + 1] = y * 0.6 + z * 0.6;
      }
      const c = typeof colore === 'function' ? colore(i, a) : colore;
      col[idx * 3] = c.r;
      col[idx * 3 + 1] = c.g;
      col[idx * 3 + 2] = c.b;
    }
    o += a.count;
  }
  const res = new THREE.BufferGeometry();
  res.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  res.setAttribute('color', new THREE.BufferAttribute(col, 3));
  res.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  res.computeVertexNormals();
  return res;
}

/** Tubo lungo una curva piana con UV cilindriche continue. */
function tubo(punti, raggi, lati, piano, scalaV = 0.65) {
  const pos = [];
  const uvs = [];
  const anelli = punti.map((p, i) => {
    const t = new THREE.Vector3().subVectors(punti[Math.min(i + 1, punti.length - 1)], punti[Math.max(i - 1, 0)]).normalize();
    const n = new THREE.Vector3().crossVectors(t, piano).normalize();
    return Array.from({ length: lati + 1 }, (_, k) => {
      const a = (k / lati) * Math.PI * 2;
      return p.clone().addScaledVector(n, Math.cos(a) * raggi[i]).addScaledVector(piano, Math.sin(a) * raggi[i]);
    });
  });
  for (let i = 0; i < anelli.length - 1; i++) {
    const v0 = i * scalaV;
    const v1 = (i + 1) * scalaV;
    for (let k = 0; k < lati; k++) {
      const u0 = k / lati;
      const u1 = (k + 1) / lati;
      const a = anelli[i][k], b = anelli[i][k + 1], c = anelli[i + 1][k], d = anelli[i + 1][k + 1];
      pos.push(a, c, b, b, c, d);
      uvs.push(u0, v0, u0, v1, u1, v0, u1, v0, u0, v1, u1, v1);
    }
  }
  const g = new THREE.BufferGeometry().setFromPoints(pos);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.userData.anello = lati * 6;
  return g;
}

function sasso(rng, raggio, dettaglio = 2) {
  const segW = dettaglio >= 2 ? 18 : 10;
  const segH = dettaglio >= 2 ? 12 : 7;
  const g = new THREE.SphereGeometry(raggio, segW, segH);
  const a = g.attributes.position;
  const u = g.attributes.uv;
  const v = new THREE.Vector3();
  const sx = rng() * 10, sy = rng() * 10;
  for (let i = 0; i < a.count; i++) {
    v.fromBufferAttribute(a, i);
    const n1 = rumore(v.x * 2.2 + sx, v.y * 2.2 + v.z * 2.0 + sy);
    const n2 = rumore(v.z * 4.6 - sy, v.x * 4.6 + v.y * 4.2 + sx);
    const k = 1 + 0.24 * (n1 - 0.5) * 2 + 0.08 * (n2 - 0.5) * 2;
    v.multiplyScalar(k);
    a.setXYZ(i, v.x, v.y, v.z);
    if (u) u.setXY(i, (v.x + v.z) * 0.6, v.y * 0.8);
  }
  g.computeVertexNormals();
  return g.toNonIndexed();
}

// --- palme ------------------------------------------------------------------------------------------
function tronco(h, piega, dir) {
  const N = 22;
  const punti = [];
  const raggi = [];
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1);
    const sporgenza = piega * 0.42 * h * u * u;
    punti.push(new THREE.Vector3(dir.x * sporgenza, h * u - 0.3, dir.z * sporgenza));
    raggi.push((0.18 - 0.08 * u) * (i % 2 ? 0.98 : 1.07));
  }
  const piano = new THREE.Vector3(-dir.z, 0, dir.x);
  const geo = tubo(punti, raggi, 10, piano, 0.52);
  const chiaro = C('#a07a52');
  const scuro = C('#735336');
  return {
    geo,
    colore: (i) => {
      const anello = Math.floor(i / geo.userData.anello);
      const t = anello / (N - 1);
      return (anello % 2 ? chiaro : scuro).clone().multiplyScalar(0.84 + 0.24 * t);
    },
    cima: punti[N - 1],
  };
}

function chioma(rng, cima) {
  const pos = [];
  const col = [];
  const uvs = [];
  const verdi = [C('#44883c'), C('#529a42'), C('#387433'), C('#62a449')];
  const n = 10;
  const aggiungi = (a, b, c, ua, ub, uc, ca, cb, cc) => {
    pos.push(a, b, c);
    uvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
    col.push(ca, cb, cc);
  };
  for (let k = 0; k < n + 4; k++) {
    const giovane = k >= n;
    const theta = (k / n) * Math.PI * 2 + rng() * 0.35;
    const L = giovane ? 0.95 + rng() * 0.3 : 1.75 + rng() * 0.55;
    const alza = giovane ? 0.92 : 0.36;
    const cade = giovane ? 0.2 : 0.78 + rng() * 0.25;
    const W = giovane ? 0.19 : 0.36;
    const dir = new THREE.Vector3(Math.cos(theta), 0, Math.sin(theta));
    const lato = new THREE.Vector3(-dir.z, 0, dir.x);
    const base = verdi[k % verdi.length];
    const S = 12;
    let prec = null;
    for (let i = 0; i <= S; i++) {
      const u = i / S;
      const centro = cima.clone().addScaledVector(dir, L * u).add(new THREE.Vector3(0, L * (alza * u - cade * u * u), 0));
      const serra = i % 2 ? 0.62 : 1.0;
      const w = W * Math.pow(Math.sin(Math.PI * Math.min(u * 1.08, 1)), 0.68) * serra;
      const sx = centro.clone().addScaledVector(lato, w).add(new THREE.Vector3(0, -0.11 * w, 0));
      const dx = centro.clone().addScaledVector(lato, -w).add(new THREE.Vector3(0, -0.11 * w, 0));
      const colC = base.clone().multiplyScalar(0.8 + 0.32 * u);
      const colB = colC.clone().multiplyScalar(0.92);
      if (prec) {
        aggiungi(prec.centro, prec.sx, centro, [0.5, prec.u], [0, prec.u], [0.5, u], prec.colC, prec.colB, colC);
        aggiungi(prec.sx, sx, centro, [0, prec.u], [0, u], [0.5, u], prec.colB, colB, colC);
        aggiungi(prec.centro, centro, prec.dx, [0.5, prec.u], [0.5, u], [1, prec.u], prec.colC, colC, prec.colB);
        aggiungi(prec.dx, centro, dx, [1, prec.u], [0.5, u], [1, u], prec.colB, colC, colB);
      }
      prec = { centro, sx, dx, u, colC, colB };
    }
  }
  const g = new THREE.BufferGeometry().setFromPoints(pos);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  const colori = new Float32Array(col.length * 3);
  col.forEach((c, i) => colori.set([c.r, c.g, c.b], i * 3));
  g.setAttribute('color', new THREE.BufferAttribute(colori, 3));
  g.computeVertexNormals();
  return g;
}

// Conchiglia scanalata (capasanta / conchiglia di mare scolpita)
function creaConchiglia(rng) {
  const pos = [];
  const uvs = [];
  const S = 10;
  const R = 8;
  const raggio = 0.042 + rng() * 0.015;
  const p = (u, v) => {
    const a = (u - 0.5) * Math.PI * 0.9;
    const rad = v * raggio * (0.3 + 0.7 * Math.cos(a * 0.55));
    const costola = Math.sin(u * Math.PI * 10) * 0.0028 * v;
    const cupola = Math.sin(v * Math.PI * 0.85) * 0.015 + costola;
    return [Math.sin(a) * rad, cupola, Math.cos(a) * rad];
  };
  for (let i = 0; i < S; i++) {
    for (let j = 0; j < R; j++) {
      const u0 = i / S, u1 = (i + 1) / S, v0 = j / R, v1 = (j + 1) / R;
      const a = p(u0, v0), b = p(u1, v0), c = p(u0, v1), d = p(u1, v1);
      pos.push(...a, ...c, ...b, ...b, ...c, ...d);
      uvs.push(u0, v0, u0, v1, u1, v0, u1, v0, u0, v1, u1, v1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

// Stella marina tridimensionale a 5 braccia smussate
function creaStellaMarina(rotazione) {
  const pos = [];
  const punte = 10;
  const raggio = (k) => (k % 2 ? 0.036 : 0.098);
  const centroAlto = new THREE.Vector3(0, 0.03, 0);
  const bordo = [];
  for (let k = 0; k < punte; k++) {
    const a = rotazione + (k / punte) * Math.PI * 2;
    const r = raggio(k);
    const y = k % 2 ? 0.012 : 0.005;
    bordo.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
  }
  for (let k = 0; k < punte; k++) {
    const q0 = bordo[k];
    const q1 = bordo[(k + 1) % punte];
    pos.push(centroAlto, q1, q0);
    // piccola cresta mediana lungo le braccia
    if (k % 2 === 0) {
      const qPrev = bordo[(k - 1 + punte) % punte];
      const punta = q0.clone().setY(0.002);
      const colmo = q0.clone().multiplyScalar(0.58).setY(0.024);
      pos.push(centroAlto, qPrev, colmo, centroAlto, colmo, q1, colmo, qPrev, punta, colmo, punta, q1);
    }
  }
  const g = new THREE.BufferGeometry().setFromPoints(pos);
  g.computeVertexNormals();
  return g;
}

// --- ombre morbide di contatto a terra (solo per rocce e legni appoggiati) -----------------------
let texturaOmbra = null;
function ombraTexture() {
  if (texturaOmbra) return texturaOmbra;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(0,0,0,0.45)');
  r.addColorStop(0.65, 'rgba(0,0,0,0.16)');
  r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  texturaOmbra = new THREE.CanvasTexture(c);
  return texturaOmbra;
}

function ombreContatto(elenco, riva) {
  const pos = [];
  const uv = [];
  const N = 3;
  for (const { x, z, lungo, largo, angolo } of elenco) {
    const ca = Math.cos(angolo), sa = Math.sin(angolo);
    const punto = (i, j) => {
      const u = i / N, v = j / N;
      const a = (u - 0.5) * 2 * lungo, b = (v - 0.5) * 2 * largo;
      const px = x + a * ca - b * sa, pz = z + a * sa + b * ca;
      return { p: [px, altezzaSabbia(px, pz, riva) + 0.015, pz], t: [u, v] };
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
    map: ombraTexture(), transparent: true, depthWrite: false, color: 0x3b2c1a, opacity: 0.42,
  }));
  m.renderOrder = 0.4;
  return m;
}

// --- la spiaggia -------------------------------------------------------------------------------------
/**
 * @param {'partenza'|'arrivo'} variante
 * @param {{lato:number, fase:number}} riva
 * @param {THREE.Vector3} soleDir
 */
export function creaSpiaggia(variante, riva, soleDir) {
  const dati = VARIANTI[variante];
  const rng = casuale(dati.seme);
  const gruppo = new THREE.Group();
  const lato = riva.lato;
  const ancora = (() => {
    const x = xPerDistanza(dati.ancora.s, dati.ancora.z, riva);
    return new THREE.Vector3(x, altezzaSabbia(x, dati.ancora.z, riva), dati.ancora.z);
  })();
  const punto = (s, z) => {
    const x = xPerDistanza(s, z, riva);
    return new THREE.Vector3(x, altezzaSabbia(x, z, riva), z);
  };

  // --- 1. Sabbia PBR con battigia bagnata dinamica e scintillio al sole ---
  const texSabbia = textureSabbia();
  const uniformsSabbia = {
    uTempo: { value: 0 },
    uLato: { value: lato },
    uFase: { value: riva.fase },
    uTerra: { value: 1 },
    uSoleDir: { value: soleDir.clone() },
    uSoleColore: { value: new THREE.Color('#fff3d6') },
    uInvBottiglia: { value: new THREE.Matrix4() },
    uEscludiBottiglia: { value: 0 },
  };

  const matSabbia = new THREE.MeshStandardMaterial({
    map: texSabbia.albedo,
    normalMap: texSabbia.normale,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: texSabbia.orm,
    aoMap: texSabbia.orm,
    aoMapIntensity: 0.45,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.95,
  });

  matSabbia.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniformsSabbia);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorldSabbia;\nvarying vec3 vWorldNormSabbia;`)
      .replace('#include <worldpos_vertex>', `
        #include <worldpos_vertex>
        vWorldSabbia = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWorldNormSabbia = normalize(mat3(modelMatrix) * objectNormal);
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `
        #include <common>
        uniform float uTempo;
        uniform float uLato;
        uniform float uFase;
        uniform float uTerra;
        uniform vec3 uSoleDir;
        uniform vec3 uSoleColore;
        varying vec3 vWorldSabbia;
        varying vec3 vWorldNormSabbia;
        ${glslRiva()}
        ${glslEsclusioneBottiglia()}
        float cicloSabbia(vec2 p, float t) { return fract(t * 0.12 + p.y * 0.011 + 0.12 * sin(p.y * 0.07 + uFase)); }
        float bagnatoOnda(vec2 p, float t) {
          float q = cicloSabbia(p, t);
          float r = q < 0.6 ? 0.0 : (q < 0.7 ? smoothstep(0.6, 0.7, q) : 1.0 - smoothstep(0.7, 1.0, q));
          float d = -distanzaRiva(p);
          return r * (1.0 - smoothstep(-1.4, 1.6, d));
        }
      `)
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        if (margineBottiglia(vWorldSabbia) < 0.0) discard;
        // campionamento stocastico a doppia scala ruotata: zero ripetizioni visibili sulla spiaggia
        vec2 uvAltS = mat2(0.8, -0.6, 0.6, 0.8) * (vWorldSabbia.xz * 0.43);
        vec3 granoMacro = texture2D(map, uvAltS).rgb;
        float mixMacro = 0.5 + 0.5 * sin(vWorldSabbia.x * 0.37 + vWorldSabbia.z * 0.29);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (granoMacro * 1.03), 0.45 * mixMacro);

        float distS = distanzaRiva(vWorldSabbia.xz);
        float risacca = bagnatoOnda(vWorldSabbia.xz, uTempo);
        float fasciaUmida = clamp((1.0 - smoothstep(-0.2, 2.3, distS)) + risacca * 0.92, 0.0, 1.0);
        // bordo più scuro dove la risacca si asciuga e sabbia bagnata calda e satura
        float bordoBagno = smoothstep(0.35, 0.85, fasciaUmida) * (1.0 - smoothstep(0.85, 1.0, fasciaUmida));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.50, 0.46, 0.42), fasciaUmida * 0.88);
        diffuseColor.rgb *= (1.0 - bordoBagno * 0.12);
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        float distSR = distanzaRiva(vWorldSabbia.xz);
        float risaccaR = bagnatoOnda(vWorldSabbia.xz, uTempo);
        float bagnata = clamp((1.0 - smoothstep(-0.2, 1.5, distSR)) + risaccaR, 0.0, 1.0);
        float microPozza = smoothstep(0.42, 0.72, texture2D(roughnessMap, vWorldSabbia.xz * 0.28).g);
        // sul bagnasciuga la pellicola d'acqua fa diventare la sabbia uno specchio morbido e irregolare
        roughnessFactor = mix(roughnessFactor, mix(0.06, 0.22, microPozza), bagnata * 0.94);
      `)
      .replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        // scintillio di micro-cristalli puntiformi sulla sabbia asciutta e umida al sole
        float sparkMask = texture2D(roughnessMap, vRoughnessMapUv * 1.9).b;
        vec2 nGrain = texture2D(normalMap, vNormalMapUv * 1.9).xy * 2.0 - 1.0;
        vec3 nSpark = normalize(vWorldNormSabbia + vec3(nGrain.x, 0.0, nGrain.y) * 0.42);
        vec3 viewS = normalize(cameraPosition - vWorldSabbia);
        vec3 halfS = normalize(uSoleDir + viewS);
        float ndhS = max(dot(nSpark, halfS), 0.0);
        float distSE = distanzaRiva(vWorldSabbia.xz);
        float zonaSabbia = smoothstep(-0.1, 0.6, distSE) * (1.0 - smoothstep(9.0, 14.0, distSE));
        float glintS = pow(ndhS, 140.0) * smoothstep(0.5, 0.98, sparkMask) * zonaSabbia * 2.6;
        totalEmissiveRadiance += uSoleColore * glintS;
      `);
  };

  const larghezza = 74, profondita = 148;
  const sabbia = new THREE.PlaneGeometry(larghezza, profondita, 92, 150);
  sabbia.rotateX(-Math.PI / 2);
  const centroX = xPerDistanza(25, 0, { lato, fase: 0 });
  const centroZ = 25 - profondita / 2;
  const a = sabbia.attributes.position;
  const sabbiaUv = sabbia.attributes.uv;
  const colori = new Float32Array(a.count * 3);
  const bagnata = C('#b8925e'), umida = C('#cfac79'), asciutta = C('#eed8a8'), erba = C('#a8a85e'), bosco = C('#62843e'), scuro = C('#476632');
  const c = new THREE.Color();
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i) + centroX;
    const z = a.getZ(i) + centroZ;
    const y = altezzaSabbia(x, z, riva);
    a.setXYZ(i, x, y, z);
    sabbiaUv.setXY(i, x * 1.15, z * 1.15);
    const s = distanzaRiva(x, z, riva);
    c.copy(bagnata).lerp(umida, liscio(-1.4, 0.3, s)).lerp(asciutta, liscio(0.5, 2.1, s));
    c.multiplyScalar(0.95 + 0.09 * rumore(x * 0.85, z * 0.85));
    c.lerp(erba, liscio(10, 15, s) * 0.82).lerp(bosco, liscio(15, 21, s)).lerp(scuro, liscio(24, 34, s));
    colori.set([c.r, c.g, c.b], i * 3);
  }
  sabbia.setAttribute('color', new THREE.BufferAttribute(colori, 3));
  sabbia.computeVertexNormals();
  const sabbiaMesh = new THREE.Mesh(sabbia, matSabbia);
  sabbiaMesh.receiveShadow = true;
  gruppo.add(sabbiaMesh);

  // --- 2. Materiali PBR per palme, rocce, legni e dettagli ---
  const texCort = textureCorteccia();
  const matCorteccia = new THREE.MeshStandardMaterial({
    map: texCort.albedo, normalMap: texCort.normale, normalScale: new THREE.Vector2(1.1, 1.1),
    vertexColors: true, roughness: 0.86, metalness: 0.0,
  });

  const texFoglia = textureFoglia();
  const uniformsVento = {
    uTempo: { value: 0 },
    uSoleDir: { value: soleDir.clone() },
    uSoleColore: { value: new THREE.Color('#fff3d6') },
  };
  const ventoVertex = (shader) => {
    shader.uniforms.uTempo = uniformsVento.uTempo;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `
        #include <common>
        uniform float uTempo;
      `)
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float piegaF = pow(clamp(length(position.xz) / 1.8, 0.0, 1.0), 1.5);
        float raffica = sin(uTempo * 1.45 + position.x * 1.9 + position.z * 1.5);
        float fruscio = cos(uTempo * 3.8 + position.x * 6.5 + position.z * 5.2) * 0.025;
        transformed.x += (raffica * 0.09 + fruscio) * piegaF;
        transformed.y -= abs(raffica) * 0.035 * piegaF;
        transformed.z += cos(uTempo * 1.15 + position.z * 1.7) * 0.07 * piegaF;
      `);
  };

  const matFoglie = new THREE.MeshStandardMaterial({
    map: texFoglia.albedo, normalMap: texFoglia.normale, normalScale: new THREE.Vector2(0.75, 0.75),
    vertexColors: true, roughness: 0.48, metalness: 0.0, side: THREE.DoubleSide,
  });
  matFoglie.onBeforeCompile = (shader) => {
    ventoVertex(shader);
    shader.uniforms.uSoleDir = uniformsVento.uSoleDir;
    shader.uniforms.uSoleColore = uniformsVento.uSoleColore;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorldFoglia;`)
      .replace('#include <worldpos_vertex>', `
        #include <worldpos_vertex>
        vWorldFoglia = (modelMatrix * vec4(transformed, 1.0)).xyz;
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `
        #include <common>
        uniform vec3 uSoleDir;
        uniform vec3 uSoleColore;
        varying vec3 vWorldFoglia;
      `)
      .replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        // traslucenza verde-oro quando la fronda è retroilluminata dal sole
        vec3 vf = normalize(cameraPosition - vWorldFoglia);
        float back = pow(max(dot(vf, -uSoleDir), 0.0), 2.4);
        totalEmissiveRadiance += diffuseColor.rgb * uSoleColore * back * 0.55;
      `);
  };
  const matProfonditaFoglie = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  matProfonditaFoglie.onBeforeCompile = ventoVertex;

  const texRoccia = textureRoccia();
  const matRocce = new THREE.MeshStandardMaterial({
    map: texRoccia.albedo, normalMap: texRoccia.normale, normalScale: new THREE.Vector2(1.25, 1.25),
    vertexColors: true, roughness: 0.74, metalness: 0.02, envMapIntensity: 0.9,
  });

  const texLegno = textureLegno();
  const matLegni = new THREE.MeshStandardMaterial({
    map: texLegno.albedo, normalMap: texLegno.normale, normalScale: new THREE.Vector2(1.0, 1.0),
    vertexColors: true, roughness: 0.85, metalness: 0.0,
  });

  const matDettagli = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.42, metalness: 0.04, envMapIntensity: 1.0,
  });

  // --- 3. Costruzione oggetti fusi per materiale ---
  const partiTronchi = [];
  const partiRocce = [];
  const partiLegni = [];
  const partiDettagli = [];
  const listaOmbre = [];
  const chiome = [];

  for (const p of dati.palme) {
    const base = punto(p.s, p.z);
    const dir = new THREE.Vector3(-lato * Math.cos(p.giro), 0, Math.sin(p.giro)).normalize();
    const t = tronco(p.h, p.piega, dir);
    t.geo.translate(base.x, base.y, base.z);
    partiTronchi.push(t);
    const cima = t.cima.clone().add(base);

    for (let k = 0; k < 3; k++) {
      const g = new THREE.SphereGeometry(0.105, 8, 6).toNonIndexed();
      const ang = k * 2.1 + rng();
      g.translate(cima.x + Math.cos(ang) * 0.13, cima.y - 0.12, cima.z + Math.sin(ang) * 0.13);
      partiTronchi.push({ geo: g, colore: C('#5b4026') });
    }

    const foglie = new THREE.Mesh(chioma(rng, new THREE.Vector3()), matFoglie);
    foglie.customDepthMaterial = matProfonditaFoglie;
    foglie.castShadow = true;
    foglie.receiveShadow = true;
    foglie.position.copy(cima);
    foglie.userData.fase = rng() * 6;
    chiome.push(foglie);
    gruppo.add(foglie);
  }

  for (const r of dati.rocce) {
    const centro = punto(r.s, r.z);
    const g = sasso(rng, r.r, r.r > 0.4 ? 2 : 1);
    g.scale(1.25, 0.68, 1);
    g.rotateY(rng() * 6);
    g.translate(centro.x, centro.y + r.r * 0.04, centro.z);
    const grigio = C('#939790').multiplyScalar(0.88 + rng() * 0.22);
    const umido = C('#454a46');
    partiRocce.push({ geo: g, colore: (i, att) => (att.getY(i) < 0.16 ? umido : grigio) });
    if (r.r > 0.3) listaOmbre.push({ x: centro.x, z: centro.z, lungo: r.r * 1.35, largo: r.r * 1.1, angolo: 0 });
  }

  for (let k = 0; k < 28; k++) {
    const s = 11 + rng() * 22;
    const z = 4 - rng() * 72;
    const centro = punto(s, z);
    const r = s > 20 ? 1.2 + rng() * 1.8 : 0.45 + rng() * 0.55;
    for (let j = 0; j < 3; j++) {
      const g = sasso(rng, r * (0.6 + rng() * 0.4), 1);
      g.scale(1, 0.72, 1);
      g.translate(centro.x + (rng() - 0.5) * r * 1.4, centro.y + r * 0.38, centro.z + (rng() - 0.5) * r * 1.4);
      partiDettagli.push({ geo: g, colore: C(j % 2 ? '#4d7a38' : '#3d6630').multiplyScalar(0.88 + rng() * 0.28) });
    }
  }

  // due colline verdi in fondo: profilo morbido dell'isola
  for (const [s, z, r, h] of [[48, -30, 22, 9.5], [42, -75, 19, 7.5]]) {
    const centro = punto(s, z);
    const g = sasso(rng, 1, 2);
    g.scale(r, h, r * 0.8);
    g.translate(centro.x, centro.y - 1.2, centro.z);
    partiDettagli.push({ geo: g, colore: C('#52783b') });
  }

  for (const t of dati.tronchi) {
    const inizio = punto(t.s, t.z);
    const dir = new THREE.Vector3(Math.cos(t.angolo), 0, Math.sin(t.angolo));
    const punti = [0, 0.33, 0.66, 1].map((u) => {
      const p = inizio.clone().addScaledVector(dir, t.lunghezza * u);
      p.y = altezzaSabbia(p.x, p.z, riva) + 0.08 + 0.05 * Math.sin(u * 3);
      return p;
    });
    const g = tubo(punti, [0.13, 0.12, 0.11, 0.085], 10, new THREE.Vector3(0, 1, 0), 0.7);
    partiLegni.push({ geo: g, colore: C('#b8a58e') });
    listaOmbre.push({
      x: inizio.x + dir.x * t.lunghezza / 2, z: inizio.z + dir.z * t.lunghezza / 2,
      lungo: t.lunghezza * 0.58, largo: 0.3, angolo: t.angolo,
    });
  }

  for (const q of dati.conchiglie) {
    const p = punto(q.s, q.z);
    const g = creaConchiglia(rng);
    g.rotateX(rng() > 0.4 ? 0 : Math.PI);
    g.rotateY(rng() * 6);
    g.translate(p.x, p.y + 0.008, p.z);
    partiDettagli.push({ geo: g, colore: C(rng() > 0.5 ? '#f5d7c6' : '#efe3cc') });
  }
  if (dati.stella) {
    const p = punto(dati.stella.s, dati.stella.z);
    const g = creaStellaMarina(rng() * 6);
    g.translate(p.x, p.y + 0.004, p.z);
    partiDettagli.push({ geo: g, colore: C('#ea7c42') });
  }

  const aggiungiMesh = (parti, mat, { ombra = false, riceve = true } = {}) => {
    if (!parti.length) return null;
    const m = new THREE.Mesh(unisci(parti), mat);
    m.castShadow = ombra;
    m.receiveShadow = riceve;
    gruppo.add(m);
    return m;
  };
  aggiungiMesh(partiTronchi, matCorteccia, { ombra: true, riceve: true });
  aggiungiMesh(partiRocce, matRocce, { ombra: true, riceve: true });
  aggiungiMesh(partiLegni, matLegni, { ombra: true, riceve: true });
  aggiungiMesh(partiDettagli, matDettagli, { ombra: false, riceve: true });

  // --- 4. Ciuffi d'erba costiera lungo le dune (1 sola draw call InstancedMesh + vento GPU) ---
  const geoFilo = new THREE.PlaneGeometry(0.055, 0.42, 1, 5);
  geoFilo.translate(0, 0.21, 0);
  // rastremazione verso la punta
  const fp = geoFilo.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    const u = fp.getY(i) / 0.42;
    fp.setX(i, fp.getX(i) * (1 - u * 0.88));
    fp.setZ(i, u * u * 0.08);
  }
  geoFilo.computeVertexNormals();
  const matErba = new THREE.MeshStandardMaterial({
    color: '#6b9445', roughness: 0.65, side: THREE.DoubleSide,
  });
  matErba.onBeforeCompile = (shader) => {
    shader.uniforms.uTempo = uniformsVento.uTempo;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTempo;`)
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float h = clamp(position.y / 0.42, 0.0, 1.0);
        vec4 inst = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float sway = sin(uTempo * 1.9 + inst.x * 1.7 + inst.z * 1.3);
        transformed.x += sway * 0.11 * h * h;
        transformed.z += cos(uTempo * 1.5 + inst.z * 2.1) * 0.07 * h * h;
      `);
  };
  const CIUFFI = 60;
  const erbaInst = new THREE.InstancedMesh(geoFilo, matErba, CIUFFI);
  erbaInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < CIUFFI; i++) {
    const s = 6.5 + Math.floor(i / 5) * 1.1 + (rng() - 0.5) * 0.8;
    const z = -2.5 - (i % 12) * 3.1 + (rng() - 0.5) * 1.4;
    const posE = punto(s, z);
    dummy.position.set(posE.x + (rng() - 0.5) * 0.35, posE.y - 0.02, posE.z + (rng() - 0.5) * 0.35);
    dummy.rotation.set((rng() - 0.5) * 0.35, rng() * Math.PI * 2, (rng() - 0.5) * 0.35);
    const sc = 0.75 + rng() * 0.7;
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    erbaInst.setMatrixAt(i, dummy.matrix);
  }
  erbaInst.instanceMatrix.needsUpdate = true;
  gruppo.add(erbaInst);

  if (listaOmbre.length) gruppo.add(ombreContatto(listaOmbre, riva));

  return {
    gruppo,
    riva,
    ancora,
    impostaLuce(luce) {
      uniformsSabbia.uSoleDir.value.copy(luce.soleDir);
      uniformsSabbia.uSoleColore.value.set(luce.sole);
      uniformsVento.uSoleDir.value.copy(luce.soleDir);
      uniformsVento.uSoleColore.value.set(luce.sole);
    },
    aggiorna(t) {
      uniformsSabbia.uTempo.value = t;
      uniformsVento.uTempo.value = t;
      for (const f of chiome) {
        f.rotation.z = 0.032 * Math.sin(t * 0.9 + f.userData.fase);
        f.rotation.x = 0.022 * Math.sin(t * 0.7 + f.userData.fase * 1.3);
      }
    },
    impostaBottiglia(corpo, attiva) {
      uniformsSabbia.uEscludiBottiglia.value = attiva ? 1 : 0;
      if (attiva) uniformsSabbia.uInvBottiglia.value.copy(corpo.matrixWorld).invert();
    },
  };
}

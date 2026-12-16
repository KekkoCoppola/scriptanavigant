// Generazione procedurale di texture PBR senza richieste di rete, e baking dell'ambiente IBL (PMREM).
// Tutte le texture sono ripetibili senza giunture (periodiche) e generate una sola volta all'avvio.

import * as THREE from '../../vendor/three.js';

// --- utilità di rumore periodico (senza giunture su griglia NxN) -----------------------------------

function hash2i(ix, iy, period, seme) {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263 + seme * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noisePeriodico(u, v, freq, seme) {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2i(ix, iy, freq, seme);
  const b = hash2i(ix + 1, iy, freq, seme);
  const c = hash2i(ix, iy + 1, freq, seme);
  const d = hash2i(ix + 1, iy + 1, freq, seme);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbmPeriodico(u, v, baseFreq, octaves, seme) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noisePeriodico(u, v, freq, seme + i * 19);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

// Restituisce { f1, f2 } distanze cellulari periodiche su griglia freq x freq
function worleyPeriodico(u, v, freq, seme) {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let f1 = 9;
  let f2 = 9;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx;
      const cy = iy + dy;
      const jx = cx + 0.15 + 0.7 * hash2i(cx, cy, freq, seme);
      const jy = cy + 0.15 + 0.7 * hash2i(cx, cy, freq, seme + 73);
      const ddx = jx - x;
      const ddy = jy - y;
      const dist = Math.hypot(ddx, ddy);
      if (dist < f1) {
        f2 = f1;
        f1 = dist;
      } else if (dist < f2) {
        f2 = dist;
      }
    }
  }
  return { f1, f2 };
}

function creaDataTexture(data, size, { colorSpace = THREE.NoColorSpace, repeat = true, mipmaps = true } = {}) {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = colorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  tex.generateMipmaps = mipmaps;
  tex.needsUpdate = true;
  return tex;
}

function normaliDaAltezza(heights, size, forza) {
  const out = new Uint8Array(size * size * 4);
  const idx = (x, y) => ((y + size) % size) * size + ((x + size) % size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = heights[idx(x - 1, y)];
      const r = heights[idx(x + 1, y)];
      const u = heights[idx(x, y - 1)];
      const d = heights[idx(x, y + 1)];
      const dx = (l - r) * forza;
      const dy = (u - d) * forza;
      const len = Math.hypot(dx, dy, 1);
      const o = (y * size + x) * 4;
      out[o] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
      out[o + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      out[o + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      out[o + 3] = 255;
    }
  }
  return out;
}

const clamp255 = (v) => Math.max(0, Math.min(255, Math.round(v)));
const smoothstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// --- cache delle texture ---------------------------------------------------------------------------
const cache = {};

/**
 * Mappa impacchettata per il mare (256x256):
 * R, G = mappa normale di increspature capillari (X, Y in [0, 1])
 * B    = maschera organica della schiuma a merletto
 * A    = reticolo caustico di Voronoi per il fondale basso
 */
export function mappaMare() {
  if (cache.mare) return cache.mare;
  const N = 256;
  const heights = new Float32Array(N * N);
  const foam = new Uint8Array(N * N);
  const caustic = new Uint8Array(N * N);

  for (let y = 0; y < N; y++) {
    const v = y / N;
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const i = y * N + x;

      // increspature capillari multi-direzionali perfettamente periodiche
      const warp = fbmPeriodico(u, v, 4, 3, 11) * 0.12;
      const h =
        Math.sin((u * 3 + v * 2 + warp) * Math.PI * 2) * 0.25 +
        Math.sin((u * 5 - v * 4 + warp * 1.4) * Math.PI * 2) * 0.18 +
        Math.sin((u * 9 + v * 7) * Math.PI * 2) * 0.11 +
        fbmPeriodico(u, v, 16, 3, 29) * 0.45;
      heights[i] = h;

      // schiuma cellulare a bolle
      const w1 = worleyPeriodico(u, v, 10, 41);
      const w2 = worleyPeriodico(u + 0.03, v + 0.07, 22, 83);
      const web1 = smoothstep(0.06, 0.28, w1.f2 - w1.f1);
      const web2 = smoothstep(0.05, 0.25, w2.f2 - w2.f1);
      const grain = fbmPeriodico(u, v, 12, 3, 57);
      const cell = (1 - web1 * 0.65) * 0.55 + (1 - web2 * 0.7) * 0.35 + grain * 0.4;
      foam[i] = clamp255(smoothstep(0.32, 0.88, cell) * 255);

      // caustiche subacquee nitide ai bordi delle celle
      const wc = worleyPeriodico(u + grain * 0.04, v - grain * 0.04, 7, 101);
      const wc2 = worleyPeriodico(u + 0.21 - grain * 0.03, v + 0.43 + grain * 0.03, 11, 131);
      const edge = 1 - smoothstep(0.0, 0.18, wc.f2 - wc.f1);
      const c2 = 1 - smoothstep(0.0, 0.2, wc2.f2 - wc2.f1);
      const cVal = Math.pow(Math.max(edge, c2 * 0.65), 1.65);
      caustic[i] = clamp255(cVal * 255);
    }
  }

  const norms = normaliDaAltezza(heights, N, 2.2);
  for (let i = 0; i < N * N; i++) {
    const o = i * 4;
    norms[o + 2] = foam[i];
    norms[o + 3] = caustic[i];
  }
  cache.mare = creaDataTexture(norms, N, { colorSpace: THREE.NoColorSpace });
  return cache.mare;
}

/**
 * Set PBR per la sabbia ad alta definizione (512x512):
 * - albedo: grana minerale naturale (quarzo, conchiglie tritate, granelli scuri) senza strisce ripetitive
 * - normale: micro-rilievo granulare sabbioso + leggerissime ondulazioni naturali spezzate
 * - orm: R = AO micro-grana, G = roughness, B = scintillio puntiforme di singoli grani di quarzo
 */
export function textureSabbia() {
  if (cache.sabbia) return cache.sabbia;
  const N = 512;
  const heights = new Float32Array(N * N);
  const albedo = new Uint8Array(N * N * 4);
  const orm = new Uint8Array(N * N * 4);

  for (let y = 0; y < N; y++) {
    const v = y / N;
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const i = y * N + x;
      const o = i * 4;

      // macro variazioni morbide spezzate (niente righe dritte regolari)
      const macro = fbmPeriodico(u, v, 3, 3, 17);
      const warp = fbmPeriodico(u + 0.41, v + 0.19, 4, 2, 31) * 0.85;
      const dune = Math.sin((u * 3 + v * 1 + warp) * Math.PI * 2) * (0.35 + 0.65 * macro);
      const med = fbmPeriodico(u, v, 16, 3, 53);
      const fine = noisePeriodico(u, v, 96, 71);
      const grain = hash2i(x, y, N, 197);
      const grain2 = hash2i(x >> 1, y >> 1, N >> 1, 251);

      heights[i] = dune * 0.08 + med * 0.12 + fine * 0.18 + (grain - 0.5) * 0.24 + (grain2 - 0.5) * 0.14;

      // variazione minerale autentica: qualche grano ambrato, schegge chiare, granelli scuri
      let rShade = 0.96 + 0.04 * (med - 0.5) + 0.06 * (fine - 0.5) + 0.07 * (grain - 0.5);
      let gShade = rShade * 0.992;
      let bShade = rShade * 0.97;
      if (grain > 0.93) {
        rShade *= 1.07;
        gShade *= 1.06;
        bShade *= 1.04;
      } else if (grain < 0.055) {
        rShade *= 0.82;
        gShade *= 0.80;
        bShade *= 0.78;
      }

      albedo[o] = clamp255(rShade * 255);
      albedo[o + 1] = clamp255(gShade * 255);
      albedo[o + 2] = clamp255(bShade * 255);
      albedo[o + 3] = 255;

      const ao = 0.88 + 0.12 * smoothstep(0.2, 0.85, fine * 0.6 + grain * 0.4);
      const rough = 0.91 - 0.06 * smoothstep(0.3, 0.9, grain) + 0.04 * (med - 0.5);
      const glintSeed = hash2i(x, y, N, 509);
      const sparkle = glintSeed > 0.986 ? Math.pow((glintSeed - 0.986) / 0.014, 0.75) : 0;

      orm[o] = clamp255(ao * 255);
      orm[o + 1] = clamp255(rough * 255);
      orm[o + 2] = clamp255(sparkle * 255);
      orm[o + 3] = 255;
    }
  }

  const normData = normaliDaAltezza(heights, N, 2.0);
  cache.sabbia = {
    albedo: creaDataTexture(albedo, N, { colorSpace: THREE.SRGBColorSpace }),
    normale: creaDataTexture(normData, N, { colorSpace: THREE.NoColorSpace }),
    orm: creaDataTexture(orm, N, { colorSpace: THREE.NoColorSpace }),
  };
  return cache.sabbia;
}

/** Texture fibrosa ad anelli per i tronchi di palma (256x256). */
export function textureCorteccia() {
  if (cache.corteccia) return cache.corteccia;
  const N = 256;
  const heights = new Float32Array(N * N);
  const albedo = new Uint8Array(N * N * 4);

  for (let y = 0; y < N; y++) {
    const v = y / N;
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const i = y * N + x;
      const o = i * 4;
      const fibre = fbmPeriodico(u * 4, v, 8, 3, 13);
      const anello = Math.pow(0.5 + 0.5 * Math.sin((v * 14 + fibre * 0.35) * Math.PI * 2), 1.6);
      const solco = smoothstep(0.15, 0.75, anello);
      heights[i] = solco * 0.5 + fibre * 0.25;

      const t = 0.72 + 0.28 * solco - 0.14 * (1 - fibre);
      albedo[o] = clamp255(t * 255);
      albedo[o + 1] = clamp255(t * 0.96 * 255);
      albedo[o + 2] = clamp255(t * 0.9 * 255);
      albedo[o + 3] = 255;
    }
  }

  cache.corteccia = {
    albedo: creaDataTexture(albedo, N, { colorSpace: THREE.SRGBColorSpace }),
    normale: creaDataTexture(normaliDaAltezza(heights, N, 3.2), N, { colorSpace: THREE.NoColorSpace }),
  };
  return cache.corteccia;
}

/** Texture venata per le fronde delle palme (256x256). */
export function textureFoglia() {
  if (cache.foglia) return cache.foglia;
  const N = 256;
  const heights = new Float32Array(N * N);
  const albedo = new Uint8Array(N * N * 4);

  for (let y = 0; y < N; y++) {
    const v = y / N;
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const i = y * N + x;
      const o = i * 4;
      const vein = Math.abs(Math.sin((u * 12 + v * 2) * Math.PI * 2));
      const rib = 1 - smoothstep(0.0, 0.18, Math.abs(u - 0.5));
      const cell = fbmPeriodico(u, v, 8, 3, 37);
      heights[i] = vein * 0.25 + rib * 0.45 + cell * 0.15;

      const shade = 0.85 + 0.15 * vein + 0.1 * rib + 0.08 * (cell - 0.5);
      albedo[o] = clamp255(shade * 255);
      albedo[o + 1] = clamp255(Math.min(1, shade * 1.03) * 255);
      albedo[o + 2] = clamp255(shade * 0.92 * 255);
      albedo[o + 3] = 255;
    }
  }

  cache.foglia = {
    albedo: creaDataTexture(albedo, N, { colorSpace: THREE.SRGBColorSpace }),
    normale: creaDataTexture(normaliDaAltezza(heights, N, 2.2), N, { colorSpace: THREE.NoColorSpace }),
  };
  return cache.foglia;
}

/** Texture rocciosa stratificata per scogli costieri (256x256). */
export function textureRoccia() {
  if (cache.roccia) return cache.roccia;
  const N = 256;
  const heights = new Float32Array(N * N);
  const albedo = new Uint8Array(N * N * 4);

  for (let y = 0; y < N; y++) {
    const v = y / N;
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const i = y * N + x;
      const o = i * 4;
      const strata = fbmPeriodico(u, v * 2, 3, 4, 61);
      const chip = fbmPeriodico(u + strata * 0.08, v + strata * 0.05, 8, 3, 97);
      const grit = noisePeriodico(u, v, 32, 113);
      heights[i] = strata * 0.55 + chip * 0.32 + grit * 0.15;

      const shade = 0.80 + 0.22 * (0.55 * strata + 0.45 * chip) + 0.08 * (grit - 0.5);
      albedo[o] = clamp255(shade * 255);
      albedo[o + 1] = clamp255(shade * 0.99 * 255);
      albedo[o + 2] = clamp255(shade * 0.97 * 255);
      albedo[o + 3] = 255;
    }
  }

  cache.roccia = {
    albedo: creaDataTexture(albedo, N, { colorSpace: THREE.SRGBColorSpace }),
    normale: creaDataTexture(normaliDaAltezza(heights, N, 3.6), N, { colorSpace: THREE.NoColorSpace }),
  };
  return cache.roccia;
}

/** Texture cellulare porosa per il tappo di sughero (128x128). */
export function textureSughero() {
  if (cache.sughero) return cache.sughero;
  const N = 128;
  const heights = new Float32Array(N * N);
  const albedo = new Uint8Array(N * N * 4);

  for (let y = 0; y < N; y++) {
    const v = y / N;
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const i = y * N + x;
      const o = i * 4;
      const pores = worleyPeriodico(u, v, 14, 151);
      const grain = fbmPeriodico(u, v, 16, 3, 179);
      const pit = smoothstep(0.18, 0.45, pores.f1);
      heights[i] = pit * 0.5 + grain * 0.25;

      const base = 0.72 + 0.28 * pit + 0.14 * (grain - 0.5);
      albedo[o] = clamp255(base * 202);
      albedo[o + 1] = clamp255(base * 149);
      albedo[o + 2] = clamp255(base * 95);
      albedo[o + 3] = 255;
    }
  }

  cache.sughero = {
    albedo: creaDataTexture(albedo, N, { colorSpace: THREE.SRGBColorSpace }),
    normale: creaDataTexture(normaliDaAltezza(heights, N, 2.8), N, { colorSpace: THREE.NoColorSpace }),
  };
  return cache.sughero;
}

/** Texture legno sbiancato dal sole e dal sale (128x128). */
export function textureLegno() {
  if (cache.legno) return cache.legno;
  const N = 128;
  const heights = new Float32Array(N * N);
  const albedo = new Uint8Array(N * N * 4);

  for (let y = 0; y < N; y++) {
    const v = y / N;
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const i = y * N + x;
      const o = i * 4;
      const grain = fbmPeriodico(u * 4, v * 0.5, 6, 4, 211);
      const streak = 0.5 + 0.5 * Math.sin((u * 14 + grain * 2.1) * Math.PI * 2);
      heights[i] = grain * 0.6 + streak * 0.28;

      const shade = 0.80 + 0.22 * (0.65 * grain + 0.35 * streak);
      albedo[o] = clamp255(shade * 198);
      albedo[o + 1] = clamp255(shade * 182);
      albedo[o + 2] = clamp255(shade * 158);
      albedo[o + 3] = 255;
    }
  }

  cache.legno = {
    albedo: creaDataTexture(albedo, N, { colorSpace: THREE.SRGBColorSpace }),
    normale: creaDataTexture(normaliDaAltezza(heights, N, 3.0), N, { colorSpace: THREE.NoColorSpace }),
  };
  return cache.legno;
}

/** Sprite morbido radiale per particelle atmosferiche e schizzi (64x64). */
export function textureParticella() {
  if (cache.particella) return cache.particella;
  const N = 64;
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = (x + 0.5) / N * 2 - 1;
      const dy = (y + 0.5) / N * 2 - 1;
      const d = Math.hypot(dx, dy);
      const a = Math.pow(Math.max(0, 1 - d), 2.1);
      const o = (y * N + x) * 4;
      data[o] = 255;
      data[o + 1] = 255;
      data[o + 2] = 255;
      data[o + 3] = clamp255(a * 255);
    }
  }
  cache.particella = creaDataTexture(data, N, { colorSpace: THREE.SRGBColorSpace, repeat: false });
  return cache.particella;
}

/**
 * Crea un generatore di ambiente IBL (PMREM) basato su una cupola procedurale cielo+sole+mare.
 * Ogni preset viene generato in ~5 ms e memorizzato in cache: zero costi durante il ciclo di gioco.
 */
export function creaGeneratoreAmbiente(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const uniforms = {
    uZenit: { value: new THREE.Color() },
    uOrizzonte: { value: new THREE.Color() },
    uMare: { value: new THREE.Color() },
    uSoleDir: { value: new THREE.Vector3(0, 1, 0) },
    uSoleColore: { value: new THREE.Color() },
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(20, 24, 14),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenit;
        uniform vec3 uOrizzonte;
        uniform vec3 uMare;
        uniform vec3 uSoleDir;
        uniform vec3 uSoleColore;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 cielo = mix(uOrizzonte, uZenit, pow(smoothstep(0.0, 0.7, max(d.y, 0.0)), 0.65));
          vec3 acqua = mix(uOrizzonte * 0.75, uMare, smoothstep(0.0, -0.35, d.y));
          vec3 col = d.y >= 0.0 ? cielo : acqua;
          float s = max(dot(d, uSoleDir), 0.0);
          col += uSoleColore * (pow(s, 140.0) * 8.0 + pow(s, 10.0) * 0.6);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  envScene.add(dome);

  const ambienti = new Map();

  return {
    ottieni(chiave, luce) {
      if (chiave && ambienti.has(chiave)) return ambienti.get(chiave);
      uniforms.uZenit.value.set(luce.zenit);
      uniforms.uOrizzonte.value.set(luce.orizzonte);
      uniforms.uMare.value.set(luce.profondo);
      uniforms.uSoleDir.value.copy(luce.soleDir);
      uniforms.uSoleColore.value.set(luce.sole);
      const rt = pmrem.fromScene(envScene, 0.02, 0.1, 60, { size: 128 });
      if (chiave) ambienti.set(chiave, rt);
      return rt;
    },
    distruggi() {
      for (const rt of ambienti.values()) rt.dispose();
      ambienti.clear();
      dome.geometry.dispose();
      dome.material.dispose();
      pmrem.dispose();
    },
  };
}

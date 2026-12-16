// Il cielo AAA: scattering atmosferico Rayleigh/Mie, sole HDR, nuvole con auto-ombreggiatura,
// stelle scintillanti e arcipelago scolpito con prospettiva aerea sull'orizzonte.

import * as THREE from '../../vendor/three.js';

const VERTICE = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAMMENTO = /* glsl */ `
precision highp float;
uniform vec3 uZenit;
uniform vec3 uOrizzonte;
uniform vec3 uSoleDir;
uniform vec3 uSoleColore;
uniform vec3 uNuvolaColore;
uniform float uNuvole;
uniform float uTempo;
uniform float uStelle;
varying vec3 vDir;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rumore(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * rumore(p);
    p = rot * p * 2.04 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

vec3 stelleStrato(vec3 d, float scala, float soglia, float raggio) {
  vec3 p = d * scala;
  vec3 id = floor(p);
  vec3 f = fract(p) - 0.5;
  vec3 rnd = hash33(id);
  if (rnd.x < soglia) return vec3(0.0);
  // sparpagliata casualmente dentro la cella sferica: zero allineamenti o griglie
  vec3 centro = (rnd - 0.5) * 0.72;
  float dist = length(f - centro);
  float puntino = smoothstep(raggio, raggio * 0.12, dist);
  float mag = pow(fract(rnd.y * 47.3), 2.3);
  float scint = 0.72 + 0.28 * sin(uTempo * (1.4 + rnd.z * 2.4) + rnd.y * 62.0);
  vec3 tint = mix(vec3(0.78, 0.87, 1.0), vec3(1.0, 0.91, 0.78), fract(rnd.z * 31.7));
  return tint * puntino * (0.22 + 1.05 * mag) * scint;
}

void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  float s = max(dot(d, uSoleDir), 0.0);

  // cielo Rayleigh + fascia calda di Mie verso il sole all'orizzonte
  vec3 c = mix(uOrizzonte, uZenit, pow(smoothstep(0.0, 0.54, h), 0.52));
  float mieOrizzonte = pow(s, 4.0) * (1.0 - smoothstep(0.0, 0.42, h));
  c += uSoleColore * mieOrizzonte * 0.24;

  // nuvole volumetriche stilizzate: due strati con auto-ombreggiatura verso il sole
  vec2 p = d.xz / (d.y + 0.13) * 0.58 + vec2(uTempo * 0.0055, uTempo * 0.0018);
  float warp = fbm(p * 0.9 + vec2(uTempo * 0.002, 0.0)) * 0.42;
  float n = fbm(p * 1.45 + warp);
  // campionamento spostato verso il sole per la luce/ombra sui cumuli
  vec2 sunShift = normalize(uSoleDir.xz + vec2(0.0001)) * 0.14;
  float nSole = fbm((p + sunShift) * 1.45 + warp);
  float spessore = smoothstep(0.45, 0.72, n);
  float copertura = spessore * smoothstep(0.015, 0.14, d.y) * uNuvole;

  float luceLato = clamp(0.55 + (n - nSole) * 3.2, 0.12, 1.35);
  vec3 ombraNuvola = mix(uZenit * 0.58 + uOrizzonte * 0.28, uNuvolaColore * 0.62, 0.45);
  vec3 nuvola = mix(ombraNuvola, uNuvolaColore * 1.35, smoothstep(0.22, 1.0, luceLato));
  // bordo argenteo quando le nuvole filtrano il sole
  float argento = pow(s, 7.0) * (1.0 - spessore * 0.4) * 0.55;
  nuvola += uSoleColore * argento;
  c = mix(c, nuvola, clamp(copertura * 0.94, 0.0, 1.0));

  // stelle puntiformi realistiche sulla sfera celeste (niente griglie o file lineari)
  if (uStelle > 0.001) {
    float maschera = smoothstep(0.04, 0.26, d.y) * (1.0 - copertura * 0.92);
    vec3 stelle = stelleStrato(d, 38.0, 0.962, 0.068)
                + stelleStrato(d + vec3(0.37, 0.19, 0.71), 72.0, 0.978, 0.062) * 0.45;
    c += stelle * maschera * uStelle;
    float banda = exp(-pow((d.x * 0.6 - d.z * 0.4 + d.y * 0.25) * 3.8, 2.0));
    c += vec3(0.09, 0.13, 0.24) * banda * fbm(d.xz * 4.0) * maschera * uStelle;
  }

  // sole HDR: disco intenso (guida bloom e raggi crepuscolari), corona e alone
  float velo = 1.0 - copertura * 0.82;
  c += uSoleColore * (pow(s, 1800.0) * 14.0 + pow(s, 140.0) * 1.2 + pow(s, 9.0) * 0.26) * velo;

  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// Isolotti sull'orizzonte: angolo (gradi), distanza, larghezza, altezza, seme
const ISOLOTTI = {
  partenza: [[24, 158, 18, 4.4, 1], [38, 178, 9, 2.4, 2], [-48, 188, 11, 2.7, 3]],
  arrivo: [[-27, 155, 16, 3.8, 4], [-11, 182, 8, 1.9, 5]],
  mare: [[-14, 168, 13, 3.2, 6], [52, 188, 10, 2.3, 7]],
};

const VERTICE_ISOLA = /* glsl */ `
varying vec3 vN;
varying vec3 vW;
varying float vAltezza;
void main() {
  vAltezza = position.y;
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAMMENTO_ISOLA = /* glsl */ `
precision mediump float;
uniform vec3 uColore;
uniform vec3 uOrizzonte;
uniform vec3 uSoleDir;
uniform vec3 uSoleColore;
varying vec3 vN;
varying vec3 vW;
varying float vAltezza;
void main() {
  vec3 n = normalize(vN);
  float ndl = max(dot(n, uSoleDir), 0.0);
  vec3 base = uColore * (0.48 + 0.62 * ndl) + uSoleColore * pow(ndl, 2.0) * 0.14;
  // leggera fascia calda all'orizzonte che sfuma la base dell'isola nella foschia marina
  float foschia = mix(0.62, 0.38, smoothstep(0.0, 1.0, vAltezza));
  vec3 col = mix(base, uOrizzonte, foschia);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function creaGeometriaIsolotto(seme) {
  const g = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const a = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < a.count; i++) {
    v.fromBufferAttribute(a, i);
    const ang = Math.atan2(v.z, v.x);
    const cresta = Math.sin(ang * 2 + seme * 1.7) * 0.18 + Math.cos(ang * 5 - seme * 2.3) * 0.1;
    const picco = Math.exp(-Math.pow(v.x * 1.4, 2)) * (0.35 + 0.2 * Math.sin(seme));
    v.x *= 1 + 0.18 * Math.cos(ang * 3 + seme);
    v.z *= 1 + 0.16 * Math.sin(ang * 2 - seme);
    v.y = Math.max(0, v.y * (0.75 + cresta + picco));
    a.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export function creaCielo() {
  const uniforms = {
    uZenit: { value: new THREE.Color() },
    uOrizzonte: { value: new THREE.Color() },
    uSoleDir: { value: new THREE.Vector3(0, 1, 0) },
    uSoleColore: { value: new THREE.Color() },
    uNuvolaColore: { value: new THREE.Color() },
    uNuvole: { value: 0.5 },
    uTempo: { value: 0 },
    uStelle: { value: 0 },
  };
  const cupola = new THREE.Mesh(
    new THREE.SphereGeometry(420, 36, 20),
    new THREE.ShaderMaterial({
      uniforms, vertexShader: VERTICE, fragmentShader: FRAMMENTO, side: THREE.BackSide, depthWrite: false,
    }),
  );
  cupola.renderOrder = -10;
  cupola.frustumCulled = false;

  const gruppo = new THREE.Group();
  const isolotti = new THREE.Group();
  gruppo.add(cupola, isolotti);

  const isoUniforms = {
    uColore: { value: new THREE.Color('#3e6b48') },
    uOrizzonte: { value: new THREE.Color() },
    uSoleDir: { value: new THREE.Vector3(0, 1, 0) },
    uSoleColore: { value: new THREE.Color() },
  };
  const materialeIsolotto = new THREE.ShaderMaterial({
    uniforms: isoUniforms, vertexShader: VERTICE_ISOLA, fragmentShader: FRAMMENTO_ISOLA,
  });
  const geomCache = new Map();

  function mettiIsolotti(luogo) {
    isolotti.clear();
    for (const [angolo, distanza, larghezza, altezza, seme] of ISOLOTTI[luogo] ?? []) {
      const a = THREE.MathUtils.degToRad(angolo);
      let geo = geomCache.get(seme);
      if (!geo) {
        geo = creaGeometriaIsolotto(seme);
        geomCache.set(seme, geo);
      }
      const m = new THREE.Mesh(geo, materialeIsolotto);
      m.scale.set(larghezza / 2, altezza, larghezza / 3);
      m.position.set(Math.sin(a) * distanza, -0.25, -Math.cos(a) * distanza);
      m.rotation.y = a;
      isolotti.add(m);
    }
  }

  let isolottiDi = null;

  return {
    gruppo,
    /** luce: preset di mondo.js; luogo: chiave di ISOLOTTI (senza luogo restano gli isolotti di prima). */
    imposta(luce, luogo) {
      uniforms.uZenit.value.set(luce.zenit);
      uniforms.uOrizzonte.value.set(luce.orizzonte);
      uniforms.uSoleDir.value.copy(luce.soleDir);
      uniforms.uSoleColore.value.set(luce.sole);
      uniforms.uNuvolaColore.value.set(luce.nuvole);
      uniforms.uNuvole.value = luce.copertura;
      uniforms.uStelle.value = luce.stelle ?? 0;

      isoUniforms.uColore.value.set(luce.isolotti);
      isoUniforms.uOrizzonte.value.set(luce.orizzonte);
      isoUniforms.uSoleDir.value.copy(luce.soleDir);
      isoUniforms.uSoleColore.value.set(luce.sole);

      if (luogo !== undefined && luogo !== isolottiDi) {
        mettiIsolotti(luogo);
        isolottiDi = luogo;
      }
    },
    aggiorna(t, camera) {
      uniforms.uTempo.value = t;
      gruppo.position.copy(camera.position);
      isolotti.position.y = -camera.position.y;
    },
  };
}

// Il cielo: cupola a gradiente con sole e nuvole, più qualche isolotto lontano sull'orizzonte.
// Segue la camera, quindi sembra infinitamente lontano.

import * as THREE from '../../vendor/three.js';

const VERTICE = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAMMENTO = /* glsl */ `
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
  for (int i = 0; i < 4; i++) {
    v += a * rumore(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 c = mix(uOrizzonte, uZenit, pow(smoothstep(0.0, 0.6, h), 0.6));

  float s = max(dot(d, uSoleDir), 0.0);

  // nuvole: rumore proiettato su un piano alto, più dense verso l'orizzonte
  vec2 p = d.xz / (d.y + 0.12) * 0.55 + vec2(uTempo * 0.006, uTempo * 0.002);
  float n = fbm(p * 1.4);
  float copertura = smoothstep(0.5, 0.78, n) * smoothstep(0.01, 0.14, d.y) * uNuvole;
  vec3 nuvola = mix(uNuvolaColore * 0.82, uNuvolaColore, smoothstep(0.5, 0.9, n)) + uSoleColore * pow(s, 6.0) * 0.35;
  c = mix(c, nuvola, copertura * 0.9);

  // stelle: punti fissi sulla cupola, solo di notte e dove non ci sono nuvole
  if (uStelle > 0.001) {
    vec2 g = d.xz / (d.y + 0.25) * 220.0;
    float stella = step(0.9965, hash(floor(g))) * smoothstep(0.06, 0.3, d.y) * (1.0 - copertura);
    c += vec3(0.9, 0.93, 1.0) * stella * uStelle;
  }

  // sole: disco, alone stretto e alone largo, velati dalle nuvole
  c += uSoleColore * (pow(s, 1400.0) * 6.0 + pow(s, 90.0) * 0.45 + pow(s, 7.0) * 0.22) * (1.0 - copertura * 0.75);

  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`;

// Isolotti sull'orizzonte per ogni luogo: angolo (gradi, 0 = davanti, positivo verso destra), distanza, larghezza, altezza.
const ISOLOTTI = {
  partenza: [[24, 165, 15, 3.6], [37, 180, 7, 2.0], [-48, 190, 9, 2.2]],
  arrivo: [[-27, 160, 13, 3.1], [-12, 185, 6, 1.6]],
  mare: [[-14, 170, 11, 2.8], [52, 190, 8, 2.0]],
};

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
    new THREE.SphereGeometry(420, 32, 16),
    new THREE.ShaderMaterial({
      uniforms, vertexShader: VERTICE, fragmentShader: FRAMMENTO, side: THREE.BackSide, depthWrite: false,
    }),
  );
  cupola.renderOrder = -10;
  cupola.frustumCulled = false;

  const gruppo = new THREE.Group();
  const isolotti = new THREE.Group();
  gruppo.add(cupola, isolotti);

  const geoIsolotto = new THREE.DodecahedronGeometry(1, 1);
  const materialeIsolotto = new THREE.MeshBasicMaterial({ color: 0x4f7a5a, fog: false });

  function mettiIsolotti(luogo) {
    isolotti.clear();
    for (const [angolo, distanza, larghezza, altezza] of ISOLOTTI[luogo] ?? []) {
      const a = THREE.MathUtils.degToRad(angolo);
      const m = new THREE.Mesh(geoIsolotto, materialeIsolotto);
      m.scale.set(larghezza / 2, altezza, larghezza / 3);
      m.position.set(Math.sin(a) * distanza, -altezza * 0.15, -Math.cos(a) * distanza);
      m.rotation.y = a;
      isolotti.add(m);
    }
  }

  const foschia = new THREE.Color();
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
      // isolotti velati dalla foschia: verde scuro mescolato al colore dell'orizzonte
      materialeIsolotto.color.set(luce.isolotti).lerp(foschia.set(luce.orizzonte), 0.45);
      if (luogo !== undefined && luogo !== isolottiDi) {
        mettiIsolotti(luogo);
        isolottiDi = luogo;
      }
    },
    aggiorna(t, camera) {
      uniforms.uTempo.value = t;
      gruppo.position.copy(camera.position);
      isolotti.position.y = -camera.position.y; // sul livello del mare
    },
  };
}

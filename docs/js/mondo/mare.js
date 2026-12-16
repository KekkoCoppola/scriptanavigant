// Il mare: un piano che segue la camera, mosso nello shader dalle stesse onde di onde.js.
// Vicino alla riva le onde si smorzano, una cresta di schiuma corre verso la sabbia e l'acqua risale il bagnasciuga.

import * as THREE from '../../vendor/three.js';
import { glslOnde, glslNormaleOnde } from './onde.js';
import { glslRiva } from './riva.js';

const LATO = 210; // metri: il bordo resta nascosto nella foschia
const SEGMENTI = 168; // un vertice ogni 1,25 m
const PASSO = LATO / SEGMENTI;

const COMUNE = /* glsl */ `
uniform float uTempo;
uniform float uLato;
uniform float uFase;
uniform float uTerra;
${glslOnde()}
${glslRiva()}

// Distanza dalla riva verso il largo (metri). In mare aperto è sempre grande.
float alLargo(vec2 p) { return uTerra > 0.5 ? -distanzaRiva(p) : 100.0; }

// Fase 0..1 del ciclo dell'onda che arriva a riva, sfasata lungo la costa.
float ciclo(vec2 p, float t) { return fract(t * 0.12 + p.y * 0.011 + 0.12 * sin(p.y * 0.07 + uFase)); }

// x: quota da aggiungere; y: cresta (0..1); z: risalita sul bagnasciuga (0..1)
vec3 riva(vec2 p, float t) {
  float d = alLargo(p);
  float q = ciclo(p, t);
  float corsa = clamp(q / 0.6, 0.0, 1.0);
  float c = mix(10.0, -0.2, corsa * corsa * (3.0 - 2.0 * corsa));
  float cresta = step(q, 0.6) * exp(-pow((d - c) / 1.1, 2.0)) * smoothstep(-0.5, 2.0, d)
               * (1.0 - smoothstep(6.0, 12.0, d));
  float r = q < 0.6 ? 0.0 : (q < 0.7 ? smoothstep(0.6, 0.7, q) : 1.0 - smoothstep(0.7, 1.0, q));
  float vicino = 1.0 - smoothstep(0.0, 5.0, d);
  float quota = cresta * 0.05 + (r * 0.075 - 0.02) * vicino;
  return vec3(quota * uTerra, cresta * uTerra, r * uTerra);
}

float smorzamento(vec2 p) { return mix(1.0, 0.3, 1.0 - smoothstep(1.0, 16.0, alLargo(p))); }
`;

const VERTICE = /* glsl */ `
${COMUNE}
varying vec3 vPos;
void main() {
  vec4 m = modelMatrix * vec4(position, 1.0);
  m.y += altezzaOnda(m.xz, uTempo) * smorzamento(m.xz) + riva(m.xz, uTempo).x;
  vPos = m.xyz;
  gl_Position = projectionMatrix * viewMatrix * m;
}
`;

const FRAMMENTO = /* glsl */ `
${COMUNE}
${glslNormaleOnde()}
uniform vec3 uProfondo;
uniform vec3 uBasso;
uniform vec3 uSchiuma;
uniform vec3 uRiflesso;
uniform vec3 uSoleDir;
uniform vec3 uSoleColore;
uniform vec3 uNebbia;
uniform float uNebbiaVicino;
uniform float uNebbiaLontano;
varying vec3 vPos;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rumore(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

void main() {
  vec2 p = vPos.xz;
  float d = alLargo(p);
  vec3 rv = riva(p, uTempo);

  // normale: onde grandi esatte + increspature fini che scorrono
  vec3 n = normaleOnde(p, uTempo, smorzamento(p));
  vec2 inc = vec2(rumore(p * 1.6 + uTempo * vec2(0.55, 0.2)), rumore(p * 1.9 - uTempo * vec2(0.25, 0.5))) - 0.5;
  n = normalize(n + vec3(inc.x, 0.0, inc.y) * 0.22);

  vec3 v = normalize(cameraPosition - vPos);
  float prof = vPos.y - sabbiaY(p);
  float fres = pow(1.0 - max(dot(n, v), 0.0), 5.0);

  vec3 acqua = mix(uBasso, uProfondo, smoothstep(0.25, 3.5, prof));
  vec3 col = mix(acqua, uRiflesso, clamp(0.06 + fres * 0.85, 0.0, 1.0));

  vec3 r = reflect(-uSoleDir, n);
  float rs = max(dot(r, v), 0.0);
  col += uSoleColore * (pow(rs, 260.0) * 2.6 + pow(rs, 24.0) * 0.12);

  // schiuma: bordo dell'acqua, scia della risalita, cresta che si rompe
  float rn = rumore(p * 2.2 + vec2(uTempo * 0.12, 0.0)) * 0.6 + rumore(p * 6.3 - uTempo * 0.25) * 0.4;
  float bordo = 1.0 - smoothstep(0.0, 0.03 + 0.05 * rn, prof);
  float scia = rv.z * (1.0 - smoothstep(-0.6, 1.8, d)) * smoothstep(0.35, 0.65, rn);
  float cresta = smoothstep(0.25, 0.85, rv.y) * smoothstep(0.25, 0.6, rn + rv.y * 0.35);
  float schiuma = clamp(max(max(bordo, scia * 0.85), cresta * 0.9), 0.0, 1.0) * uTerra;
  col = mix(col, uSchiuma, schiuma);

  float alfa = max(mix(0.5, 1.0, smoothstep(0.0, 0.9, prof)), schiuma);

  float nebbia = smoothstep(uNebbiaVicino, uNebbiaLontano, length(vPos - cameraPosition));
  col = mix(col, uNebbia, nebbia);
  alfa = mix(alfa, 1.0, nebbia);

  gl_FragColor = vec4(col, alfa);
  #include <colorspace_fragment>
}
`;

export function creaMare() {
  const uniforms = {
    uTempo: { value: 0 },
    uLato: { value: -1 },
    uFase: { value: 0 },
    uTerra: { value: 1 },
    uProfondo: { value: new THREE.Color() },
    uBasso: { value: new THREE.Color() },
    uSchiuma: { value: new THREE.Color() },
    uRiflesso: { value: new THREE.Color() },
    uSoleDir: { value: new THREE.Vector3(0, 1, 0) },
    uSoleColore: { value: new THREE.Color() },
    uNebbia: { value: new THREE.Color() },
    uNebbiaVicino: { value: 20 },
    uNebbiaLontano: { value: 70 },
  };
  const geometria = new THREE.PlaneGeometry(LATO, LATO, SEGMENTI, SEGMENTI);
  geometria.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometria, new THREE.ShaderMaterial({
    uniforms, vertexShader: VERTICE, fragmentShader: FRAMMENTO, transparent: true,
  }));
  mesh.renderOrder = 1; // dopo la sabbia, prima del vetro della bottiglia
  mesh.frustumCulled = false;

  return {
    mesh,
    /** riva: { lato, fase } oppure null per il mare aperto. */
    impostaRiva(riva) {
      uniforms.uTerra.value = riva ? 1 : 0;
      uniforms.uLato.value = riva?.lato ?? -1;
      uniforms.uFase.value = riva?.fase ?? 0;
    },
    impostaLuce(luce) {
      uniforms.uProfondo.value.set(luce.profondo);
      uniforms.uBasso.value.set(luce.basso);
      uniforms.uSchiuma.value.set(luce.schiuma);
      uniforms.uRiflesso.value.set(luce.orizzonte);
      uniforms.uSoleDir.value.copy(luce.soleDir);
      uniforms.uSoleColore.value.set(luce.sole);
      uniforms.uNebbia.value.set(luce.orizzonte);
      uniforms.uNebbiaVicino.value = luce.nebbia[0];
      uniforms.uNebbiaLontano.value = luce.nebbia[1];
    },
    aggiorna(t, camera) {
      uniforms.uTempo.value = t;
      // agganciato alla griglia: i vertici restano negli stessi punti del mondo, niente tremolio
      mesh.position.set(Math.round(camera.position.x / PASSO) * PASSO, 0, Math.round(camera.position.z / PASSO) * PASSO);
    },
  };
}

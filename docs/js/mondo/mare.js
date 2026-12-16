// Il mare AAA: griglia adattiva (densa vicino a camera/riva), increspature da normal map,
// rifrazione analitica su fondale sabbioso con caustiche Voronoi, assorbimento Beer-Lambert,
// subsurface scattering sulle creste, riflessi HDR, schiuma cellulare e scia attorno alla bottiglia.

import * as THREE from '../../vendor/three.js';
import { glslOnde, glslNormaleOnde } from './onde.js';
import { glslRiva } from './riva.js';
import { glslEsclusioneBottiglia } from './bottiglia.js';
import { mappaMare } from './texture.js';

const LATO = 240; // metri: il bordo sfuma nella foschia
const SEGMENTI = 148;
const PASSO_CENTRO = 0.65; // passo di aggancio vicino alla camera per evitare tremolii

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
varying float vOnda;
void main() {
  vec4 m = modelMatrix * vec4(position, 1.0);
  float sm = smorzamento(m.xz);
  float onda = altezzaOnda(m.xz, uTempo) * sm;
  m.y += onda + riva(m.xz, uTempo).x;
  vOnda = onda;
  vPos = m.xyz;
  gl_Position = projectionMatrix * viewMatrix * m;
}
`;

const FRAMMENTO = /* glsl */ `
precision highp float;
${COMUNE}
${glslNormaleOnde()}
${glslEsclusioneBottiglia()}
uniform sampler2D uMappaMare;
uniform vec3 uProfondo;
uniform vec3 uBasso;
uniform vec3 uSchiuma;
uniform vec3 uZenit;
uniform vec3 uOrizzonte;
uniform vec3 uSoleDir;
uniform vec3 uSoleColore;
uniform vec3 uSabbiaFondo;
uniform vec3 uNebbia;
uniform float uNebbiaVicino;
uniform float uNebbiaLontano;
varying vec3 vPos;
varying float vOnda;

void main() {
  float mBot = margineBottiglia(vPos);
  if (mBot < 0.0) discard;
  vec2 p = vPos.xz;
  float distCam = length(vPos - cameraPosition);
  float d = alLargo(p);
  vec3 rv = riva(p, uTempo);

  // normale: onde grandi esatte + doppia normal map capillare attenuata a distanza (zero aliasing)
  float sm = smorzamento(p);
  vec3 nOnda = normaleOnde(p, uTempo, sm);
  vec4 m1 = texture2D(uMappaMare, p * 0.22 + vec2(uTempo * 0.045, uTempo * 0.018));
  vec4 m2 = texture2D(uMappaMare, p * 0.41 - vec2(uTempo * 0.026, uTempo * 0.048));
  vec2 cap = ((m1.rg - 0.5) + (m2.rg - 0.5)) * 0.5;
  float dettaglio = 1.0 - smoothstep(14.0, 68.0, distCam);

  vec3 n = normalize(nOnda + vec3(cap.x, 0.0, cap.y) * (0.34 * dettaglio));
  vec3 v = normalize(cameraPosition - vPos);
  float prof = max(0.0, vPos.y - sabbiaY(p));

  // rifrazione finta sul fondale sabbioso + caustiche Voronoi proiettate + assorbimento Beer-Lambert
  vec2 pRef = p - n.xz * clamp(prof * 0.42, 0.0, 0.65);
  float caust1 = texture2D(uMappaMare, pRef * 0.34 + vec2(uTempo * 0.032, -uTempo * 0.021)).a;
  float caust2 = texture2D(uMappaMare, pRef * 0.51 - vec2(uTempo * 0.024, uTempo * 0.037)).a;
  float caust = pow(min(caust1, caust2) * 1.65, 1.35) * (0.4 + 0.6 * max(uSoleDir.y, 0.15));
  vec3 fondale = uSabbiaFondo * (0.85 + 0.15 * sin(pRef.x * 2.5 + pRef.y * 1.7));
  fondale += uSoleColore * caust * 1.25 * exp(-prof * 0.55) * uTerra;

  vec3 assorbimento = exp(-prof * vec3(0.55, 0.18, 0.11));
  vec3 acqua = mix(uProfondo, uBasso, exp(-prof * 0.45));
  vec3 sottoAcqua = mix(acqua, fondale * assorbimento + uBasso * (1.0 - assorbimento) * 0.45, uTerra * exp(-prof * 0.5));

  // subsurface scattering sulle creste delle onde illuminate dal sole (effetto mare tropicale AAA)
  float retroSole = pow(max(dot(v, -uSoleDir), 0.0), 3.2);
  float crestaAlta = smoothstep(0.02, 0.19, vOnda) * (0.5 + 0.5 * sm);
  vec3 sss = vec3(0.05, 0.58, 0.54) * uSoleColore * crestaAlta * (0.25 + 0.95 * retroSole);
  sottoAcqua += sss;

  // riflesso del cielo procedurale + Schlick Fresnel
  vec3 reflDir = reflect(-v, n);
  float reflH = max(reflDir.y, 0.0);
  vec3 cieloRefl = mix(uOrizzonte, uZenit, pow(smoothstep(0.0, 0.65, reflH), 0.6));
  float sRefl = max(dot(reflDir, uSoleDir), 0.0);
  cieloRefl += uSoleColore * pow(sRefl, 8.0) * 0.25;
  float fres = 0.025 + 0.975 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 col = mix(sottoAcqua, cieloRefl, clamp(fres * 0.9, 0.0, 0.92));

  // scia speculare HDR del sole (alimenta bloom e scintillio sull'acqua)
  vec3 h = normalize(uSoleDir + v);
  float ndh = max(dot(n, h), 0.0);
  float glint = pow(ndh, 460.0) * 8.5 + pow(ndh, 48.0) * 0.42;
  col += uSoleColore * glint * (0.55 + 0.45 * dettaglio);

  // schiuma cellulare organica: bordo riva, scia risalita e frangenti di cresta
  float web1 = texture2D(uMappaMare, p * 0.55 + vec2(uTempo * 0.03, 0.0)).b;
  float web2 = texture2D(uMappaMare, p * 1.45 - vec2(0.0, uTempo * 0.06)).b;
  float merletto = web1 * 0.6 + web2 * 0.4;
  float bordo = 1.0 - smoothstep(0.0, 0.04 + 0.11 * merletto, prof);
  float scia = rv.z * (1.0 - smoothstep(-0.7, 2.1, d)) * smoothstep(0.32, 0.72, merletto);
  float cresta = smoothstep(0.22, 0.85, rv.y) * smoothstep(0.26, 0.68, merletto + rv.y * 0.35);
  float increspaturaCresta = smoothstep(0.14, 0.23, vOnda) * smoothstep(0.55, 0.82, merletto) * 0.55;
  float menisco = uEscludiBottiglia * (1.0 - smoothstep(0.0, 0.026, mBot)) * (0.45 + 0.55 * merletto);
  float schiuma = clamp(max(max(max(bordo, scia * 0.88), max(cresta * 0.94, increspaturaCresta)) * uTerra, menisco * 0.72), 0.0, 1.0);
  col = mix(col, uSchiuma * (0.9 + 0.18 * max(uSoleDir.y, 0.2)), schiuma);

  float alfa = max(mix(0.42, 1.0, smoothstep(0.0, 0.75, prof)), schiuma);

  float nebbia = smoothstep(uNebbiaVicino, uNebbiaLontano, distCam);
  col = mix(col, uNebbia, nebbia);
  alfa = mix(alfa, 1.0, nebbia);

  gl_FragColor = vec4(col, alfa);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function creaGeometriaAdattiva() {
  const geo = new THREE.PlaneGeometry(LATO, LATO, SEGMENTI, SEGMENTI);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const mezzo = LATO / 2;
  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i) / mezzo;
    const uz = pos.getZ(i) / mezzo;
    const wx = Math.sign(ux) * (0.35 * Math.abs(ux) + 0.65 * ux * ux) * mezzo;
    const wz = Math.sign(uz) * (0.35 * Math.abs(uz) + 0.65 * uz * uz) * mezzo;
    pos.setX(i, wx);
    pos.setZ(i, wz);
  }
  return geo;
}

export function creaMare() {
  const uniforms = {
    uTempo: { value: 0 },
    uLato: { value: -1 },
    uFase: { value: 0 },
    uTerra: { value: 1 },
    uMappaMare: { value: mappaMare() },
    uProfondo: { value: new THREE.Color() },
    uBasso: { value: new THREE.Color() },
    uSchiuma: { value: new THREE.Color() },
    uZenit: { value: new THREE.Color() },
    uOrizzonte: { value: new THREE.Color() },
    uSoleDir: { value: new THREE.Vector3(0, 1, 0) },
    uSoleColore: { value: new THREE.Color() },
    uSabbiaFondo: { value: new THREE.Color('#c9a877') },
    uNebbia: { value: new THREE.Color() },
    uNebbiaVicino: { value: 20 },
    uNebbiaLontano: { value: 70 },
    uInvBottiglia: { value: new THREE.Matrix4() },
    uEscludiBottiglia: { value: 0 },
  };
  const geometria = creaGeometriaAdattiva();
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
      uniforms.uZenit.value.set(luce.zenit);
      uniforms.uOrizzonte.value.set(luce.orizzonte);
      uniforms.uSoleDir.value.copy(luce.soleDir);
      uniforms.uSoleColore.value.set(luce.sole);
      uniforms.uSabbiaFondo.value.set('#c9a877').multiplyScalar(Math.min(1.0, 0.22 + luce.luceSole * 0.34));
      uniforms.uNebbia.value.set(luce.orizzonte);
      uniforms.uNebbiaVicino.value = luce.nebbia[0];
      uniforms.uNebbiaLontano.value = luce.nebbia[1];
    },
    aggiorna(t, camera) {
      uniforms.uTempo.value = t;
      mesh.position.set(
        Math.round(camera.position.x / PASSO_CENTRO) * PASSO_CENTRO,
        0,
        Math.round(camera.position.z / PASSO_CENTRO) * PASSO_CENTRO,
      );
    },
    impostaBottiglia(corpo, attiva) {
      uniforms.uEscludiBottiglia.value = attiva ? 1 : 0;
      if (attiva) uniforms.uInvBottiglia.value.copy(corpo.matrixWorld).invert();
    },
  };
}

// La bottiglia AAA: vetro marino con rifrazione cromatica ed envMap PMREM, assorbimento Beer-Lambert,
// gocce d'acqua e sabbia normal-mapped, tappo di sughero poroso, pergamena con spago intrecciato
// e riflesso dorato HDR per invitare al tocco.

import * as THREE from '../../vendor/three.js';
import { galleggiamento, frenoDeriva } from './gioco.js';
import { glslOnde } from './onde.js';
import { glslRiva } from './riva.js';
import { textureSabbia, textureSughero } from './texture.js';
import { cartaCanvas } from './foglio.js';

/**
 * Codice GLSL per escludere acqua e sabbia dall'interno della bottiglia (in coordinate locali).
 * Richiede le uniform `uInvBottiglia` (mat4) e `uEscludiBottiglia` (float).
 */
export function glslEsclusioneBottiglia() {
  return /* glsl */ `
uniform mat4 uInvBottiglia;
uniform float uEscludiBottiglia;
float rBottigliaInterno(float y) {
  if (y < 0.006 || y > 0.292) return -1.0;
  if (y < 0.020) return mix(0.034, 0.0452, (y - 0.006) / 0.014);
  if (y < 0.162) return 0.0452;
  if (y < 0.184) return mix(0.0452, 0.0425, (y - 0.162) / 0.022);
  if (y < 0.206) return mix(0.0425, 0.0340, (y - 0.184) / 0.022);
  if (y < 0.228) return mix(0.0340, 0.0210, (y - 0.206) / 0.022);
  if (y < 0.246) return mix(0.0210, 0.0132, (y - 0.228) / 0.018);
  return 0.0124;
}
float margineBottiglia(vec3 posMondo) {
  if (uEscludiBottiglia < 0.5) return 1.0;
  vec3 q = (uInvBottiglia * vec4(posMondo, 1.0)).xyz;
  float r = length(q.xz);
  float rLim = rBottigliaInterno(q.y);
  if (rLim < 0.0) return 1.0;
  float yFondo = r < 0.022
    ? mix(0.016, 0.013, r / 0.022)
    : mix(0.013, 0.006, clamp((r - 0.022) / 0.013, 0.0, 1.0));
  if (q.y < yFondo) return 1.0;
  return r - rLim;
}
`;
}

export const STRATO_BOTTIGLIA = 1;
/** Raggio e lunghezza della pergamena arrotolata: passa dal collo (raggio interno ~1,45 cm). */
export const RAGGIO_PERGAMENA = 0.0108;
export const LUNGHEZZA_PERGAMENA = 0.15;

// Profilo [raggio, altezza] in metri: base con leggero incavo (punt), spalla morbida, labbro smussato.
const PROFILO = [
  [0.0, 0.014], [0.022, 0.011], [0.035, 0.002], [0.044, 0.006], [0.0475, 0.02], [0.0475, 0.162],
  [0.045, 0.184], [0.0365, 0.206], [0.0235, 0.228], [0.0155, 0.246], [0.0145, 0.264],
  [0.0145, 0.289], [0.0176, 0.292], [0.0178, 0.301], [0.0158, 0.305], [0.0138, 0.304],
];

const MANO_POS = new THREE.Vector3(0.0, -0.15, -0.55);
const MANO_QUAT = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.22, 0.5, -0.1));
const PERGAMENA_POS = new THREE.Vector3(0.004, 0.1, 0.002);
export const SFILATA_PERGAMENA = 0.33;
const COLLO_Y = 0.303;
const MEZZO = new THREE.Vector3(0, 0.15, 0);
const DISTESA = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -(Math.PI / 2 - 0.14)));
const SU = new THREE.Vector3(0, 1, 0);

const VERTICE = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying vec3 vW;
varying vec3 vWN;
varying vec3 vLoc;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vWN = normalize(mat3(modelMatrix) * normal);
  vV = -mv.xyz;
  vW = w.xyz;
  vLoc = position;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAMMENTO = /* glsl */ `
precision highp float;
uniform float uLato;
uniform float uFase;
uniform float uTerra;
${glslOnde()}
${glslRiva()}
uniform vec3 uTinta;
uniform vec3 uSabbia;
uniform float uSporco;
uniform float uBagnato;
uniform float uTempo;
uniform float uLuccica;
uniform vec3 uSoleV;
uniform vec3 uSoleDirW;
uniform vec3 uSoleColore;
uniform samplerCube uEnvMap;
uniform float uHasEnv;
uniform float uModalita;
uniform float uEscludi;
uniform vec3 uAcquaProfonda;
uniform vec3 uAcquaBassa;
uniform float uQuotaSabbia;
varying vec3 vN;
varying vec3 vV;
varying vec3 vW;
varying vec3 vWN;
varying vec3 vLoc;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rumore(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

void main() {
  vec3 n = normalize(vN);
  vec3 nw = normalize(vWN);
  if (!gl_FrontFacing) { n = -n; nw = -nw; }
  vec3 v = normalize(vV);
  vec3 vw = normalize(cameraPosition - vW);
  float angolo = atan(vLoc.z, vLoc.x);

  // micro-gocce d'acqua di mare sul vetro (solo quando bagnato o sulla riva)
  float gocce = 0.0;
  if (uBagnato > 0.01) {
    vec2 gp = vec2(angolo * 9.0, vLoc.y * 55.0);
    vec2 gc = fract(gp) - 0.5;
    float gid = hash(floor(gp));
    float dG = length(gc);
    float drop = smoothstep(0.28, 0.05, dG) * step(0.76, gid) * uBagnato;
    n = normalize(n + vec3(gc.x, gc.y, 0.0) * drop * 1.15);
    nw = normalize(nw + vec3(gc.x, gc.y, 0.0) * drop * 1.15);
    gocce = drop;
  }

  float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
  float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, 3.6);
  float bordo = pow(1.0 - ndv, 2.2);

  // spessore del vetro: fondo e labbro più spessi (assorbimento Beer-Lambert vetro marino)
  float spessore = 1.0 + 1.4 * (1.0 - smoothstep(0.01, 0.05, vLoc.y)) + 0.9 * smoothstep(0.27, 0.305, vLoc.y);
  vec3 assorbimento = exp(-(1.0 - uTinta) * spessore * (0.65 + 0.9 * bordo));

  vec3 col = uTinta * (0.28 + 0.68 * bordo) * assorbimento;
  float alfa = 0.16 + 0.56 * bordo + 0.06 * spessore;

  // riflesso + rifrazione cromatica reale sull'ambiente PMREM
  if (uHasEnv > 0.5) {
    vec3 reflDir = reflect(-vw, nw);
    vec3 refrR = refract(-vw, nw, 1.0 / 1.48);
    vec3 refrG = refract(-vw, nw, 1.0 / 1.505);
    vec3 refrB = refract(-vw, nw, 1.0 / 1.53);
    vec3 envRefl = textureCube(uEnvMap, reflDir).rgb;
    vec3 envRefr = vec3(
      textureCube(uEnvMap, refrR).r,
      textureCube(uEnvMap, refrG).g,
      textureCube(uEnvMap, refrB).b
    ) * assorbimento;
    col = mix(col * 0.55 + envRefr * 0.52, envRefl, clamp(fresnel * 0.88, 0.0, 0.95));
    alfa = max(alfa, fresnel * 0.82);
  }

  // riflesso studio verticale morbido tipico del vetro curvo
  float striscia = smoothstep(0.24, 0.36, n.x) * (1.0 - smoothstep(0.42, 0.58, n.x));
  col += vec3(0.95, 0.98, 1.0) * striscia * 0.62;
  alfa += striscia * 0.24;

  // speculare HDR del sole (doppia ampiezza per dare corpo e bagliore)
  vec3 h = normalize(uSoleV + v);
  float ndh = max(dot(n, h), 0.0);
  float sp = pow(ndh, 220.0) * 4.5 + pow(ndh, 32.0) * 0.32 + gocce * pow(ndh, 60.0) * 1.8;
  col += uSoleColore * sp;
  alfa = max(alfa, clamp(sp * 0.4, 0.0, 1.0));

  // leggero riflesso d'invito che scorre sul profilo quando luccica è attivo
  if (uLuccica > 0.001) {
    float onda = smoothstep(0.06, 0.0, abs(vLoc.y - mod(uTempo * 0.22, 0.45) + 0.05));
    col += uSoleColore * onda * bordo * uLuccica * 2.4;
  }

  // sabbia attaccata: granulare con grana in rilievo
  float chiazze = smoothstep(0.52, 0.74, rumore(vec2(angolo * 2.7, vLoc.y * 28.0))) * (1.0 - smoothstep(0.11, 0.24, vLoc.y));
  float sporco = uSporco * max(1.0 - smoothstep(0.02, 0.135, vLoc.y), chiazze);
  if (sporco > 0.01) {
    float grana = rumore(vLoc.xy * 210.0 + angolo * 3.0);
    float luceSabbia = 0.6 + 0.45 * max(dot(n, uSoleV), 0.0);
    vec3 sabbiaCol = uSabbia * (0.78 + 0.38 * grana) * luceSabbia;
    col = mix(col, sabbiaCol, sporco);
    alfa = mix(alfa, 0.98, sporco);
  }

  // Parete interna posteriore sotto il livello d'acqua o sabbia: mostra il fondo esterno attraverso il vetro
  // anziché bucare al cielo quando mare e sabbia escludono la cavità interna.
  if (!gl_FrontFacing && uEscludi > 0.001 && uModalita > 0.5) {
    if (uModalita < 1.5) {
      float sm = uTerra > 0.5 ? mix(1.0, 0.3, 1.0 - smoothstep(1.0, 16.0, -distanzaRiva(vW.xz))) : 1.0;
      float hOnda = altezzaOnda(vW.xz, uTempo) * sm;
      float sommerso = clamp(1.0 - smoothstep(hOnda - 0.005, hOnda + 0.004, vW.y), 0.0, 1.0) * uEscludi;
      if (sommerso > 0.001) {
        vec3 acquaRet = mix(uAcquaBassa, uAcquaProfonda, clamp((hOnda - vW.y) * 14.0 + 0.28, 0.0, 0.92));
        acquaRet *= 0.55 + 0.45 * max(uSoleDirW.y, 0.15);
        col = mix(col, mix(acquaRet * assorbimento, col, clamp(alfa * 0.6, 0.0, 0.9)), sommerso);
        alfa = mix(alfa, 1.0, sommerso);
      }
    } else {
      float sommerso = clamp(1.0 - smoothstep(uQuotaSabbia - 0.006, uQuotaSabbia + 0.012, vW.y), 0.0, 1.0) * uEscludi;
      if (sommerso > 0.001) {
        vec3 sabbiaRet = uSabbia * (0.58 + 0.36 * max(uSoleDirW.y, 0.0));
        col = mix(col, mix(sabbiaRet * assorbimento * 0.94, col, clamp(alfa * 0.52, 0.0, 0.84)), sommerso);
        alfa = mix(alfa, 1.0, sommerso);
      }
    }
  }

  gl_FragColor = vec4(col, clamp(alfa, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function texturaLuccichio() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.22, 'rgba(255,244,205,0.65)');
  r.addColorStop(1, 'rgba(255,240,180,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.beginPath();
  for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    g.moveTo(32, 32);
    g.lineTo(32 + dx * 31 + dy * 2.2, 32 + dy * 31 + dx * 2.2);
    g.lineTo(32 + dx * 31 - dy * 2.2, 32 + dy * 31 - dx * 2.2);
  }
  g.fill();
  return new THREE.CanvasTexture(c);
}

function strato(oggetto, n) {
  oggetto.traverse((o) => o.layers.set(n));
}

function applicaEsclusione(mat, sharedUniforms) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sharedUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorldEscl;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvWorldEscl = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorldEscl;\n${glslEsclusioneBottiglia()}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nif (margineBottiglia(vWorldEscl) < 0.0) discard;`);
  };
}

export function creaBottiglia() {
  const gruppo = new THREE.Group();
  const corpo = new THREE.Group();
  gruppo.add(corpo);

  const uniforms = {
    uTinta: { value: new THREE.Color('#7cd1b8') },
    uSabbia: { value: new THREE.Color('#d8bd8a') },
    uSporco: { value: 0 },
    uBagnato: { value: 0.3 },
    uTempo: { value: 0 },
    uLuccica: { value: 0 },
    uSoleV: { value: new THREE.Vector3(0, 1, 0) },
    uSoleDirW: { value: new THREE.Vector3(0, 1, 0) },
    uSoleColore: { value: new THREE.Color('#fff4dc') },
    uEnvMap: { value: null },
    uHasEnv: { value: 0 },
    uLato: { value: -1 },
    uFase: { value: 0 },
    uTerra: { value: 0 },
    uModalita: { value: 0 },
    uEscludi: { value: 0 },
    uAcquaProfonda: { value: new THREE.Color('#074978') },
    uAcquaBassa: { value: new THREE.Color('#24c4c4') },
    uQuotaSabbia: { value: 0 },
  };
  const sharedEsclusione = {
    uInvBottiglia: { value: new THREE.Matrix4() },
    uEscludiBottiglia: { value: 0 },
  };
  const geoVetro = new THREE.LatheGeometry(PROFILO.map(([r, y]) => new THREE.Vector2(r, y)), 48);
  for (const [lato, ordine] of [[THREE.BackSide, 2], [THREE.FrontSide, 4]]) {
    const m = new THREE.Mesh(geoVetro, new THREE.ShaderMaterial({
      uniforms, vertexShader: VERTICE, fragmentShader: FRAMMENTO, transparent: true, depthWrite: false, side: lato,
    }));
    m.renderOrder = ordine;
    if (lato === THREE.FrontSide) m.castShadow = true;
    corpo.add(m);
  }

  // pergamena arrotolata con carta reale e spago intrecciato
  const pergamena = new THREE.Group();
  const texCarta = new THREE.CanvasTexture(cartaCanvas());
  texCarta.colorSpace = THREE.SRGBColorSpace;
  const matCarta = new THREE.MeshStandardMaterial({
    map: texCarta, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.25,
  });
  const rotolo = new THREE.Mesh(
    new THREE.CylinderGeometry(RAGGIO_PERGAMENA, RAGGIO_PERGAMENA, LUNGHEZZA_PERGAMENA, 24),
    matCarta,
  );
  rotolo.castShadow = true;
  // spirale del bordo carta arrotolata
  const bordoCarta = new THREE.Mesh(
    new THREE.TorusGeometry(RAGGIO_PERGAMENA * 0.82, 0.0014, 6, 24),
    new THREE.MeshStandardMaterial({ color: '#caa052', roughness: 0.9, envMapIntensity: 0.25 }),
  );
  bordoCarta.rotation.x = Math.PI / 2;
  bordoCarta.position.y = LUNGHEZZA_PERGAMENA / 2 - 0.001;
  const bordoInterno = new THREE.Mesh(
    new THREE.TorusGeometry(RAGGIO_PERGAMENA * 0.48, 0.0011, 5, 20),
    new THREE.MeshStandardMaterial({ color: '#b4873e', roughness: 0.9, envMapIntensity: 0.25 }),
  );
  bordoInterno.rotation.x = Math.PI / 2;
  bordoInterno.position.y = LUNGHEZZA_PERGAMENA / 2 - 0.001;
  const matSpago = new THREE.MeshStandardMaterial({ color: '#9c2c24', roughness: 0.78 });
  const spago = new THREE.Mesh(
    new THREE.TorusGeometry(RAGGIO_PERGAMENA + 0.0004, 0.0013, 8, 28),
    matSpago,
  );
  spago.rotation.x = Math.PI / 2;
  const nodo = new THREE.Mesh(new THREE.SphereGeometry(0.0019, 8, 6), matSpago);
  nodo.position.set(RAGGIO_PERGAMENA + 0.0006, 0, 0);
  pergamena.add(rotolo, bordoCarta, bordoInterno, spago, nodo);
  pergamena.traverse((o) => { o.renderOrder = 3; });
  corpo.add(pergamena);

  // tappo di sughero scolpito con texture porosa PBR
  const texSughero = textureSughero();
  const profiloTappo = [
    [0, -0.02], [0.0138, -0.02], [0.0145, -0.016], [0.0166, 0.012],
    [0.0182, 0.014], [0.0182, 0.021], [0.0155, 0.024], [0, 0.0245],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const tappo = new THREE.Mesh(
    new THREE.LatheGeometry(profiloTappo, 22),
    new THREE.MeshStandardMaterial({
      map: texSughero.albedo, normalMap: texSughero.normale, normalScale: new THREE.Vector2(1.0, 1.0),
      roughness: 0.9, metalness: 0.0,
    }),
  );
  tappo.castShadow = true;
  tappo.receiveShadow = true;

  // piccolo collare di sabbia attorno al vetro + ombra morbida di contatto (senza penetrare dentro)
  const texSabbia = textureSabbia();
  const geoCumulo = new THREE.SphereGeometry(0.072, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.44);
  geoCumulo.scale(1.08, 0.18, 1.08);
  const matCumulo = new THREE.MeshStandardMaterial({
    map: texSabbia.albedo, normalMap: texSabbia.normale, normalScale: new THREE.Vector2(0.3, 0.3),
    color: '#edd7a6', roughness: 0.94,
  });
  applicaEsclusione(matCumulo, sharedEsclusione);
  const cumulo = new THREE.Mesh(geoCumulo, matCumulo);
  cumulo.position.y = -0.012;
  cumulo.receiveShadow = true;

  const matOmbra = new THREE.MeshBasicMaterial({
    color: 0x3b2c1a, transparent: true, opacity: 0.09, depthWrite: false,
  });
  applicaEsclusione(matOmbra, sharedEsclusione);
  const ombra = new THREE.Mesh(
    new THREE.PlaneGeometry(0.14, 0.12).rotateX(-Math.PI / 2),
    matOmbra,
  );
  {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d');
    const r = g.createRadialGradient(16, 16, 0, 16, 16, 15);
    r.addColorStop(0, 'rgba(0,0,0,0.65)');
    r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 32, 32);
    ombra.material.map = new THREE.CanvasTexture(c);
  }
  ombra.position.set(0, 0.001, 0);
  ombra.renderOrder = 0.5;
  gruppo.add(cumulo, ombra);

  // luccichio HDR: alimenta il bloom con un bagliore caldo naturale
  const luccichio = new THREE.Mesh(
    new THREE.PlaneGeometry(0.17, 0.17),
    new THREE.MeshBasicMaterial({
      map: texturaLuccichio(), color: new THREE.Color(2.4, 2.1, 1.5),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0,
    }),
  );
  luccichio.position.set(0.035, 0.19, 0.035);
  luccichio.renderOrder = 5;
  luccichio.visible = false;
  corpo.add(luccichio);

  strato(corpo, STRATO_BOTTIGLIA);

  const qCorpo = new THREE.Quaternion();
  const sole = new THREE.Vector3();
  let luccica = false;

  const mano = { peso: 0, giu: 0 };
  let inPresa = false;
  const posaSabbia = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const qA = new THREE.Quaternion();
  const qB = new THREE.Quaternion();
  const qG = new THREE.Quaternion();

  const mare = { attivo: false, riva: null, deriva: new THREE.Vector2(), tPrima: null, subito: false };
  const normale = new THREE.Vector3();
  const qOnda = new THREE.Quaternion();
  const qVoluta = new THREE.Quaternion();
  const qGiro = new THREE.Quaternion();
  const sTmp = new THREE.Vector3();

  function aggiornaGalleggiamento(t) {
    const dt = mare.tPrima === null ? 0 : Math.min(0.1, t - mare.tPrima);
    mare.tPrima = t;
    const freno = frenoDeriva(gruppo.position.x, gruppo.position.z, mare.riva, mare.deriva.x);
    gruppo.position.x += mare.deriva.x * freno * dt;
    gruppo.position.z += mare.deriva.y * freno * dt;
    const g = galleggiamento(gruppo.position.x, gruppo.position.z, t, mare.riva);
    const k = mare.subito ? 1 : 1 - Math.exp(-dt * 4);
    mare.subito = false;
    gruppo.position.y += (g.y + 0.014 - gruppo.position.y) * k;
    normale.set(-g.pendenzaX, 1, -g.pendenzaZ).normalize();
    qOnda.setFromUnitVectors(SU, normale);
    qGiro.setFromAxisAngle(SU, 0.18 * Math.sin(t * 0.37) + 0.1 * Math.sin(t * 0.9 + 1));
    qVoluta.copy(qOnda).multiply(qGiro).multiply(DISTESA);
    corpo.quaternion.slerp(qVoluta, k);
    corpo.position.copy(MEZZO).applyQuaternion(corpo.quaternion).negate();
  }

  function posizionaPergamena(frazione) {
    const f = Math.max(0, Math.min(1, frazione));
    // Allinea subito la pergamena al centro del collo (entro il primo 18% di corsa) così non tocca le pareti.
    const t = Math.min(1, f / 0.18);
    const e = t * t * (3 - 2 * t);
    pergamena.position.set(
      PERGAMENA_POS.x * (1 - e),
      PERGAMENA_POS.y + SFILATA_PERGAMENA * f,
      PERGAMENA_POS.z * (1 - e),
    );
    pergamena.rotation.set(0, 0, 0.05 * (1 - e));
  }

  function rimettiPergamena() {
    corpo.add(pergamena);
    posizionaPergamena(0);
    pergamena.scale.set(1, 1, 1);
    pergamena.visible = true;
    strato(pergamena, STRATO_BOTTIGLIA);
  }
  rimettiPergamena();

  function aggiornaPresa(camera) {
    if (!inPresa && mano.peso <= 0) return;
    inPresa = mano.peso > 0;
    const e = mano.peso * mano.peso * (3 - 2 * mano.peso);
    gruppo.updateMatrixWorld();
    gruppo.getWorldQuaternion(qG);
    pA.copy(posaSabbia.pos).applyMatrix4(gruppo.matrixWorld);
    qA.copy(qG).multiply(posaSabbia.quat);
    pB.copy(MANO_POS);
    pB.y -= mano.giu * 0.5;
    pB.applyMatrix4(camera.matrixWorld);
    qB.copy(camera.quaternion).multiply(MANO_QUAT);
    pA.lerp(pB, e);
    pA.y += Math.sin(Math.PI * e) * 0.12;
    qA.slerp(qB, e);
    corpo.position.copy(gruppo.worldToLocal(pA));
    corpo.quaternion.copy(qG.invert().multiply(qA));
  }

  function inSabbia(attivo, profondita = 0.09, rz = 0.3) {
    cumulo.visible = attivo;
    ombra.visible = attivo;
    corpo.position.set(0, attivo ? -profondita : 0, 0);
    corpo.rotation.set(attivo ? -0.1 : 0, 0, attivo ? rz : 0);
    if (attivo) {
      const ingresso = new THREE.Vector3(0, profondita, 0).applyEuler(corpo.rotation).add(corpo.position);
      cumulo.position.set(ingresso.x, -0.011, ingresso.z);
      ombra.position.set(ingresso.x, 0.001, ingresso.z);
    }
  }
  function ricordaPosa() {
    posaSabbia.pos.copy(corpo.position);
    posaSabbia.quat.copy(corpo.quaternion);
  }

  function tappa(attivo) {
    if (attivo) {
      corpo.add(tappo);
      tappo.position.set(0, 0.303, 0);
      tappo.rotation.set(0, 0, 0);
      tappo.renderOrder = 3;
      strato(tappo, STRATO_BOTTIGLIA);
    } else {
      gruppo.add(tappo);
      tappo.position.set(0.13, 0.016, 0.06);
      tappo.rotation.set(0.2, 0.7, Math.PI / 2);
      tappo.renderOrder = 0;
      strato(tappo, 0);
    }
  }

  return {
    gruppo,
    corpo,
    tappo,
    pergamena,
    cumulo,
    assetto(nome) {
      mare.attivo = false;
      if (nome === 'aperta') {
        inSabbia(true, 0.09, 0.3);
        tappa(false);
        uniforms.uSporco.value = 0.25;
        uniforms.uBagnato.value = 0.35;
      } else if (nome === 'insabbiata') {
        inSabbia(true, 0.115, 0.38);
        tappa(true);
        uniforms.uSporco.value = 1;
        uniforms.uBagnato.value = 0.75;
      } else {
        inSabbia(false);
        tappa(true);
        uniforms.uSporco.value = 0;
        uniforms.uBagnato.value = 0.9;
      }
      ricordaPosa();
      mano.peso = 0;
      mano.giu = 0;
      inPresa = true;
    },
    mano,
    posizionaPergamena,
    rimettiPergamena,
    posizioneTappo(p) {
      corpo.add(tappo);
      tappo.renderOrder = 3;
      strato(tappo, STRATO_BOTTIGLIA);
      tappo.rotation.set(0, 0, 0);
      tappo.position.set(0, COLLO_Y + 0.045 * (1 - Math.min(1, p)), 0);
    },
    stappa() {
      tappa(false);
    },
    staccaDallaMano() {
      corpo.updateWorldMatrix(true, false);
      corpo.matrixWorld.decompose(pA, qA, sTmp);
      mano.peso = 0;
      mano.giu = 0;
      inPresa = false;
      cumulo.visible = false;
      ombra.visible = false;
      gruppo.position.copy(pA);
      gruppo.quaternion.copy(qA);
      corpo.position.set(0, 0, 0);
      corpo.quaternion.identity();
      posaSabbia.pos.set(0, 0, 0);
      posaSabbia.quat.identity();
    },
    galleggia(attivo, { riva = null, deriva = null, subito = false } = {}) {
      if (attivo && !mare.attivo) {
        mare.subito = subito;
        corpo.getWorldQuaternion(qA);
        gruppo.quaternion.identity();
        corpo.quaternion.copy(qA);
        mano.peso = 0;
        inPresa = false;
        mare.tPrima = null;
        cumulo.visible = false;
        ombra.visible = false;
        gruppo.visible = true;
      }
      mare.attivo = attivo;
      mare.riva = riva;
      if (deriva) mare.deriva.set(deriva[0], deriva[1]);
      if (attivo) uniforms.uBagnato.value = 1.0;
    },
    get galleggiante() {
      return mare.attivo;
    },
    luccichio(attivo) {
      luccica = attivo;
      luccichio.visible = attivo;
      uniforms.uLuccica.value = attivo ? 1 : 0;
    },
    centro(v = new THREE.Vector3()) {
      return corpo.localToWorld(v.set(0, 0.13, 0));
    },
    impostaAmbiente(envMap) {
      uniforms.uEnvMap.value = envMap ?? null;
      uniforms.uHasEnv.value = envMap ? 1 : 0;
    },
    impostaRiva(riva) {
      uniforms.uTerra.value = riva ? 1 : 0;
      uniforms.uLato.value = riva?.lato ?? -1;
      uniforms.uFase.value = riva?.fase ?? 0;
    },
    impostaQuotaSabbia(y) {
      uniforms.uQuotaSabbia.value = y;
    },
    impostaLuce(luce) {
      uniforms.uSoleColore.value.set(luce.sole);
      uniforms.uSoleDirW.value.copy(luce.soleDir);
      uniforms.uAcquaProfonda.value.set(luce.profondo);
      uniforms.uAcquaBassa.value.set(luce.basso);
      uniforms.uSabbia.value.set(luce.terra).lerp(new THREE.Color('#dfc088'), 0.45);
    },
    aggiorna(t, camera, soleDir) {
      uniforms.uTempo.value = t;
      if (mare.attivo) aggiornaGalleggiamento(t);
      else aggiornaPresa(camera);
      corpo.updateMatrixWorld();
      sharedEsclusione.uInvBottiglia.value.copy(corpo.matrixWorld).invert();
      const suTerra = !mare.attivo && uniforms.uTerra.value > 0.5 && gruppo.visible && mano.peso < 0.35;
      const inAcqua = mare.attivo && gruppo.visible;
      uniforms.uModalita.value = inAcqua ? 1 : suTerra ? 2 : 0;
      uniforms.uEscludi.value = inAcqua ? 1 : suTerra ? Math.max(0, 1 - Math.max(0, mano.peso - 0.05) / 0.3) : 0;
      sharedEsclusione.uEscludiBottiglia.value = uniforms.uEscludi.value;
      uniforms.uSoleV.value.copy(sole.copy(soleDir).transformDirection(camera.matrixWorldInverse));
      if (luccica) {
        const fase = (t % 2.4) / 2.4;
        const forza = fase < 0.24 ? Math.sin((fase / 0.24) * Math.PI) : 0;
        luccichio.material.opacity = forza;
        luccichio.scale.setScalar(0.45 + forza * 0.95);
        corpo.getWorldQuaternion(qCorpo).invert();
        luccichio.quaternion.copy(qCorpo).multiply(camera.quaternion);
        luccichio.rotateZ(t * 0.8);
      }
    },
  };
}

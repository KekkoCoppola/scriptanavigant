// La bottiglia: vetro (shader stilizzato), tappo di sughero, pergamena arrotolata con lo spago.
// Struttura: gruppo (appoggiato al suolo) → corpo (inclinato e affondato quando è nella sabbia).
// Il corpo sta sullo strato 1, così resta nitido quando il resto del mondo è sfocato.

import * as THREE from '../../vendor/three.js';
import { galleggiamento, frenoDeriva } from './gioco.js';

export const STRATO_BOTTIGLIA = 1;
/** Raggio e lunghezza della pergamena arrotolata: passa dal collo (raggio interno ~1,45 cm). */
export const RAGGIO_PERGAMENA = 0.0125;
export const LUNGHEZZA_PERGAMENA = 0.15;

// Profilo [raggio, altezza] in metri: una bottiglia da circa 30 cm.
const PROFILO = [
  [0.0, 0.004], [0.036, 0.0], [0.045, 0.006], [0.047, 0.02], [0.047, 0.165], [0.045, 0.185],
  [0.037, 0.207], [0.024, 0.228], [0.0155, 0.245], [0.0145, 0.262], [0.0145, 0.29],
  [0.0172, 0.292], [0.0172, 0.302], [0.0138, 0.305],
];

// In mano: dove sta la bottiglia davanti alla camera (coordinate camera, metri) e come è girata.
const MANO_POS = new THREE.Vector3(0.0, -0.15, -0.55);
const MANO_QUAT = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.22, 0.5, -0.1));
const PERGAMENA_POS = new THREE.Vector3(0.004, 0.1, 0.002);
/** Di quanto sale la pergamena per uscire tutta dal collo. */
export const SFILATA_PERGAMENA = 0.33;
const COLLO_Y = 0.303; // dove sta il tappo quando è dentro
const MEZZO = new THREE.Vector3(0, 0.15, 0); // centro della bottiglia nel suo riferimento
// distesa sul fianco, collo verso +x e un po' in su: così galleggia
const DISTESA = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -(Math.PI / 2 - 0.14)));
const SU = new THREE.Vector3(0, 1, 0);

const VERTICE = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying vec3 vLoc;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = -mv.xyz;
  vLoc = position;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAMMENTO = /* glsl */ `
uniform vec3 uTinta;
uniform vec3 uSabbia;
uniform float uSporco;
uniform vec3 uSoleV;
uniform vec3 uSoleColore;
varying vec3 vN;
varying vec3 vV;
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
  if (!gl_FrontFacing) n = -n;
  vec3 v = normalize(vV);
  float ndv = abs(dot(n, v));
  float bordo = pow(1.0 - ndv, 2.5);

  vec3 col = uTinta * (0.45 + 0.75 * bordo);
  float alfa = 0.14 + 0.6 * bordo;

  // riflesso verticale, tipico del vetro
  float striscia = smoothstep(0.28, 0.36, n.x) * (1.0 - smoothstep(0.44, 0.54, n.x));
  col += vec3(0.9) * striscia;
  alfa += striscia * 0.55;

  // sole
  vec3 h = normalize(uSoleV + v);
  float sp = pow(max(dot(n, h), 0.0), 140.0);
  col += uSoleColore * sp * 2.0;
  alfa += sp;

  // sabbia attaccata: in basso e a chiazze
  float angolo = atan(vLoc.z, vLoc.x);
  float chiazze = smoothstep(0.55, 0.75, rumore(vec2(angolo * 2.5, vLoc.y * 30.0))) * (1.0 - smoothstep(0.1, 0.24, vLoc.y));
  float sporco = uSporco * max(1.0 - smoothstep(0.02, 0.13, vLoc.y), chiazze);
  col = mix(col, uSabbia * (0.85 + 0.3 * rumore(vLoc.xy * 180.0)), sporco);
  alfa = mix(alfa, 0.97, sporco);

  gl_FragColor = vec4(col, clamp(alfa, 0.0, 1.0));
  #include <colorspace_fragment>
}
`;

function texturaLuccichio() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.25, 'rgba(255,250,220,0.5)');
  r.addColorStop(1, 'rgba(255,250,220,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath();
  for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    g.moveTo(32, 32);
    g.lineTo(32 + dx * 31 + dy * 2.5, 32 + dy * 31 + dx * 2.5);
    g.lineTo(32 + dx * 31 - dy * 2.5, 32 + dy * 31 - dx * 2.5);
  }
  g.fill();
  return new THREE.CanvasTexture(c);
}

function strato(oggetto, n) {
  oggetto.traverse((o) => o.layers.set(n));
}

export function creaBottiglia() {
  const gruppo = new THREE.Group();
  const corpo = new THREE.Group();
  gruppo.add(corpo);

  // vetro: prima le facce interne, poi quelle esterne
  const uniforms = {
    uTinta: { value: new THREE.Color('#8fd3bd') },
    uSabbia: { value: new THREE.Color('#d8bd8a') },
    uSporco: { value: 0 },
    uSoleV: { value: new THREE.Vector3(0, 1, 0) },
    uSoleColore: { value: new THREE.Color('#fff4dc') },
  };
  const geoVetro = new THREE.LatheGeometry(PROFILO.map(([r, y]) => new THREE.Vector2(r, y)), 32);
  for (const [lato, ordine] of [[THREE.BackSide, 2], [THREE.FrontSide, 3]]) {
    const m = new THREE.Mesh(geoVetro, new THREE.ShaderMaterial({
      uniforms, vertexShader: VERTICE, fragmentShader: FRAMMENTO, transparent: true, depthWrite: false, side: lato,
    }));
    m.renderOrder = ordine;
    corpo.add(m);
  }

  // pergamena arrotolata con lo spago
  const pergamena = new THREE.Group();
  const rotolo = new THREE.Mesh(
    new THREE.CylinderGeometry(RAGGIO_PERGAMENA, RAGGIO_PERGAMENA, LUNGHEZZA_PERGAMENA, 16),
    new THREE.MeshLambertMaterial({ color: '#efdfb8' }),
  );
  const bordoCarta = new THREE.Mesh(
    new THREE.TorusGeometry(RAGGIO_PERGAMENA, 0.0012, 4, 20),
    new THREE.MeshLambertMaterial({ color: '#d9c393' }),
  );
  bordoCarta.rotation.x = Math.PI / 2;
  bordoCarta.position.y = LUNGHEZZA_PERGAMENA / 2 - 0.001;
  const spago = new THREE.Mesh(
    new THREE.TorusGeometry(RAGGIO_PERGAMENA + 0.0005, 0.002, 5, 20),
    new THREE.MeshLambertMaterial({ color: '#a8352c' }),
  );
  spago.rotation.x = Math.PI / 2;
  pergamena.add(rotolo, bordoCarta, spago);
  corpo.add(pergamena);

  // tappo di sughero
  const tappo = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0172, 0.0142, 0.04, 12),
    new THREE.MeshLambertMaterial({ color: '#b98a57', flatShading: true }),
  );

  // il mucchietto di sabbia attorno al punto in cui è infilata, e la sua ombra
  const geoCumulo = new THREE.SphereGeometry(0.1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  geoCumulo.scale(1, 0.32, 1);
  const cumulo = new THREE.Mesh(geoCumulo, new THREE.MeshLambertMaterial({ color: '#e7cd99', flatShading: true }));
  cumulo.position.y = -0.006;
  const ombra = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x5a4630, transparent: true, opacity: 0.35, depthWrite: false }),
  );
  {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d');
    const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, 'rgba(0,0,0,0.7)');
    r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 32, 32);
    ombra.material.map = new THREE.CanvasTexture(c);
  }
  ombra.position.set(0.1, 0.012, -0.03);
  ombra.renderOrder = 0.5;
  gruppo.add(cumulo, ombra);

  // luccichio: una stellina che lampeggia sul vetro per invitare al tocco
  const luccichio = new THREE.Mesh(
    new THREE.PlaneGeometry(0.16, 0.16),
    new THREE.MeshBasicMaterial({
      map: texturaLuccichio(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0,
    }),
  );
  luccichio.position.set(0.035, 0.19, 0.035);
  luccichio.renderOrder = 4;
  luccichio.visible = false;
  corpo.add(luccichio);

  strato(corpo, STRATO_BOTTIGLIA);

  const qCorpo = new THREE.Quaternion();
  const sole = new THREE.Vector3();
  let luccica = false;

  // presa: peso 0 = nella sabbia, 1 = in mano davanti alla camera; giu 1 = mano abbassata, fuori vista
  const mano = { peso: 0, giu: 0 };
  let inPresa = false;
  const posaSabbia = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const qA = new THREE.Quaternion();
  const qB = new THREE.Quaternion();
  const qG = new THREE.Quaternion();

  // galleggiamento: segue l'acqua disegnata e scivola con la corrente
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
    // subito: al primo fotogramma è già adagiata sull'acqua, senza assestarsi
    const k = mare.subito ? 1 : 1 - Math.exp(-dt * 4);
    mare.subito = false;
    gruppo.position.y += (g.y + 0.014 - gruppo.position.y) * k; // il vetro pieno d'aria sta un po' fuori
    normale.set(-g.pendenzaX, 1, -g.pendenzaZ).normalize();
    qOnda.setFromUnitVectors(SU, normale);
    qGiro.setFromAxisAngle(SU, 0.18 * Math.sin(t * 0.37) + 0.1 * Math.sin(t * 0.9 + 1));
    qVoluta.copy(qOnda).multiply(qGiro).multiply(DISTESA);
    corpo.quaternion.slerp(qVoluta, k);
    // il centro della bottiglia, non la base, sta sul punto che galleggia
    corpo.position.copy(MEZZO).applyQuaternion(corpo.quaternion).negate();
  }

  function rimettiPergamena() {
    corpo.add(pergamena);
    pergamena.position.copy(PERGAMENA_POS);
    pergamena.rotation.set(0, 0, 0.05);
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
    pA.y += Math.sin(Math.PI * e) * 0.12; // la bottiglia sale ad arco
    qA.slerp(qB, e);
    corpo.position.copy(gruppo.worldToLocal(pA));
    corpo.quaternion.copy(qG.invert().multiply(qA));
  }

  function inSabbia(attivo, profondita = 0.09) {
    cumulo.visible = attivo;
    ombra.visible = attivo;
    corpo.position.set(0, attivo ? -profondita : 0, 0);
    corpo.rotation.set(attivo ? -0.1 : 0, 0, attivo ? 0.3 : 0);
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
      strato(tappo, STRATO_BOTTIGLIA);
    } else {
      // stappata: il tappo è a terra, accanto alla bottiglia
      gruppo.add(tappo);
      tappo.position.set(0.13, 0.016, 0.06);
      tappo.rotation.set(0.2, 0.7, Math.PI / 2);
      strato(tappo, 0);
    }
  }

  return {
    gruppo,
    corpo,
    tappo,
    pergamena,
    cumulo,
    /** 'aperta': infilata nella sabbia, stappata. 'tappata': pulita e chiusa. 'insabbiata': conficcata, chiusa, sporca di sabbia. */
    assetto(nome) {
      mare.attivo = false;
      if (nome === 'aperta') {
        inSabbia(true);
        tappa(false);
        uniforms.uSporco.value = 0.25;
      } else if (nome === 'insabbiata') {
        inSabbia(true, 0.115);
        corpo.rotation.z = 0.38;
        tappa(true);
        uniforms.uSporco.value = 1;
      } else {
        inSabbia(false);
        tappa(true);
        uniforms.uSporco.value = 0;
      }
      ricordaPosa();
      mano.peso = 0;
      mano.giu = 0;
      inPresa = true; // il prossimo aggiorna rimette il corpo nella posa appena scelta
    },
    /** Presa della bottiglia: impostare mano.peso (0–1) e mano.giu (0–1); il resto lo fa aggiorna. */
    mano,
    /** Rimette la pergamena arrotolata dentro la bottiglia, dopo che una scena l'ha spostata. */
    rimettiPergamena,
    /** Tappo sopra il collo: 0 appena sopra (da spingere), 1 dentro. */
    posizioneTappo(p) {
      corpo.add(tappo);
      strato(tappo, STRATO_BOTTIGLIA);
      tappo.rotation.set(0, 0, 0);
      // sotto 0 il tappo sta più in alto, per farlo arrivare dall'alto
      tappo.position.set(0, COLLO_Y + 0.045 * (1 - Math.min(1, p)), 0);
    },
    /** Il tappo tolto finisce sulla sabbia, accanto al punto in cui era infilata la bottiglia. */
    stappa() {
      tappa(false);
    },
    /** Lascia la bottiglia libera dove si trova (per il volo): niente più mano né sabbia. */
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
    /**
     * Galleggia sulle onde (riva: null in mare aperto); deriva [vx, vz] in m/s, se assente resta quella di prima.
     * subito: compare già distesa sull'acqua invece di adagiarsi piano.
     */
    galleggia(attivo, { riva = null, deriva = null, subito = false } = {}) {
      if (attivo && !mare.attivo) {
        mare.subito = subito;
        // l'orientamento attuale passa tutto al corpo, poi si adagia sull'acqua piano piano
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
    },
    get galleggiante() {
      return mare.attivo;
    },
    luccichio(attivo) {
      luccica = attivo;
      luccichio.visible = attivo;
    },
    /** Punto al centro del vetro, in coordinate del mondo (per il tocco). */
    centro(v = new THREE.Vector3()) {
      return corpo.localToWorld(v.set(0, 0.13, 0));
    },
    impostaLuce(luce) {
      uniforms.uSoleColore.value.set(luce.sole);
    },
    aggiorna(t, camera, soleDir) {
      if (mare.attivo) aggiornaGalleggiamento(t);
      else aggiornaPresa(camera);
      uniforms.uSoleV.value.copy(sole.copy(soleDir).transformDirection(camera.matrixWorldInverse));
      if (luccica) {
        // un lampo ogni 2,4 s, sempre rivolto alla camera
        const fase = (t % 2.4) / 2.4;
        const forza = fase < 0.22 ? Math.sin((fase / 0.22) * Math.PI) : 0;
        luccichio.material.opacity = forza;
        luccichio.scale.setScalar(0.4 + forza * 0.9);
        corpo.getWorldQuaternion(qCorpo).invert();
        luccichio.quaternion.copy(qCorpo).multiply(camera.quaternion);
        luccichio.rotateZ(t * 0.8);
      }
    },
  };
}

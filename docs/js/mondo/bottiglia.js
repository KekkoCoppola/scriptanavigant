// La bottiglia: vetro (shader stilizzato), tappo di sughero, pergamena arrotolata con lo spago.
// Struttura: gruppo (appoggiato al suolo) → corpo (inclinato e affondato quando è nella sabbia).
// Il corpo sta sullo strato 1, così resta nitido quando il resto del mondo è sfocato.

import * as THREE from '../../vendor/three.js';

export const STRATO_BOTTIGLIA = 1;

// Profilo [raggio, altezza] in metri: una bottiglia da circa 30 cm.
const PROFILO = [
  [0.0, 0.004], [0.036, 0.0], [0.045, 0.006], [0.047, 0.02], [0.047, 0.165], [0.045, 0.185],
  [0.037, 0.207], [0.024, 0.228], [0.0155, 0.245], [0.0145, 0.262], [0.0145, 0.29],
  [0.0172, 0.292], [0.0172, 0.302], [0.0138, 0.305],
];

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
    new THREE.CylinderGeometry(0.02, 0.02, 0.15, 16),
    new THREE.MeshLambertMaterial({ color: '#efdfb8' }),
  );
  const bordoCarta = new THREE.Mesh(
    new THREE.TorusGeometry(0.02, 0.0015, 4, 20),
    new THREE.MeshLambertMaterial({ color: '#d9c393' }),
  );
  bordoCarta.rotation.x = Math.PI / 2;
  bordoCarta.position.y = 0.074;
  const spago = new THREE.Mesh(
    new THREE.TorusGeometry(0.0205, 0.0028, 5, 20),
    new THREE.MeshLambertMaterial({ color: '#a8352c' }),
  );
  spago.rotation.x = Math.PI / 2;
  pergamena.add(rotolo, bordoCarta, spago);
  pergamena.position.set(0.004, 0.1, 0.002);
  pergamena.rotation.z = 0.05;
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

  function inSabbia(attivo, profondita = 0.09) {
    cumulo.visible = attivo;
    ombra.visible = attivo;
    corpo.position.set(0, attivo ? -profondita : 0, 0);
    corpo.rotation.set(attivo ? -0.1 : 0, 0, attivo ? 0.3 : 0);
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

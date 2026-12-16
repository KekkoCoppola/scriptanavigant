// Il mondo 3D AAA: pipeline HDR (HalfFloat + MSAA), ombre morbide direzionali, IBL procedurale (PMREM),
// post-processing in un solo passaggio (riverbero di calore, raggi crepuscolari dithered, bloom selettivo,
// bokeh DOF e tone mapping ACES Filmic), con scala adattiva per restare fluido sui telefoni.

import * as THREE from '../../vendor/three.js';
import { deveDisegnare, limitaDensita } from './ritmo.js';
import { creaCielo } from './cielo.js';
import { creaMare } from './mare.js';
import { creaSpiaggia } from './spiaggia.js';
import { creaBottiglia, STRATO_BOTTIGLIA } from './bottiglia.js';
import { creaParticelle } from './particelle.js';
import { creaGeneratoreAmbiente } from './texture.js';
import { DERIVA } from './gioco.js';
import { campionaOre } from './ore.js';

const dir = (x, y, z) => new THREE.Vector3(x, y, z).normalize();

// Preset di luce ricchi per IBL, calore, raggi crepuscolari, bloom ed esposizione.
const LUCI = {
  giorno: {
    zenit: '#155ec2', orizzonte: '#9ad5f2', sole: '#fff3d4', nuvole: '#ffffff', copertura: 0.54,
    soleDir: dir(0.42, 0.36, -0.83), isolotti: '#376745',
    profondo: '#074978', basso: '#24c4c4', schiuma: '#ffffff', nebbia: [44, 118],
    cielo: '#c6e4ff', terra: '#e8cfa0', luceCielo: 1.45, luceSole: 2.95,
    stelle: 0, calore: 0.9, raggi: 0.55, bloom: 0.44, esposizione: 0.98,
  },
  tramonto: {
    zenit: '#222f6e', orizzonte: '#f79c63', sole: '#ffae5c', nuvole: '#ffc9a6', copertura: 0.48,
    soleDir: dir(-0.54, 0.14, -0.83), isolotti: '#393a50',
    profondo: '#1c3761', basso: '#468794', schiuma: '#ffe8d4', nebbia: [40, 114],
    cielo: '#f7b992', terra: '#8f6a57', luceCielo: 1.3, luceSole: 2.75,
    stelle: 0, calore: 0.65, raggi: 0.92, bloom: 0.58, esposizione: 1.02,
  },
  mare: {
    zenit: '#175fc4', orizzonte: '#a5daf2', sole: '#fff0cc', nuvole: '#ffffff', copertura: 0.58,
    soleDir: dir(-0.32, 0.38, -0.87), isolotti: '#376745',
    profondo: '#074875', basso: '#1fa0b5', schiuma: '#ffffff', nebbia: [46, 120],
    cielo: '#c6e4ff', terra: '#658b9d', luceCielo: 1.42, luceSole: 2.75,
    stelle: 0, calore: 0.28, raggi: 0.42, bloom: 0.4, esposizione: 0.98,
  },
  notte: {
    zenit: '#08112b', orizzonte: '#1a2a4d', sole: '#9db0dc', nuvole: '#283659', copertura: 0.44,
    soleDir: dir(-0.3, -0.35, -0.85), isolotti: '#182231',
    profondo: '#07172c', basso: '#14354c', schiuma: '#9eb2c9', nebbia: [32, 95],
    cielo: '#2d3d68', terra: '#18202e', luceCielo: 0.65, luceSole: 0.45,
    stelle: 1, calore: 0, raggi: 0, bloom: 0.28, esposizione: 0.96,
  },
  alba: {
    zenit: '#324d8c', orizzonte: '#f5ad8a', sole: '#ffc288', nuvole: '#f7c6b2', copertura: 0.5,
    soleDir: dir(0.62, 0.12, -0.77), isolotti: '#394850',
    profondo: '#17436b', basso: '#388996', schiuma: '#fff0e4', nebbia: [40, 114],
    cielo: '#f2c3a4', terra: '#7d6f66', luceCielo: 1.22, luceSole: 2.35,
    stelle: 0, calore: 0.25, raggi: 0.78, bloom: 0.52, esposizione: 1.0,
  },
};

const LUOGHI = {
  partenza: { riva: { lato: -1, fase: 0 }, luce: 'giorno', variante: 'partenza' },
  arrivo: { riva: { lato: 1, fase: 2 }, luce: 'tramonto', variante: 'arrivo' },
  mare: { riva: null, luce: 'mare', variante: null },
};

const SEGUONO = new Map([['volo', { pos: 3.5, mira: 12 }], ['laterale', { pos: 3, mira: 3 }]]);

// Passaggio 1/4 risoluzione: estrae sfocatura morbida e bagliore HDR in un unico render target leggero.
const SFOCATURA_QUAD = /* glsl */ `
precision mediump float;
uniform sampler2D uMappa;
uniform vec2 uPasso;
varying vec2 vUv;
void main() {
  vec2 d = uPasso * 1.75;
  vec3 c = texture2D(uMappa, vUv).rgb * 0.22;
  c += texture2D(uMappa, vUv + vec2(-d.x, -d.y)).rgb * 0.11;
  c += texture2D(uMappa, vUv + vec2( d.x, -d.y)).rgb * 0.11;
  c += texture2D(uMappa, vUv + vec2(-d.x,  d.y)).rgb * 0.11;
  c += texture2D(uMappa, vUv + vec2( d.x,  d.y)).rgb * 0.11;
  c += texture2D(uMappa, vUv + vec2(0.0, -d.y * 1.8)).rgb * 0.085;
  c += texture2D(uMappa, vUv + vec2(0.0,  d.y * 1.8)).rgb * 0.085;
  c += texture2D(uMappa, vUv + vec2(-d.x * 1.8, 0.0)).rgb * 0.085;
  c += texture2D(uMappa, vUv + vec2( d.x * 1.8, 0.0)).rgb * 0.085;
  gl_FragColor = vec4(c, 1.0);
}
`;

// Passaggio finale unificato: riverbero di calore, raggi crepuscolari dithered, bloom HDR,
// bokeh DOF (quando sfoca è attivo), vignetta e tone mapping ACES Filmic.
const COMPOSITO_AAA = /* glsl */ `
precision highp float;
uniform sampler2D uScena;
uniform sampler2D uBlur;
uniform vec2 uPasso;
uniform float uTempo;
uniform float uCalore;
uniform float uForzaBloom;
uniform float uForzaRaggi;
uniform vec2 uSoleSchermo;
uniform float uSoleDavanti;
uniform vec3 uSoleColore;
uniform float uForzaSfoca;
uniform float uQualita; // 1.0 normale, 0.5 lento
varying vec2 vUv;

float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

void main() {
  vec2 uv = vUv;

  // 1. Riverbero di calore sulla sabbia e lungo l'orizzonte (si spegne con la sfocatura / lettura)
  float caloreAttivo = uCalore * (1.0 - uForzaSfoca);
  if (caloreAttivo > 0.005) {
    float fascia = exp(-pow((uv.y - 0.38) / 0.24, 2.0));
    float onda1 = sin(uv.y * 58.0 - uTempo * 5.2 + uv.x * 14.0);
    float onda2 = cos(uv.y * 84.0 - uTempo * 7.6 - uv.x * 21.0);
    float dev = (onda1 * 0.65 + onda2 * 0.35) * fascia * caloreAttivo * 0.0022;
    uv = clamp(uv + vec2(dev * 0.85, dev * 0.45), vec2(0.002), vec2(0.998));
  }

  vec3 col = texture2D(uScena, uv).rgb;
  vec3 blur = texture2D(uBlur, uv).rgb;

  // 2. Bokeh Depth-of-Field morbido quando la bottiglia è in mano
  if (uForzaSfoca > 0.002) {
    vec3 bokeh = blur * 0.42;
    float peso = 0.42;
    float rMax = (2.0 + 9.0 * uForzaSfoca);
    // 8 campioni a spirale aurea: sfoca lo sfondo trasformando i riflessi HDR in dischi bokeh
    for (int i = 0; i < 8; i++) {
      float fi = float(i);
      float ang = fi * 2.3999632 + 0.4;
      float rad = sqrt((fi + 0.5) / 8.0) * rMax;
      vec2 off = vec2(cos(ang), sin(ang)) * rad * uPasso * 2.4;
      vec3 s = texture2D(uScena, clamp(uv + off, vec2(0.002), vec2(0.998))).rgb;
      float w = 0.07 + 0.025 * clamp(max(s.r, max(s.g, s.b)) - 1.0, 0.0, 4.0);
      bokeh += s * w;
      peso += w;
    }
    col = mix(col, bokeh / peso, smoothstep(0.0, 1.0, uForzaSfoca));
  }

  // 3. Bloom HDR selettivo (estrae solo i picchi > 0.92 dall'immagine sfocata a 1/4 res)
  vec3 picchi = max(blur - vec3(0.92), vec3(0.0));
  col += picchi * uForzaBloom * (1.0 - 0.35 * uForzaSfoca);

  // 4. Raggi crepuscolari (God Rays) con dithering IGN (zero banding con pochi campioni)
  float raggiAttivi = uForzaRaggi * uSoleDavanti * (1.0 - 0.85 * uForzaSfoca);
  if (raggiAttivi > 0.01) {
    vec2 delta = (uv - uSoleSchermo) * (0.42 / 10.0);
    vec2 p = uv - delta * ign(gl_FragCoord.xy);
    vec3 raggi = vec3(0.0);
    float dec = 1.0;
    int passi = uQualita > 0.7 ? 10 : 6;
    for (int i = 0; i < 10; i++) {
      if (i >= passi) break;
      p -= delta;
      vec3 s = texture2D(uBlur, clamp(p, vec2(0.01), vec2(0.99))).rgb;
      raggi += max(s - vec3(1.1), vec3(0.0)) * dec;
      dec *= 0.86;
    }
    raggi /= float(passi);
    float distSole = length((uv - uSoleSchermo) * vec2(1.0, 0.65));
    float alone = exp(-distSole * 3.8) * 0.14;
    col += (raggi * 0.42 + uSoleColore * alone) * raggiAttivi;
  }

  // 5. Vignetta cinematografica delicata
  float vig = smoothstep(0.92, 0.26, length(vUv - 0.5));
  col *= mix(1.0, 0.88 + 0.12 * vig, 0.45 + 0.55 * uForzaSfoca);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const attendi = (ms) => new Promise((r) => setTimeout(r, ms));
const morbido = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

/**
 * @param {HTMLElement} contenitore elemento a tutto schermo dietro all'interfaccia
 * @param {{ audio: ReturnType<import('./audio.js').creaAudio> | null }} opzioni
 */
export function creaMondo(contenitore, { audio = null } = {}) {
  const canvas = document.createElement('canvas');
  const velo = document.createElement('div');
  velo.className = 'velo';
  contenitore.append(canvas, velo);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMappingExposure = 1.04;

  const gl = renderer.getContext();
  const hasHDR = Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  const tipoHDR = hasHDR ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const maxSamples = Math.min(4, renderer.capabilities.maxSamples || 0);

  let lento = false;
  renderer.setPixelRatio(limitaDensita(window.devicePixelRatio || 1, lento));

  const scena = new THREE.Scene();
  scena.fog = new THREE.Fog(0xffffff, 40, 110);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.03, 700);
  camera.layers.enable(STRATO_BOTTIGLIA);
  scena.add(camera);

  const luceCielo = new THREE.HemisphereLight(0xffffff, 0xffffff, 1.55);
  const luceSole = new THREE.DirectionalLight(0xffffff, 2.8);
  luceSole.castShadow = true;
  luceSole.shadow.mapSize.set(1024, 1024);
  luceSole.shadow.camera.left = -14;
  luceSole.shadow.camera.right = 14;
  luceSole.shadow.camera.top = 14;
  luceSole.shadow.camera.bottom = -14;
  luceSole.shadow.camera.near = 1;
  luceSole.shadow.camera.far = 95;
  luceSole.shadow.bias = -0.0005;
  luceSole.shadow.normalBias = 0.025;
  luceSole.shadow.radius = 2.4;
  for (const l of [luceCielo, luceSole]) l.layers.enableAll();
  scena.add(luceCielo, luceSole, luceSole.target);

  const ambiente = creaGeneratoreAmbiente(renderer);
  const cielo = creaCielo();
  const mare = creaMare();
  const bottiglia = creaBottiglia();
  const particelle = creaParticelle(scena);
  scena.add(cielo.gruppo, mare.mesh, bottiglia.gruppo);

  // Target HDR principale + target blur/bloom a 1/4 risoluzione
  const creaHdrTarget = () => new THREE.WebGLRenderTarget(1, 1, {
    type: tipoHDR,
    colorSpace: THREE.LinearSRGBColorSpace,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    samples: lento ? 0 : Math.min(2, maxSamples),
    storeMultisampledDepthBuffer: false,
    resolveDepthBuffer: false,
  });
  let hdrTarget = creaHdrTarget();
  const bloomTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: tipoHDR,
    colorSpace: THREE.LinearSRGBColorSpace,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });

  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const quadVert = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const cameraPiatta = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const matBlur = new THREE.ShaderMaterial({
    uniforms: { uMappa: { value: hdrTarget.texture }, uPasso: { value: new THREE.Vector2() } },
    vertexShader: quadVert,
    fragmentShader: SFOCATURA_QUAD,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const scenaBlur = new THREE.Scene();
  scenaBlur.add(new THREE.Mesh(quadGeo, matBlur));

  const matComposito = new THREE.ShaderMaterial({
    uniforms: {
      uScena: { value: hdrTarget.texture },
      uBlur: { value: bloomTarget.texture },
      uPasso: { value: new THREE.Vector2() },
      uTempo: { value: 0 },
      uCalore: { value: 0.8 },
      uForzaBloom: { value: 0.42 },
      uForzaRaggi: { value: 0.42 },
      uSoleSchermo: { value: new THREE.Vector2(0.5, 0.7) },
      uSoleDavanti: { value: 0 },
      uSoleColore: { value: new THREE.Color('#fff4d8') },
      uForzaSfoca: { value: 0 },
      uQualita: { value: 1 },
    },
    vertexShader: quadVert,
    fragmentShader: COMPOSITO_AAA,
    depthTest: false,
    depthWrite: false,
  });
  const scenaComposito = new THREE.Scene();
  scenaComposito.add(new THREE.Mesh(quadGeo, matComposito));

  let sfocato = false;
  let forzaSfocatura = 0;

  // --- luoghi -------------------------------------------------------------------------------------
  const spiagge = {};
  let spiaggia = null;
  let luogo = null;
  let richiesto = null;
  let luce = LUCI.giorno;
  let chiaveEnv = null;
  let catena = Promise.resolve();

  function scegliChiaveEnv(l) {
    let migliore = 'giorno';
    let minD = Infinity;
    for (const [nome, p] of Object.entries(LUCI)) {
      const d = Math.abs(l.soleDir.x - p.soleDir.x) + Math.abs(l.soleDir.y - p.soleDir.y) + Math.abs((l.stelle ?? 0) - (p.stelle ?? 0));
      if (d < minD) {
        minD = d;
        migliore = nome;
      }
    }
    return migliore;
  }

  function applicaLuce(l, nomeLuogo, chiavePreset = null) {
    luce = l;
    cielo.imposta(l, nomeLuogo);
    mare.impostaLuce(l);
    bottiglia.impostaLuce(l);
    spiaggia?.impostaLuce(l);
    particelle.impostaLuce(l, !spiaggia);
    scena.fog.color.set(l.orizzonte);
    [scena.fog.near, scena.fog.far] = l.nebbia;
    luceCielo.color.set(l.cielo);
    luceCielo.groundColor.set(l.terra);
    luceCielo.intensity = l.luceCielo;
    luceSole.color.set(l.sole);
    luceSole.intensity = l.luceSole;

    const ancoraOmbra = spiaggia ? spiaggia.ancora : new THREE.Vector3(0, 0, 0);
    luceSole.castShadow = Boolean(spiaggia) && (l.luceSole > 0.6);
    luceSole.target.position.copy(ancoraOmbra);
    luceSole.target.updateMatrixWorld();
    luceSole.position.copy(ancoraOmbra).addScaledVector(l.soleDir, 48);

    const kEnv = chiavePreset ?? scegliChiaveEnv(l);
    if (kEnv !== chiaveEnv) {
      chiaveEnv = kEnv;
      const rtEnv = ambiente.ottieni(kEnv, LUCI[kEnv]);
      scena.environment = rtEnv.texture;
      bottiglia.impostaAmbiente(rtEnv.texture);
    }

    renderer.toneMappingExposure = l.esposizione ?? 1.04;
    matComposito.uniforms.uCalore.value = l.calore ?? 0;
    matComposito.uniforms.uForzaBloom.value = l.bloom ?? 0.4;
    matComposito.uniforms.uForzaRaggi.value = l.raggi ?? 0.4;
    matComposito.uniforms.uSoleColore.value.set(l.sole);

    contenitore.style.setProperty('--orizzonte', l.orizzonte);
    contenitore.style.setProperty('--zenit', l.zenit);
  }

  function posizionaBottiglia() {
    if (!spiaggia || bottiglia.galleggiante) return;
    bottiglia.gruppo.position.copy(spiaggia.ancora);
    bottiglia.gruppo.rotation.set(0, spiaggia.riva.lato > 0 ? Math.PI : 0, 0);
  }

  let scatto = false;

  function applicaLuogo(nome, { assetto, inquadratura } = {}) {
    const L = LUOGHI[nome];
    luogo = nome;
    if (assetto) bottiglia.assetto(assetto);
    if (inquadratura) inquadra(inquadratura);
    for (const s of Object.values(spiagge)) s.gruppo.visible = false;
    spiaggia = null;
    if (L.variante) {
      if (!spiagge[nome]) {
        spiagge[nome] = creaSpiaggia(L.variante, L.riva, LUCI[L.luce].soleDir);
        scena.add(spiagge[nome].gruppo);
      }
      spiaggia = spiagge[nome];
      spiaggia.gruppo.visible = true;
      posizionaBottiglia();
    } else if (bottiglia.galleggiante) {
      bottiglia.gruppo.position.set(0, bottiglia.gruppo.position.y, 0);
      bottiglia.galleggia(true, { riva: null, deriva: [DERIVA, 0] });
      scatto = true;
    }
    bottiglia.gruppo.visible = Boolean(spiaggia) || bottiglia.galleggiante;
    mare.impostaRiva(L.riva);
    bottiglia.impostaRiva(L.riva);
    bottiglia.impostaQuotaSabbia(spiaggia ? spiaggia.ancora.y : 0);
    applicaLuce(LUCI[L.luce], nome, L.luce);
    audio?.ambiente(true, L.variante ? 'spiaggia' : 'mare');
  }

  function vai(nome, { assetto = null, inquadratura = null } = {}) {
    if (!LUOGHI[nome]) throw new Error(`luogo sconosciuto: ${nome}`);
    if (nome === richiesto) {
      catena = catena.then(() => {
        if (assetto) bottiglia.assetto(assetto);
        if (inquadratura) inquadra(inquadratura);
        bottiglia.gruppo.visible = Boolean(spiaggia) || bottiglia.galleggiante;
        posizionaBottiglia();
      });
      return catena;
    }
    richiesto = nome;
    catena = catena.then(async () => {
      if (luogo !== null) {
        velo.classList.remove('via');
        await attendi(320);
      }
      applicaLuogo(nome, { assetto, inquadratura });
      await attendi(80);
      velo.classList.add('via');
    });
    return catena;
  }

  let ore = null;
  let corsaNuvole = 1;

  function passaDalCielo(nome, { su = 1600, durata = 6000, giu = 2400 } = {}) {
    if (!LUOGHI[nome]) throw new Error(`luogo sconosciuto: ${nome}`);
    richiesto = nome;
    catena = catena.then(async () => {
      await inquadra('cielo', su);
      const sequenza = [luce];
      for (const l of [LUCI.tramonto, LUCI.notte, LUCI.alba, LUCI[LUOGHI[nome].luce]]) {
        if (l !== sequenza.at(-1)) sequenza.push(l);
      }
      applicaLuogo(nome);
      await new Promise((risolvi) => {
        ore = { inizio: performance.now(), durata, sequenza, risolvi };
      });
      await inquadra('laterale', giu);
    });
    return catena;
  }

  function aggiornaOre(ora) {
    if (!ore) return;
    const p = Math.min(1, (ora - ore.inizio) / ore.durata);
    corsaNuvole = 1 + 50 * Math.sin(Math.PI * p);
    if (p < 1) {
      applicaLuce(campionaOre(ore.sequenza, p));
      return;
    }
    corsaNuvole = 1;
    applicaLuce(ore.sequenza.at(-1));
    const { risolvi } = ore;
    ore = null;
    risolvi();
  }

  // --- inquadrature -------------------------------------------------------------------------------
  const mira = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const camDir = new THREE.Vector3();
  const soleProj = new THREE.Vector3();
  let inquadratura = { nome: 'spiaggia', da: null, inizio: 0, durata: 0, risolvi: null };

  function posa(nome, t) {
    if (nome === 'cielo') {
      const b = bottiglia.gruppo.position;
      const pos = new THREE.Vector3(b.x - 0.2, 0.4, b.z + 1.45);
      return { pos, mira: new THREE.Vector3(0.2, 1.25, -1).multiplyScalar(10).add(pos) };
    }
    if (nome === 'volo' || nome === 'laterale') {
      const b = bottiglia.gruppo.position;
      const lato = spiaggia?.riva.lato ?? -1;
      if (nome === 'volo') return { pos: tmp.set(b.x + lato * 1.4, b.y + 0.7, b.z + 1.8).clone(), mira: b.clone() };
      return { pos: tmp.set(b.x - 0.2, 0.4, b.z + 1.45).clone(), mira: tmp.set(b.x + 0.12, 0.05, b.z).clone() };
    }
    if (!spiaggia) {
      return { pos: new THREE.Vector3(0, 1.3, 6), mira: new THREE.Vector3(1.5, 0.9, -20) };
    }
    const A = spiaggia.ancora;
    const l = spiaggia.riva.lato;
    const pos = new THREE.Vector3(A.x + l * 0.4, A.y + 0.5, A.z + 1.05);
    const m = new THREE.Vector3(A.x - l * 0.95, A.y + 0.05, A.z - 2.2);
    if (nome === 'mano') {
      pos.y += 0.08;
      m.y += 0.45;
    }
    pos.x += 0.008 * Math.sin(t * 0.37);
    pos.y += 0.01 * Math.sin(t * 0.61);
    return { pos, mira: m };
  }

  function inquadra(nome, durataMs = 0) {
    inquadratura.risolvi?.();
    return new Promise((risolvi) => {
      inquadratura = {
        nome,
        da: durataMs > 0 ? { pos: camera.position.clone(), mira: mira.clone() } : null,
        inizio: performance.now(),
        durata: durataMs,
        risolvi: durataMs > 0 ? risolvi : null,
      };
      if (!durataMs) risolvi();
    });
  }

  let fotogrammi = 0;
  function aggiornaCamera(ora, t, dt) {
    const voluta = posa(inquadratura.nome, t);
    if (inquadratura.da) {
      const p = Math.min(1, (ora - inquadratura.inizio) / inquadratura.durata);
      const e = morbido(p);
      camera.position.lerpVectors(inquadratura.da.pos, voluta.pos, e);
      mira.lerpVectors(inquadratura.da.mira, voluta.mira, e);
      if (p >= 1) {
        inquadratura.da = null;
        inquadratura.risolvi?.();
        inquadratura.risolvi = null;
      }
    } else if (SEGUONO.has(inquadratura.nome) && !scatto) {
      const ritmo = SEGUONO.get(inquadratura.nome);
      camera.position.lerp(voluta.pos, 1 - Math.exp(-dt * ritmo.pos));
      mira.lerp(voluta.mira, 1 - Math.exp(-dt * ritmo.mira));
    } else {
      camera.position.copy(voluta.pos);
      mira.copy(voluta.mira);
    }
    scatto = false;
    camera.lookAt(mira);
  }

  // --- dimensioni e densità adattiva --------------------------------------------------------------
  function ridimensiona() {
    const w = contenitore.clientWidth || window.innerWidth;
    const h = contenitore.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w >= h ? 50 : Math.min(72, 50 + (1 - w / h) * 32);
    camera.updateProjectionMatrix();

    const pr = renderer.getPixelRatio();
    const scalaHDR = lento ? 0.85 : 1.0;
    const hw = Math.max(2, Math.round(w * pr * scalaHDR));
    const hh = Math.max(2, Math.round(h * pr * scalaHDR));
    hdrTarget.setSize(hw, hh);

    const bw = Math.max(2, Math.round(hw / 4));
    const bh = Math.max(2, Math.round(hh / 4));
    bloomTarget.setSize(bw, bh);
    matBlur.uniforms.uPasso.value.set(1 / hw, 1 / hh);
    matComposito.uniforms.uPasso.value.set(1 / hw, 1 / hh);
    matComposito.uniforms.uQualita.value = lento ? 0.5 : 1.0;
  }
  const osservatore = new ResizeObserver(ridimensiona);
  osservatore.observe(contenitore);
  ridimensiona();

  let lenti = 0;
  function controllaLentezza(intervallo) {
    if (lento || intervallo > 250) return;
    if (intervallo > (1000 / fpsVoluti) * 1.45) lenti++;
    else lenti = Math.max(0, lenti - 1);
    if (lenti > 90) {
      lento = true;
      renderer.setPixelRatio(limitaDensita(window.devicePixelRatio || 1, true));
      hdrTarget.dispose();
      hdrTarget = creaHdrTarget();
      matBlur.uniforms.uMappa.value = hdrTarget.texture;
      matComposito.uniforms.uScena.value = hdrTarget.texture;
      luceSole.shadow.mapSize.set(512, 512);
      luceSole.shadow.map?.dispose();
      luceSole.shadow.map = null;
      ridimensiona();
    }
  }

  // --- ciclo di disegno -----------------------------------------------------------------------------
  const ogniVolta = new Set();
  let fpsVoluti = 60;
  let ultimo = 0;
  let id = 0;
  let vivo = true;
  const inizio = performance.now();
  let tempoCielo = 0;

  function aggiornaSoleSchermo() {
    camera.getWorldDirection(camDir);
    const cosAng = camDir.dot(luce.soleDir);
    const sopraOrizzonte = THREE.MathUtils.smoothstep(luce.soleDir.y, -0.05, 0.14);
    matComposito.uniforms.uSoleDavanti.value = THREE.MathUtils.smoothstep(cosAng, -0.25, 0.55) * sopraOrizzonte;
    soleProj.copy(camera.position).addScaledVector(luce.soleDir, 100).project(camera);
    matComposito.uniforms.uSoleSchermo.value.set((soleProj.x + 1) * 0.5, (soleProj.y + 1) * 0.5);
  }

  function disegna() {
    const sfocaAttiva = forzaSfocatura > 0.001;
    // Passaggio A: mondo (e bottiglia quando non è sfocato) nel target HDR
    renderer.toneMapping = THREE.NoToneMapping;
    camera.layers.set(0);
    if (!sfocaAttiva) camera.layers.enable(STRATO_BOTTIGLIA);
    renderer.setRenderTarget(hdrTarget);
    renderer.render(scena, camera);

    // Passaggio B: downscale + blur a 1/4 risoluzione per bloom e bokeh
    renderer.setRenderTarget(bloomTarget);
    renderer.render(scenaBlur, cameraPiatta);

    // Passaggio C: composizione AAA unificata su schermo con ACES Filmic
    renderer.setRenderTarget(null);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    matComposito.uniforms.uForzaSfoca.value = forzaSfocatura;
    renderer.render(scenaComposito, cameraPiatta);

    // Passaggio D: bottiglia/pergamena nitida sopra lo sfondo sfocato
    if (sfocaAttiva) {
      camera.layers.set(STRATO_BOTTIGLIA);
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scena, camera);
      renderer.autoClear = true;
    }
    camera.layers.enable(0);
    camera.layers.enable(STRATO_BOTTIGLIA);
  }

  function ciclo(ora) {
    id = requestAnimationFrame(ciclo);
    if (!deveDisegnare(ora, ultimo, fpsVoluti)) return;
    const dt = ultimo ? Math.min(0.1, (ora - ultimo) / 1000) : 1 / fpsVoluti;
    if (ultimo) controllaLentezza(ora - ultimo);
    ultimo = ora;
    const t = (ora - inizio) / 1000;

    forzaSfocatura += ((sfocato ? 1 : 0) - forzaSfocatura) * Math.min(1, dt * 7);
    if (!sfocato && forzaSfocatura < 0.01) forzaSfocatura = 0;

    aggiornaCamera(ora, t, dt);
    aggiornaOre(ora);
    tempoCielo += dt * corsaNuvole;
    matComposito.uniforms.uTempo.value = t;
    cielo.aggiorna(tempoCielo, camera);
    mare.aggiorna(t, camera);
    spiaggia?.aggiorna(t);
    particelle.aggiorna(t, camera);
    camera.updateMatrixWorld();
    aggiornaSoleSchermo();
    fotogrammi++;
    for (const fn of ogniVolta) fn(t, dt);
    bottiglia.aggiorna(t, camera, luce.soleDir);
    const visibile = bottiglia.gruppo.visible;
    mare.impostaBottiglia(bottiglia.corpo, visibile && bottiglia.galleggiante);
    spiaggia?.impostaBottiglia(bottiglia.corpo, visibile && !bottiglia.galleggiante && bottiglia.mano.peso < 0.35);
    disegna();
  }

  function avvia() {
    if (!id && vivo && !document.hidden) {
      ultimo = 0;
      id = requestAnimationFrame(ciclo);
    }
  }
  function ferma() {
    cancelAnimationFrame(id);
    id = 0;
  }
  function suVisibilita() {
    if (document.hidden) {
      ferma();
      audio?.sospendi();
    } else {
      avvia();
      audio?.riprendi();
    }
  }
  document.addEventListener('visibilitychange', suVisibilita);
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());

  applicaLuce(luce, 'mare', 'giorno');
  avvia();

  const proiettato = new THREE.Vector3();

  return {
    canvas,
    camera,
    scena,
    bottiglia,
    get luogo() {
      return luogo;
    },
    get riva() {
      return spiaggia?.riva ?? null;
    },
    get fotogrammi() {
      return fotogrammi;
    },
    audio,
    vai,
    passaDalCielo,
    inquadra,
    sfoca(attivo) {
      sfocato = Boolean(attivo);
    },
    fps(n) {
      fpsVoluti = n === 30 ? 30 : 60;
    },
    ogniFotogramma(fn) {
      ogniVolta.add(fn);
      return () => ogniVolta.delete(fn);
    },
    inSchermo(punto) {
      proiettato.copy(punto).project(camera);
      return {
        x: ((proiettato.x + 1) / 2) * canvas.clientWidth,
        y: ((1 - proiettato.y) / 2) * canvas.clientHeight,
        davanti: proiettato.z < 1,
      };
    },
    distruggi() {
      vivo = false;
      ferma();
      ogniVolta.clear();
      document.removeEventListener('visibilitychange', suVisibilita);
      osservatore.disconnect();
      audio?.ambiente(false);
      hdrTarget.dispose();
      bloomTarget.dispose();
      quadGeo.dispose();
      matBlur.dispose();
      matComposito.dispose();
      particelle.distruggi();
      ambiente.distruggi();
      renderer.dispose();
      canvas.remove();
      velo.remove();
    },
  };
}

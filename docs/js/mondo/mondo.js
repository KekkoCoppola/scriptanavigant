// Il mondo 3D: un solo renderer e una sola scena per tutta la visita, dietro all'interfaccia.
// Le scene di scene3d/ lo comandano con vai, inquadra, sfoca, fps e la bottiglia.

import * as THREE from '../../vendor/three.js';
import { deveDisegnare, limitaDensita } from './ritmo.js';
import { creaCielo } from './cielo.js';
import { creaMare } from './mare.js';
import { creaSpiaggia } from './spiaggia.js';
import { creaBottiglia, STRATO_BOTTIGLIA } from './bottiglia.js';
import { DERIVA } from './gioco.js';
import { campionaOre } from './ore.js';

const dir = (x, y, z) => new THREE.Vector3(x, y, z).normalize();

// Preset di luce. I colori sono in sRGB, come nei CSS.
const LUCI = {
  giorno: {
    zenit: '#3a8fd9', orizzonte: '#cdebf5', sole: '#fff3d6', nuvole: '#ffffff', copertura: 0.55,
    soleDir: dir(0.5, 0.62, -0.6), isolotti: '#3e6b48',
    profondo: '#0e5d86', basso: '#35c2c0', schiuma: '#ffffff', nebbia: [38, 96],
    cielo: '#cfe8ff', terra: '#e6cfa2', luceCielo: 1.9, luceSole: 2.6,
  },
  tramonto: {
    zenit: '#36427e', orizzonte: '#f7a971', sole: '#ffb46e', nuvole: '#ffc9a6', copertura: 0.5,
    soleDir: dir(-0.8, 0.09, -0.6), isolotti: '#3c3f52',
    profondo: '#26416b', basso: '#4f8f97', schiuma: '#ffe9da', nebbia: [34, 94],
    cielo: '#f5bd96', terra: '#8e6f5d', luceCielo: 1.5, luceSole: 2.3,
  },
  mare: {
    zenit: '#3d87cf', orizzonte: '#d3ecf4', sole: '#fff0cf', nuvole: '#ffffff', copertura: 0.6,
    soleDir: dir(-0.35, 0.5, -0.8), isolotti: '#3e6b48',
    profondo: '#0d5a83', basso: '#2a9fb3', schiuma: '#ffffff', nebbia: [40, 98],
    cielo: '#cfe8ff', terra: '#6b8fa0', luceCielo: 1.8, luceSole: 2.4,
  },
  // solo di passaggio, mentre la camera guarda il cielo e passano le ore
  notte: {
    zenit: '#0a1430', orizzonte: '#1e2d52', sole: '#9fb0d8', nuvole: '#2b3a5e', copertura: 0.45,
    soleDir: dir(-0.3, -0.35, -0.85), isolotti: '#1a2433',
    profondo: '#0a1c33', basso: '#173a52', schiuma: '#9fb3c8', nebbia: [30, 90],
    cielo: '#30406b', terra: '#1a2230', luceCielo: 0.6, luceSole: 0.4, stelle: 1,
  },
  alba: {
    zenit: '#46609e', orizzonte: '#f4b493', sole: '#ffc794', nuvole: '#f7c6b2', copertura: 0.5,
    soleDir: dir(0.85, 0.07, -0.5), isolotti: '#3b4a52',
    profondo: '#1d4a72', basso: '#3f8f9c', schiuma: '#fff0e4', nebbia: [34, 94],
    cielo: '#f2c3a4', terra: '#7d6f66', luceCielo: 1.3, luceSole: 2.0,
  },
};

const LUOGHI = {
  partenza: { riva: { lato: -1, fase: 0 }, luce: 'giorno', variante: 'partenza' },
  arrivo: { riva: { lato: 1, fase: 2 }, luce: 'tramonto', variante: 'arrivo' },
  mare: { riva: null, luce: 'mare', variante: null },
};

// inquadrature che inseguono la bottiglia: quanto in fretta si spostano la camera e il punto guardato
const SEGUONO = new Map([['volo', { pos: 3.5, mira: 12 }], ['laterale', { pos: 3, mira: 3 }]]);

const SFOCATURA = /* glsl */ `
uniform sampler2D uMappa;
uniform float uForza;
uniform vec2 uPasso;
varying vec2 vUv;
void main() {
  vec3 somma = vec3(0.0);
  float peso = 0.0;
  for (int x = -3; x <= 3; x++) {
    for (int y = -3; y <= 3; y++) {
      vec2 o = vec2(float(x), float(y));
      float w = exp(-dot(o, o) / 8.0);
      somma += texture2D(uMappa, vUv + o * uPasso * (0.4 + 1.8 * uForza)).rgb * w;
      peso += w;
    }
  }
  vec3 c = somma / peso;
  float vignetta = smoothstep(0.85, 0.25, length(vUv - 0.5));
  c = mix(c, c * 0.78, uForza * (1.0 - vignetta));
  gl_FragColor = vec4(c, 1.0);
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

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  let lento = false;
  renderer.setPixelRatio(limitaDensita(window.devicePixelRatio || 1, lento));

  const scena = new THREE.Scene();
  scena.fog = new THREE.Fog(0xffffff, 22, 72);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.03, 700);
  camera.layers.enable(STRATO_BOTTIGLIA);
  scena.add(camera); // così gli oggetti agganciati alla camera (bottiglia in mano, foglio) si disegnano

  const luceCielo = new THREE.HemisphereLight(0xffffff, 0xffffff, 1.8);
  const luceSole = new THREE.DirectionalLight(0xffffff, 2.5);
  for (const l of [luceCielo, luceSole]) l.layers.enableAll();
  scena.add(luceCielo, luceSole, luceSole.target);

  const cielo = creaCielo();
  const mare = creaMare();
  const bottiglia = creaBottiglia();
  scena.add(cielo.gruppo, mare.mesh, bottiglia.gruppo);

  // sfocatura: il mondo (strato 0) disegnato a bassa risoluzione, sfumato, poi la bottiglia nitida sopra
  const bersaglio = new THREE.WebGLRenderTarget(1, 1);
  bersaglio.texture.colorSpace = THREE.SRGBColorSpace;
  const materialeSfocatura = new THREE.ShaderMaterial({
    uniforms: { uMappa: { value: bersaglio.texture }, uForza: { value: 0 }, uPasso: { value: new THREE.Vector2() } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: SFOCATURA,
    depthTest: false,
    depthWrite: false,
  });
  const scenaSfocatura = new THREE.Scene();
  scenaSfocatura.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), materialeSfocatura));
  const cameraPiatta = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let sfocato = false;
  let forzaSfocatura = 0;

  // --- luoghi -------------------------------------------------------------------------------------
  const spiagge = {};
  let spiaggia = null;
  let luogo = null;
  let richiesto = null;
  let luce = LUCI.giorno;
  let catena = Promise.resolve();

  function applicaLuce(l, nomeLuogo) {
    luce = l;
    cielo.imposta(l, nomeLuogo);
    mare.impostaLuce(l);
    bottiglia.impostaLuce(l);
    scena.fog.color.set(l.orizzonte);
    [scena.fog.near, scena.fog.far] = l.nebbia;
    luceCielo.color.set(l.cielo);
    luceCielo.groundColor.set(l.terra);
    luceCielo.intensity = l.luceCielo;
    luceSole.color.set(l.sole);
    luceSole.intensity = l.luceSole;
    luceSole.position.copy(l.soleDir).multiplyScalar(50);
    contenitore.style.setProperty('--orizzonte', l.orizzonte);
    contenitore.style.setProperty('--zenit', l.zenit);
  }

  // la bottiglia torna al suo posto nella sabbia (se non sta galleggiando)
  function posizionaBottiglia() {
    if (!spiaggia || bottiglia.galleggiante) return;
    bottiglia.gruppo.position.copy(spiaggia.ancora);
    bottiglia.gruppo.rotation.set(0, spiaggia.riva.lato > 0 ? Math.PI : 0, 0);
  }

  let scatto = false; // la camera salta subito alla posa voluta invece di inseguirla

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
      // in mare aperto la bottiglia che galleggia riparte dal centro, senza riva vicina
      bottiglia.gruppo.position.set(0, bottiglia.gruppo.position.y, 0);
      bottiglia.galleggia(true, { riva: null, deriva: [DERIVA, 0] });
      scatto = true;
    }
    bottiglia.gruppo.visible = Boolean(spiaggia) || bottiglia.galleggiante;
    mare.impostaRiva(L.riva);
    applicaLuce(LUCI[L.luce], nome);
    audio?.ambiente(true);
  }

  /** Cambia ambientazione con una breve dissolvenza. Si risolve quando il nuovo luogo è visibile. */
  /**
   * Va in un luogo con una dissolvenza. `assetto` della bottiglia e `inquadratura`, se dati, si
   * applicano quando il velo copre la scena, così non si vede nulla cambiare nel luogo vecchio.
   */
  function vai(nome, { assetto = null, inquadratura = null } = {}) {
    if (!LUOGHI[nome]) throw new Error(`luogo sconosciuto: ${nome}`);
    if (nome === richiesto) {
      // stesso luogo: se la bottiglia era in mare e la si vuole di nuovo sulla sabbia, ci torna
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

  let ore = null; // { inizio, durata, sequenza, risolvi } mentre passano le ore nel cielo
  let corsaNuvole = 1; // quanto in fretta scorre il tempo del cielo

  /**
   * Cambia luogo senza dissolvenza: la camera alza lo sguardo al cielo, le ore passano (tramonto,
   * notte, alba) fino alla luce del nuovo luogo, che intanto è cambiato sotto, poi la camera si
   * riabbassa sulla bottiglia. Pensato per la bottiglia che galleggia: si risolve a camera giù.
   */
  function passaDalCielo(nome, { su = 1600, durata = 6000, giu = 2400 } = {}) {
    if (!LUOGHI[nome]) throw new Error(`luogo sconosciuto: ${nome}`);
    richiesto = nome;
    catena = catena.then(async () => {
      await inquadra('cielo', su);
      const sequenza = [luce];
      for (const l of [LUCI.tramonto, LUCI.notte, LUCI.alba, LUCI[LUOGHI[nome].luce]]) {
        if (l !== sequenza.at(-1)) sequenza.push(l);
      }
      applicaLuogo(nome); // sotto lo sguardo rivolto al cielo; la luce la decide il passare delle ore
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
  let inquadratura = { nome: 'spiaggia', da: null, inizio: 0, durata: 0, risolvi: null };

  function posa(nome, t) {
    if (nome === 'cielo') {
      // dal punto di vista laterale, lo sguardo in alto verso il largo: né spiaggia né mare in vista
      const b = bottiglia.gruppo.position;
      const pos = new THREE.Vector3(b.x - 0.2, 0.4, b.z + 1.45);
      return { pos, mira: new THREE.Vector3(0.2, 1.25, -1).multiplyScalar(10).add(pos) };
    }
    if (nome === 'volo' || nome === 'laterale') {
      const b = bottiglia.gruppo.position;
      const lato = spiaggia?.riva.lato ?? -1;
      // in volo la camera insegue da terra; di lato guarda la bottiglia con il mare che scorre verso destra
      if (nome === 'volo') return { pos: tmp.set(b.x + lato * 1.4, b.y + 0.7, b.z + 1.8).clone(), mira: b.clone() };
      return { pos: tmp.set(b.x - 0.2, 0.4, b.z + 1.45).clone(), mira: tmp.set(b.x + 0.12, 0.05, b.z).clone() };
    }
    if (!spiaggia) {
      // mare aperto
      return { pos: new THREE.Vector3(0, 1.3, 6), mira: new THREE.Vector3(1.5, 0.9, -20) };
    }
    const A = spiaggia.ancora;
    const l = spiaggia.riva.lato;
    // la camera guarda la bottiglia e, dietro, la riva in diagonale e il mare (circa 22° verso il largo)
    const pos = new THREE.Vector3(A.x + l * 0.4, A.y + 0.5, A.z + 1.05);
    const m = new THREE.Vector3(A.x - l * 0.95, A.y + 0.05, A.z - 2.2);
    if (nome === 'mano') {
      pos.y += 0.08;
      m.y += 0.45;
    }
    // respiro di una camera tenuta a mano
    pos.x += 0.008 * Math.sin(t * 0.37);
    pos.y += 0.01 * Math.sin(t * 0.61);
    return { pos, mira: m };
  }

  /** Porta la camera su un'inquadratura; con durataMs > 0 ci arriva con un movimento morbido. */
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

  // --- dimensioni e densità -----------------------------------------------------------------------
  function ridimensiona() {
    const w = contenitore.clientWidth || window.innerWidth;
    const h = contenitore.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // in verticale serve un campo più ampio, altrimenti spiaggia e mare non entrano insieme
    camera.fov = w >= h ? 50 : Math.min(72, 50 + (1 - w / h) * 32);
    camera.updateProjectionMatrix();
    const pr = renderer.getPixelRatio();
    bersaglio.setSize(Math.max(1, Math.round((w * pr) / 3)), Math.max(1, Math.round((h * pr) / 3)));
    materialeSfocatura.uniforms.uPasso.value.set(1 / bersaglio.width, 1 / bersaglio.height);
  }
  const osservatore = new ResizeObserver(ridimensiona);
  osservatore.observe(contenitore);
  ridimensiona();

  let lenti = 0;
  function controllaLentezza(intervallo) {
    if (lento || intervallo > 250) return; // pause lunghe (scheda in secondo piano): non contano
    if (intervallo > (1000 / fpsVoluti) * 1.45) lenti++;
    else lenti = Math.max(0, lenti - 1);
    if (lenti > 90) {
      lento = true;
      renderer.setPixelRatio(limitaDensita(window.devicePixelRatio || 1, true));
      ridimensiona();
    }
  }

  // --- ciclo di disegno -----------------------------------------------------------------------------
  const ogniVolta = new Set(); // animazioni delle scene, chiamate a ogni fotogramma
  let fpsVoluti = 60;
  let ultimo = 0;
  let id = 0;
  let vivo = true;
  const inizio = performance.now();
  let tempoCielo = 0; // il tempo delle nuvole: corre più in fretta mentre passano le ore

  function disegna() {
    if (forzaSfocatura > 0.001) {
      camera.layers.set(0);
      renderer.setRenderTarget(bersaglio);
      renderer.render(scena, camera);
      renderer.setRenderTarget(null);
      materialeSfocatura.uniforms.uForza.value = forzaSfocatura;
      renderer.render(scenaSfocatura, cameraPiatta);
      camera.layers.set(STRATO_BOTTIGLIA);
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scena, camera);
      renderer.autoClear = true;
      camera.layers.enable(0);
    } else {
      renderer.render(scena, camera);
    }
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
    cielo.aggiorna(tempoCielo, camera);
    mare.aggiorna(t, camera);
    spiaggia?.aggiorna(t);
    camera.updateMatrixWorld();
    fotogrammi++;
    for (const fn of ogniVolta) fn(t, dt);
    bottiglia.aggiorna(t, camera, luce.soleDir);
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
  // scheda nascosta o telefono bloccato: niente disegno e niente suono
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

  applicaLuce(luce, 'mare');
  avvia();

  const proiettato = new THREE.Vector3();

  return {
    canvas,
    camera,
    scena,
    bottiglia,
    /** Luogo mostrato ora ('partenza', 'arrivo', 'mare' o null prima del primo). */
    get luogo() {
      return luogo;
    },
    /** Riva della spiaggia mostrata ({ lato, fase }) o null in mare aperto. */
    get riva() {
      return spiaggia?.riva ?? null;
    },
    /** Fotogrammi disegnati finora (per controllare che a scheda nascosta non si disegni). */
    get fotogrammi() {
      return fotogrammi;
    },
    audio,
    vai,
    passaDalCielo,
    inquadra,
    /** Sfoca il mondo lasciando nitida la bottiglia. */
    sfoca(attivo) {
      sfocato = Boolean(attivo);
    },
    fps(n) {
      fpsVoluti = n === 30 ? 30 : 60;
    },
    /** Chiama fn(t, dt) a ogni fotogramma disegnato; restituisce la funzione che la stacca. */
    ogniFotogramma(fn) {
      ogniVolta.add(fn);
      return () => ogniVolta.delete(fn);
    },
    /** Posizione sullo schermo (pixel CSS) di un punto del mondo. */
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
      renderer.dispose();
      canvas.remove();
      velo.remove();
    },
  };
}

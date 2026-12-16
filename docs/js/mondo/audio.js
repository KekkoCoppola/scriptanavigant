// Atmosfera sonora: onde in loop, gabbiani a caso, splash. Web Audio, nessuna libreria.
// I browser permettono il suono solo dopo un gesto: sblocca() va chiamata al primo tocco.

const FILE = {
  onde: 'onde.m4a',
  gabbiani: ['gabbiano-1.m4a', 'gabbiano-2.m4a', 'gabbiano-3.m4a'],
  splash: 'splash.m4a',
};
const CHIAVE_MUTO = 'scriptanavigant:muto';

/** Il prossimo gabbiano: tra quanto, quale, quanto forte e da che lato. */
export function prossimoGabbiano(caso = Math.random) {
  return {
    ritardoMs: 8000 + caso() * 17000,
    indice: Math.min(2, Math.floor(caso() * 3)),
    volume: 0.35 + caso() * 0.45,
    pan: -0.8 + caso() * 1.6,
  };
}

function leggiMuto() {
  try { return localStorage.getItem(CHIAVE_MUTO) === '1'; } catch { return false; }
}

function scriviMuto(muto) {
  try { localStorage.setItem(CHIAVE_MUTO, muto ? '1' : '0'); } catch { /* privato o pieno: resta in memoria */ }
}

/** @param {string} base cartella dei file audio, con la barra finale (es. "audio/"). */
export function creaAudio(base) {
  let ctx = null;
  let uscita = null;
  let caricamento = null;
  const suoni = { onde: null, gabbiani: [], splash: null };
  let muto = leggiMuto();
  let ambienteVoluto = false;
  let onde = [];
  let timerGabbiano = null;

  async function scarica(nome) {
    const risposta = await fetch(base + nome);
    if (!risposta.ok) throw new Error(`audio ${nome}: ${risposta.status}`);
    return ctx.decodeAudioData(await risposta.arrayBuffer());
  }

  async function caricaTutto() {
    const [o, s, ...g] = await Promise.allSettled([
      scarica(FILE.onde), scarica(FILE.splash), ...FILE.gabbiani.map(scarica),
    ]);
    suoni.onde = o.status === 'fulfilled' ? o.value : null;
    suoni.splash = s.status === 'fulfilled' ? s.value : null;
    suoni.gabbiani = g.map((r) => (r.status === 'fulfilled' ? r.value : null));
  }

  function suona(buffer, volume = 1, pan = 0) {
    if (!ctx || !buffer) return;
    const sorgente = ctx.createBufferSource();
    sorgente.buffer = buffer;
    const guadagno = ctx.createGain();
    guadagno.gain.value = volume;
    let nodo = sorgente.connect(guadagno);
    if (ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      nodo = nodo.connect(panner);
    }
    nodo.connect(uscita);
    sorgente.start();
  }

  function programmaGabbiano() {
    clearTimeout(timerGabbiano);
    const g = prossimoGabbiano();
    timerGabbiano = setTimeout(() => {
      suona(suoni.gabbiani[g.indice], g.volume, g.pan);
      programmaGabbiano();
    }, g.ritardoMs);
  }

  function avviaAmbiente() {
    if (!ctx || !suoni.onde || onde.length) return;
    // Due copie dello stesso loop, sfasate di metà durata e a velocità appena diverse:
    // la ripetizione di un file di 4 secondi si sente molto meno.
    const durata = suoni.onde.duration;
    for (const [ritardo, velocita] of [[0, 1], [durata / 2, 0.97]]) {
      const sorgente = ctx.createBufferSource();
      sorgente.buffer = suoni.onde;
      sorgente.loop = true;
      sorgente.playbackRate.value = velocita;
      const guadagno = ctx.createGain();
      guadagno.gain.value = 0.55;
      sorgente.connect(guadagno).connect(uscita);
      sorgente.start(ctx.currentTime, ritardo);
      onde.push(sorgente);
    }
    programmaGabbiano();
  }

  function fermaAmbiente() {
    for (const s of onde) { try { s.stop(); } catch { /* già ferma */ } }
    onde = [];
    clearTimeout(timerGabbiano);
    timerGabbiano = null;
  }

  return {
    /** Da chiamare dentro un gesto dell'utente: crea il contesto audio e scarica i suoni. */
    async sblocca() {
      if (!ctx) {
        const Contesto = window.AudioContext || window.webkitAudioContext;
        if (!Contesto) return;
        ctx = new Contesto();
        uscita = ctx.createGain();
        uscita.gain.value = muto ? 0 : 1;
        uscita.connect(ctx.destination);
        caricamento = caricaTutto().catch(() => {});
      }
      if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
      await caricamento;
      if (ambienteVoluto) avviaAmbiente();
    },
    ambiente(attivo) {
      ambienteVoluto = attivo;
      if (attivo) avviaAmbiente(); else fermaAmbiente();
    },
    splash() { suona(suoni.splash, 0.9, 0.15); },
    impostaMuto(valore) {
      muto = Boolean(valore);
      scriviMuto(muto);
      if (uscita) uscita.gain.setTargetAtTime(muto ? 0 : 1, ctx.currentTime, 0.05);
    },
    muto: () => muto,
    sospendi() {
      clearTimeout(timerGabbiano);
      timerGabbiano = null;
      if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
    },
    riprendi() {
      if (!ctx) return;
      ctx.resume().catch(() => {});
      if (onde.length && !timerGabbiano) programmaGabbiano();
    },
  };
}

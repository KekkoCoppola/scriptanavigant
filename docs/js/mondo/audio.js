// Atmosfera sonora: onde in loop, gabbiani a caso, splash. Web Audio, nessuna libreria.
// I browser permettono il suono solo dopo un gesto: sblocca() va chiamata al primo tocco.

const FILE = {
  onde: 'onde.m4a',
  oceanoIdle: 'oceano-idle.m4a',
  gabbiani: ['gabbiano-1.m4a', 'gabbiano-2.m4a', 'gabbiano-3.m4a'],
  splash: 'splash.m4a',
  stappo: 'stappo.m4a',
  sabbia: 'sabbia.m4a',
  chiusoTappo: 'chiuso-tappo.m4a',
  pergamenaApri: 'pergamena-apri.m4a',
  pergamenaChiudi: 'pergamena-chiudi.m4a',
  pergamenaScorre: 'pergamena-scorre.m4a',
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
  const suoni = {
    onde: null, oceanoIdle: null, gabbiani: [], splash: null, stappo: null, sabbia: null,
    chiusoTappo: null, pergamenaApri: null, pergamenaChiudi: null, pergamenaScorre: null,
  };
  let muto = leggiMuto();
  let ambienteVoluto = false;
  let modoAmbiente = 'spiaggia';
  let onde = [];
  let timerGabbiano = null;

  async function scarica(nome) {
    const risposta = await fetch(base + nome);
    if (!risposta.ok) throw new Error(`audio ${nome}: ${risposta.status}`);
    return ctx.decodeAudioData(await risposta.arrayBuffer());
  }

  async function caricaTutto() {
    const singoli = [
      'onde', 'oceanoIdle', 'splash', 'stappo', 'sabbia', 'chiusoTappo', 'pergamenaApri', 'pergamenaChiudi', 'pergamenaScorre',
    ];
    const esiti = await Promise.allSettled([
      ...singoli.map((k) => scarica(FILE[k])),
      ...FILE.gabbiani.map(scarica),
    ]);
    singoli.forEach((k, i) => {
      suoni[k] = esiti[i].status === 'fulfilled' ? esiti[i].value : null;
    });
    suoni.gabbiani = esiti.slice(singoli.length).map((r) => (r.status === 'fulfilled' ? r.value : null));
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

  function suonaAppenaPronto(nome, volume = 1, pan = 0, maxAttesaMs = 450) {
    if (!ctx) return;
    if (suoni[nome]) {
      suona(suoni[nome], volume, pan);
      return;
    }
    if (!caricamento) return;
    const t0 = performance.now();
    caricamento.then(() => {
      if (suoni[nome] && performance.now() - t0 <= maxAttesaMs) {
        suona(suoni[nome], volume, pan);
      }
    }).catch(() => {});
  }

  function programmaGabbiano() {
    clearTimeout(timerGabbiano);
    const g = prossimoGabbiano();
    timerGabbiano = setTimeout(() => {
      suona(suoni.gabbiani[g.indice], g.volume, g.pan);
      programmaGabbiano();
    }, g.ritardoMs);
  }

  function avviaTracciaAmbiente(buffer, ritardo, velocita, livello) {
    const sorgente = ctx.createBufferSource();
    sorgente.buffer = buffer;
    sorgente.loop = true;
    sorgente.playbackRate.value = velocita;
    const guadagno = ctx.createGain();
    guadagno.gain.setValueAtTime(0.001, ctx.currentTime);
    guadagno.gain.setTargetAtTime(livello, ctx.currentTime, 0.25);
    sorgente.connect(guadagno).connect(uscita);
    sorgente.start(ctx.currentTime, ritardo);
    onde.push({ sorgente, guadagno });
  }

  function avviaAmbiente() {
    if (!ctx || onde.length) return;
    if (modoAmbiente === 'mare') {
      if (!suoni.oceanoIdle) return;
      avviaTracciaAmbiente(suoni.oceanoIdle, 0, 1, 0.78);
      return;
    }
    if (!suoni.onde) return;
    // Due copie dello stesso loop, sfasate di metà durata e a velocità appena diverse:
    // la ripetizione di un file di 4 secondi si sente molto meno.
    const durata = suoni.onde.duration;
    for (const [ritardo, velocita] of [[0, 1], [durata / 2, 0.97]]) {
      avviaTracciaAmbiente(suoni.onde, ritardo, velocita, 0.55);
    }
    programmaGabbiano();
  }

  function fermaAmbiente() {
    const ora = ctx?.currentTime ?? 0;
    const attivo = ctx?.state === 'running';
    for (const { sorgente, guadagno } of onde) {
      try {
        if (attivo) {
          guadagno.gain.setTargetAtTime(0.0001, ora, 0.08);
          sorgente.stop(ora + 0.3);
        } else {
          sorgente.stop();
        }
      } catch { /* già ferma */ }
    }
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
    ambiente(attivo, tipo = 'spiaggia') {
      const attivoBool = Boolean(attivo);
      const cambiato = attivoBool !== ambienteVoluto || (attivoBool && tipo !== modoAmbiente);
      ambienteVoluto = attivoBool;
      if (attivoBool) modoAmbiente = tipo;
      if (!cambiato && (attivoBool ? onde.length > 0 : onde.length === 0)) return;
      fermaAmbiente();
      if (ambienteVoluto) avviaAmbiente();
    },
    splash() { suona(suoni.splash, 0.9, 0.15); },
    stappo() { suonaAppenaPronto('stappo', 0.95, 0); },
    sabbia() { suonaAppenaPronto('sabbia', 0.9, 0); },
    chiusoTappo() { suonaAppenaPronto('chiusoTappo', 0.95, 0); },
    apriPergamena() { suonaAppenaPronto('pergamenaApri', 1.15, 0); },
    chiudiPergamena() { suonaAppenaPronto('pergamenaChiudi', 1.0, 0); },
    scorrePergamena() { suonaAppenaPronto('pergamenaScorre', 0.9, 0); },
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
      if (ambienteVoluto) avviaAmbiente();
      if (modoAmbiente === 'spiaggia' && onde.length && !timerGabbiano) programmaGabbiano();
    },
  };
}

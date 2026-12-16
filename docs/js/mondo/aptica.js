// Feedback aptico tattile (microvibrazioni) con degradazione sicura sui dispositivi senza Vibration API.

function disponibile() {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    return true;
  } catch {
    return false;
  }
}

function vibra(pattern) {
  if (!disponibile()) return false;
  try {
    return navigator.vibrate(pattern);
  } catch {
    return false;
  }
}

/** Decide se un avanzamento continuo [0..1] ha superato uno scatto discreto di `passo`. */
export function scattoPasso(prima, ora, passo = 0.085) {
  return Math.floor(ora / passo) !== Math.floor(prima / passo);
}

export function creaAptica() {
  let ultimoProgresso = 0;
  let ultimoMs = 0;

  return {
    /** Micro-tocco breve per selezione o conferma. */
    tocca() {
      vibra(14);
    },
    /** Granulosità leggera mentre si estrae la bottiglia dalla sabbia. */
    sabbia() {
      vibra([10, 22, 14, 24, 18]);
    },
    /** Reimposta il tracciamento dei micro-scatti all'inizio di un trascinamento. */
    reimpostaScorre(iniziale = 0) {
      ultimoProgresso = iniziale;
      ultimoMs = 0;
    },
    /** Micro-vibrazione discreta lungo il trascinamento (attrito carta/sughero). */
    scorre(progresso) {
      const ora = performance.now();
      if (scattoPasso(ultimoProgresso, progresso) && ora - ultimoMs >= 42) {
        ultimoProgresso = progresso;
        ultimoMs = ora;
        vibra(6);
      } else {
        ultimoProgresso = progresso;
      }
    },
    /** Leggero rientro se si lascia prima della fine. */
    ritorno() {
      vibra(8);
    },
    /** Colpo deciso per inserimento o stappo del sughero. */
    tappo() {
      vibra([18, 26, 30]);
    },
    /** Slancio del lancio e impatto in acqua. */
    lancio() {
      vibra([14, 28, 22]);
    },
    schizzo() {
      vibra(26);
    },
  };
}

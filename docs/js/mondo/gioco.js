// Regole dei minigiochi, senza grafica: trascinamenti, tappo, forza e volo del lancio.
// Coordinate del mondo: la riva è la retta x = RIVA_X; il mare è verso x crescenti.

export const RIVA_X = 0;
export const DISTANZA_MIN = 3;
export const DISTANZA_MAX = 15;

/** Punto da cui parte il lancio: la bottiglia in mano, davanti alla camera. */
export const MANO = Object.freeze({ x: -3.2, y: 1.5, z: 2.2 });

const limita = (v) => Math.min(1, Math.max(0, v));

/** Avanzamento 0..1 di un trascinamento verso l'alto (dy negativo) lungo `quota` dello schermo. */
export function progressoTrascinamento(dyPx, altezzaPx, quota) {
  return limita(-dyPx / (altezzaPx * quota));
}

/** Nuova posizione 0..1 del tappo dopo una spinta verso il basso di dyPx. 1 = tappata. */
export function spingiTappo(posizione, dyPx, altezzaPx) {
  if (dyPx <= 0) return posizione;
  return Math.min(1, posizione + (dyPx / (0.15 * altezzaPx)) * 0.4);
}

/** Forza 0..1 della fionda: 1 quando si tira indietro per 0,35 dello schermo. */
export function forzaLancio(trascinamentoPx, altezzaPx) {
  return limita(trascinamentoPx / (0.35 * altezzaPx));
}

/** Posizione della bottiglia in volo: t va da 0 (in mano) a 1 (in acqua, quota 0). */
export function traiettoria(forza, t) {
  const f = limita(forza);
  const arrivo = {
    x: RIVA_X + DISTANZA_MIN + f * (DISTANZA_MAX - DISTANZA_MIN),
    y: 0,
    z: -2 - f * 5,
  };
  const altezza = 2.2 + f * 4;
  const lerp = (a, b) => a + (b - a) * t;
  return {
    x: lerp(MANO.x, arrivo.x),
    y: lerp(MANO.y, arrivo.y) + altezza * 4 * t * (1 - t),
    z: lerp(MANO.z, arrivo.z),
  };
}

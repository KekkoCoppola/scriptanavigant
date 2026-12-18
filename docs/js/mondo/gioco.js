// Regole dei minigiochi, senza grafica: trascinamenti, tappo, forza e volo del lancio.
// Coordinate del mondo: la riva è la retta x = RIVA_X; il mare è verso x crescenti.

import { altezzaOnda } from './onde.js';
import { xPerDistanza, smorzamentoOnde, distanzaRiva } from './riva.js';

export const RIVA_X = 0;
export const DISTANZA_MIN = 3;
export const DISTANZA_MAX = 15;
/** Velocità (m/s) con cui la corrente porta la bottiglia verso +x: da sinistra a destra vista di lato. */
export const DERIVA = 0.22;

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

/**
 * Volo da un punto qualsiasi (la bottiglia in mano) fino all'acqua, per la spiaggia `riva` = { lato, fase }.
 * t va da 0 (partenza) a 1 (in acqua, quota 0). Atterra tra DISTANZA_MIN e DISTANZA_MAX metri oltre la riva,
 * misurati alla profondità z di arrivo, quindi sempre in mare qualunque sia la forma della riva.
 */
export function voloDa(partenza, forza, t, riva) {
  const f = limita(forza);
  const zArrivo = partenza.z - 2 - f * 5;
  const xArrivo = xPerDistanza(-(DISTANZA_MIN + f * (DISTANZA_MAX - DISTANZA_MIN)), zArrivo, riva);
  const altezza = 2.2 + f * 4;
  const lerp = (a, b) => a + (b - a) * t;
  return {
    x: lerp(partenza.x, xArrivo),
    y: lerp(partenza.y, 0) + altezza * 4 * t * (1 - t),
    z: lerp(partenza.z, zArrivo),
  };
}

/** Quota dell'acqua e sue pendenze in (x, z) al tempo t, come nel mare disegnato (riva: null in mare aperto). */
export function galleggiamento(x, z, t, riva) {
  const h = (a, b) => altezzaOnda(a, b, t) * smorzamentoOnde(a, b, riva);
  const e = 0.02;
  return {
    y: h(x, z),
    pendenzaX: (h(x + e, z) - h(x - e, z)) / (2 * e),
    pendenzaZ: (h(x, z + e) - h(x, z - e)) / (2 * e),
  };
}

/**
 * Quanta corrente resta (0..1) per una bottiglia in (x, z) che scivola con velocità vx: verso terra
 * rallenta tra 3 e 1,5 metri dalla riva e lì si ferma, così non si arena mai. Verso il mare non frena.
 */
export function frenoDeriva(x, z, riva, vx) {
  if (!riva || vx * riva.lato <= 0) return 1;
  return limita((-distanzaRiva(x, z, riva) - 1.5) / 1.5);
}

/**
 * Posti delle bottiglie degli altri durante il viaggio, rispetto alla propria bottiglia (metri).
 * [profondità dalla camera, frazione laterale]: la camera laterale sta 1,45 m davanti alla bottiglia e
 * 0,2 m a sinistra; a profondità d vede (in verticale) x tra -0,2 - 0,086 d e -0,2 + 0,526 d.
 * Tutte almeno 1,5 m dietro la propria (sullo schermo sopra di lei) e non oltre 16 m: più lontano
 * diventano puntini. L'ordine alterna vicine e lontane, così anche poche bottiglie danno varietà;
 * i posti sono scelti perché non si coprano tra loro. Più lontane, un po' più grandi, per riconoscerle.
 */
export const POSTI_FLOTTIGLIA = Object.freeze([
  [4, 0.3], [6.5, 0.05], [3.2, 0.42], [9, 0.24], [5, -0.02], [12, 0.4], [3.6, 0],
  [7.5, 0.46], [14, 0.08], [5.6, 0.3], [10.5, -0.03], [16, 0.28], [4.6, 0.48], [8.2, 0.16],
  [13, 0.48], [6, 0.4], [11, 0.33], [3, 0.17], [15, -0.04],
].map(([d, f]) => Object.freeze({ x: -0.2 + d * f, z: 1.45 - d, scala: 1.15 + (d - 3) * 0.06 })));

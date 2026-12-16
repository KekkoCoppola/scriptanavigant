// La riva: dove finisce la sabbia e comincia il mare.
// La stessa formula serve alla sabbia (JS) e allo shader del mare (GLSL), così la schiuma segue la riva.
// riva = { lato: -1 | 1, fase }: lato è il verso della terra lungo x (-1: sabbia a sinistra del mare).

import { RIVA_X } from './gioco.js';

export const PENDENZA = 0.08; // la sabbia sale di 8 cm per metro
export const FONDO = -2.5; // il fondale non scende oltre

const ondulazione = (z, fase) => 0.7 * Math.sin(z * 0.23 + fase) + 0.35 * Math.sin(z * 0.61 + 1.3 + 2 * fase);

/** Distanza in metri dalla riva verso terra: positiva sulla sabbia, negativa in acqua. */
export function distanzaRiva(x, z, { lato, fase }) {
  return lato * (x - RIVA_X) + ondulazione(z, fase);
}

/** La x che, alla profondità z, sta a distanza s dalla riva (per piazzare gli oggetti). */
export function xPerDistanza(s, z, { lato, fase }) {
  return RIVA_X + (s - ondulazione(z, fase)) / lato;
}

const liscio = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Quanto restano alte le onde in quel punto: 1 al largo, 0,3 sulla riva, 1 senza riva (mare aperto).
 * È la stessa formula di smorzamento() nello shader del mare, così la bottiglia galleggia sull'acqua disegnata.
 */
export function smorzamentoOnde(x, z, riva) {
  if (!riva) return 1;
  return 1 - 0.7 * (1 - liscio(1, 16, -distanzaRiva(x, z, riva)));
}

function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Rumore liscio tra 0 e 1, deterministico. */
export function rumore(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz);
  const b = hash(ix + 1, iz);
  const c = hash(ix, iz + 1);
  const d = hash(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Quota della sabbia. Vicino all'acqua (distanza < 1 m) vale esattamente come sabbiaY nello shader. */
export function altezzaSabbia(x, z, riva) {
  const s = distanzaRiva(x, z, riva);
  let y = Math.max(PENDENZA * s, FONDO);
  y += 0.05 * (rumore(x * 0.8, z * 0.8) - 0.5) * liscio(1, 3, s); // piccole increspature
  y += liscio(6, 20, s) * (0.7 + 0.9 * rumore(x * 0.12, z * 0.12)); // dune verso l'interno
  return y;
}

/** GLSL di distanzaRiva e sabbiaY. Richiede le uniform uLato, uFase, uTerra (0: mare aperto). */
export function glslRiva() {
  return `
float distanzaRiva(vec2 p) {
  return uLato * (p.x - ${RIVA_X.toFixed(4)}) + 0.7 * sin(p.y * 0.23 + uFase) + 0.35 * sin(p.y * 0.61 + 1.3 + 2.0 * uFase);
}
float sabbiaY(vec2 p) {
  if (uTerra < 0.5) return -20.0;
  return max(${PENDENZA.toFixed(4)} * distanzaRiva(p), ${FONDO.toFixed(4)});
}
`;
}

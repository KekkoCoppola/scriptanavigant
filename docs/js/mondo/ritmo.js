// Ritmo di disegno: limita i fotogrammi al secondo e la densità dei pixel.

/** Vero se dall'ultimo fotogramma è passato abbastanza tempo per `fps`. */
export function deveDisegnare(ora, ultimo, fps) {
  return ora - ultimo >= 1000 / fps - 1;
}

/** Densità dei pixel usata dal renderer: al massimo 2, al massimo 1,5 se il telefono rallenta. */
export function limitaDensita(dpr, lento) {
  return Math.min(dpr, lento ? 1.5 : 2);
}

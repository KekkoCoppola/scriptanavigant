// Scena 3D: viaggio. Mare aperto, camera di lato ad altezza d'acqua: la bottiglia tappata galleggia e
// la corrente la porta da sinistra a destra, senza fine (30 fotogrammi al secondo). In sovrimpressione,
// discreta, la data di arrivo. All'arrivo main.js cambia scena da solo.
// contesto: arrivo (Date), errore (avviso testuale), mondo
// Il messaggio non è mai qui: durante il viaggio il database non lo concede.

import { DERIVA } from '../mondo/gioco.js';
import { testoArrivo } from '../scene/viaggio.js';

export const sulMondo = true;

export function monta(contenitore, contesto) {
  const mondo = contesto.mondo;
  const bottiglia = mondo.bottiglia;

  if (!bottiglia.galleggiante) {
    // chi riapre il link durante l'anno: la bottiglia è già in mare, tappata, distesa sull'acqua
    bottiglia.assetto('tappata');
    bottiglia.galleggia(true, { riva: null, deriva: [DERIVA, 0], subito: true });
  }
  mondo.vai('mare');
  mondo.inquadra('laterale');
  mondo.sfoca(false);
  mondo.fps(30);

  const titolo = document.createElement('h1');
  titolo.className = 'solo-lettori';
  titolo.textContent = 'La bottiglia è in viaggio';

  const avviso = document.createElement('p');
  avviso.className = 'avviso-mondo';
  avviso.setAttribute('role', 'alert');
  avviso.textContent = contesto.errore ?? '';
  avviso.hidden = !contesto.errore;

  const arrivo = document.createElement('p');
  arrivo.className = 'data-arrivo';
  arrivo.textContent = contesto.arrivo ? testoArrivo(contesto.arrivo) : '';

  contenitore.append(titolo, avviso, arrivo);

  // la bottiglia resta in mare anche dopo: la scena seguente la rimette a posto quando il velo copre
  return function smonta() {};
}

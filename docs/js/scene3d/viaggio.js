// Scena 3D: viaggio. Mare aperto, camera di lato ad altezza d'acqua: la bottiglia tappata galleggia e
// la corrente la porta da sinistra a destra, senza fine (30 fotogrammi al secondo). In sovrimpressione,
// discreta, la data di arrivo. All'arrivo main.js cambia scena da solo.
// Sullo sfondo le bottiglie degli altri in mare adesso, con un piccolo contatore in basso a sinistra.
// contesto: arrivo (Date), errore (avviso testuale), mondo,
//           inMare (Promise di { posti, totale } oppure null: registro illeggibile, si mostra solo la propria)
// Il messaggio non è mai qui: durante il viaggio il database non lo concede.

import { DERIVA } from '../mondo/gioco.js';
import { testoArrivo } from '../scene/viaggio.js';
import { creaFlottiglia } from '../mondo/flottiglia.js';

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
  avviso.className = 'avviso-mondo cartiglio';
  avviso.setAttribute('role', 'alert');
  avviso.textContent = contesto.errore ?? '';
  avviso.hidden = !contesto.errore;

  const arrivo = document.createElement('p');
  arrivo.className = 'data-arrivo cartiglio';
  arrivo.textContent = contesto.arrivo ? testoArrivo(contesto.arrivo) : '';

  contenitore.append(titolo, arrivo, avviso);

  const flottiglia = creaFlottiglia(mondo);
  let montata = true;
  Promise.resolve(contesto.inMare).then((mare) => {
    if (!montata || !mare) return;
    flottiglia.mostra(mare.posti);
    const contatore = document.createElement('p');
    contatore.className = 'contatore-mare cartiglio piccolo';
    contatore.textContent = `Bottiglie in mare: ${mare.totale}`;
    contenitore.append(contatore);
  }, () => {});

  // la bottiglia resta in mare anche dopo: la scena seguente la rimette a posto quando il velo copre
  return function smonta() {
    montata = false;
    flottiglia.distruggi();
  };
}

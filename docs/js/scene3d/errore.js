// Scena 3D: errore. Un pannello sopra il mare aperto, con gli stessi testi della scena semplice.
// contesto.errore.tipo: 'mancante' | 'non-valido' | 'rete' | 'servizio'; azioni.avanti(): riprova
import { TESTI } from '../scene/errore.js';

export const sulMondo = true;

export function monta(contenitore, contesto, azioni) {
  const mondo = contesto.mondo;
  mondo.vai('mare');
  mondo.inquadra('spiaggia');
  mondo.sfoca(false);
  mondo.fps(30);

  const info = TESTI[contesto.errore?.tipo] ?? TESTI.servizio;
  const pannello = document.createElement('section');
  pannello.className = 'pannello-mondo cartiglio';
  const titolo = document.createElement('h1');
  titolo.textContent = info.titolo;
  const testo = document.createElement('p');
  testo.textContent = info.testo;
  pannello.append(titolo, testo);
  if (info.riprova) {
    const riprova = document.createElement('button');
    riprova.type = 'button';
    riprova.textContent = 'Riprova';
    riprova.addEventListener('click', () => azioni.avanti());
    pannello.append(riprova);
  }
  contenitore.append(pannello);
  return function smonta() {};
}

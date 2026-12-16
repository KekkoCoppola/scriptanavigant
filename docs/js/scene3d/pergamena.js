// Scena 3D: la spiaggia con la bottiglia aperta infilata nella sabbia, in attesa del tocco.
// Tappa 1: toccando la bottiglia il mondo si sfoca e si apre il modulo della scena semplice.
// La raccolta, la pergamena da sfilare e srotolare arrivano nella tappa 2.
// contesto: viaggio, errore (avviso testuale), bozza; azioni: lancia, salvaBozza, avanti
import * as semplice from '../scene/pergamena.js';

export const sulMondo = true;

export function monta(contenitore, contesto, azioni) {
  const mondo = contesto.mondo;
  mondo.vai(contesto.viaggio > 0 ? 'arrivo' : 'partenza');
  mondo.bottiglia.assetto('aperta');
  mondo.inquadra('spiaggia');
  mondo.sfoca(false);
  mondo.fps(60);

  const titolo = document.createElement('h1');
  titolo.className = 'solo-lettori';
  titolo.textContent = contesto.viaggio > 0 ? 'Un nuovo messaggio' : 'Scrivi il tuo messaggio';

  const invito = document.createElement('div');
  invito.className = 'invito';
  invito.hidden = true;
  const frase = document.createElement('p');
  frase.textContent = 'Tocca la bottiglia';
  const prendi = document.createElement('button');
  prendi.type = 'button';
  prendi.textContent = 'Prendi la bottiglia';
  invito.append(frase, prendi);
  contenitore.append(titolo, invito);

  let smontaModulo = null;
  const timer = setTimeout(() => {
    invito.hidden = false;
    mondo.bottiglia.luccichio(true);
  }, 3000);

  function apri() {
    if (smontaModulo) return;
    clearTimeout(timer);
    mondo.bottiglia.luccichio(false);
    mondo.sfoca(true);
    invito.remove();
    const pannello = document.createElement('section');
    pannello.className = 'pannello-mondo';
    contenitore.append(pannello);
    smontaModulo = semplice.monta(pannello, contesto, azioni);
    pannello.querySelector('textarea')?.focus({ preventScroll: true });
  }

  // tocco vicino alla bottiglia (area generosa, pensata per le dita)
  function tocco(ev) {
    const p = mondo.inSchermo(mondo.bottiglia.centro());
    const raggio = Math.max(60, Math.min(window.innerWidth, window.innerHeight) * 0.12);
    if (p.davanti && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < raggio) apri();
  }
  mondo.canvas.addEventListener('pointerup', tocco);
  prendi.addEventListener('click', apri);

  // un avviso (es. "la bottiglia è già partita") va mostrato subito, col modulo aperto
  if (contesto.errore) apri();

  return function smonta() {
    clearTimeout(timer);
    mondo.canvas.removeEventListener('pointerup', tocco);
    smontaModulo?.();
    mondo.bottiglia.luccichio(false);
    mondo.sfoca(false);
  };
}

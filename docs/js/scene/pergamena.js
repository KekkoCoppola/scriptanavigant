// Scena segnaposto: pergamena. L'ospite scrive il messaggio e lancia la bottiglia.
// contesto: viaggio, errore (avviso testuale), bozza (testo salvato)
// azioni:   lancia(testo) -> Promise (rifiutata con Error leggibile), salvaBozza(testo), avanti()

const MASSIMO = 2000; // uguale a LUNGHEZZA_MASSIMA in stato.js e al limite delle regole
export const NOTA_PRIVACY = 'Il messaggio resta chiuso fino all\'arrivo. Chi ha organizzato la festa gestisce il database e tecnicamente può leggerlo.';

export function monta(contenitore, contesto, azioni) {
  const titolo = document.createElement('h1');
  titolo.textContent = contesto.viaggio > 0 ? 'Un nuovo messaggio' : 'Scrivi il tuo messaggio';

  const modulo = document.createElement('form');
  modulo.noValidate = true;

  const etichetta = document.createElement('label');
  etichetta.htmlFor = 'testo-messaggio';
  etichetta.textContent = 'Il tuo messaggio';

  const testo = document.createElement('textarea');
  testo.id = 'testo-messaggio';
  testo.maxLength = MASSIMO;
  testo.value = (contesto.bozza ?? '').slice(0, MASSIMO);
  testo.setAttribute('aria-describedby', 'contatore nota-privacy');

  const contatore = document.createElement('p');
  contatore.id = 'contatore';
  contatore.className = 'contatore';
  contatore.setAttribute('aria-live', 'polite');

  const avviso = document.createElement('p');
  avviso.className = 'errore';
  avviso.setAttribute('role', 'alert');
  avviso.textContent = contesto.errore ?? '';

  const lancia = document.createElement('button');
  lancia.type = 'submit';
  lancia.textContent = 'Lancia in mare';

  const nota = document.createElement('p');
  nota.id = 'nota-privacy';
  nota.className = 'nota';
  nota.textContent = NOTA_PRIVACY;

  modulo.append(etichetta, testo, contatore, avviso, lancia);

  if (contesto.viaggio > 0) {
    const indietro = document.createElement('button');
    indietro.type = 'button';
    indietro.className = 'secondario';
    indietro.textContent = 'Torna alla spiaggia';
    indietro.addEventListener('click', () => azioni.avanti());
    modulo.append(indietro);
  }

  contenitore.append(titolo, modulo, nota);

  let attivo = true;
  let invio = false;
  const aggiorna = () => {
    contatore.textContent = `${testo.value.length} / ${MASSIMO} caratteri`;
    lancia.disabled = invio || testo.value.trim() === '';
  };
  aggiorna();

  testo.addEventListener('input', () => {
    azioni.salvaBozza(testo.value);
    if (avviso.textContent) avviso.textContent = '';
    aggiorna();
  });

  modulo.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (invio) return;
    invio = true;
    testo.readOnly = true;
    lancia.textContent = 'Invio in corso…';
    aggiorna();
    try {
      await azioni.lancia(testo.value);
    } catch (e) {
      if (!attivo) return;
      avviso.textContent = e?.message || 'Invio non riuscito. Il testo è al sicuro: riprova.';
      invio = false;
      testo.readOnly = false;
      lancia.textContent = 'Lancia in mare';
      aggiorna();
      testo.focus();
    }
  });

  return function smonta() { attivo = false; };
}

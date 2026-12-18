// Scena segnaposto: pergamena. L'ospite scrive il messaggio e lancia la bottiglia.
// contesto: viaggio, errore (avviso testuale), bozza (testo salvato)
// azioni:   lancia(testo) -> Promise (rifiutata con Error leggibile), salvaBozza(testo), avanti()

const MASSIMO = 2000; // uguale a LUNGHEZZA_MASSIMA in stato.js e al limite delle regole
export const NOTA_PRIVACY = 'Il messaggio resta chiuso fino all\'arrivo. Solo tu conosci il contenuto e potrai rileggerlo all\'arrivo.';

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

  const azioniRiga = document.createElement('div');
  azioniRiga.className = 'azioni';
  azioniRiga.append(lancia);

  const sceltaDurata = creaSceltaDurata(contesto.durate ?? [], {
    scegli: (secondi) => invia(secondi),
    modifica: () => {
      sceltaDurata.nascondi();
      azioniRiga.hidden = false;
      testo.readOnly = false;
      testo.focus();
    },
  });

  modulo.append(etichetta, testo, contatore, avviso, azioniRiga, sceltaDurata.elemento);

  if (contesto.viaggio > 0) {
    const indietro = document.createElement('button');
    indietro.type = 'button';
    indietro.className = 'secondario';
    indietro.textContent = 'Torna alla spiaggia';
    indietro.addEventListener('click', () => azioni.avanti());
    azioniRiga.append(indietro);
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

  // "Lancia in mare" mostra prima la scelta di quando la bottiglia approda.
  modulo.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (invio || testo.value.trim() === '') return;
    testo.readOnly = true;
    azioniRiga.hidden = true;
    sceltaDurata.mostra();
  });

  async function invia(durataSecondi) {
    if (invio) return;
    invio = true;
    sceltaDurata.abilita(false);
    avviso.textContent = 'Invio in corso…';
    try {
      await azioni.lancia(testo.value, durataSecondi);
    } catch (e) {
      if (!attivo) return;
      avviso.textContent = e?.message || 'Invio non riuscito. Il testo è al sicuro: riprova.';
      invio = false;
      testo.readOnly = false;
      sceltaDurata.nascondi();
      azioniRiga.hidden = false;
      aggiorna();
      testo.focus();
    }
  }

  return function smonta() { attivo = false; };
}

const FORMATO_ARRIVO = { day: 'numeric', month: 'short', year: 'numeric' };

/**
 * Riga "Quando vuoi ritrovarla?": un pulsante per durata (etichetta + data d'arrivo)
 * e "‹ Modifica il messaggio". Usata dalla pergamena semplice e da quella 3D.
 * @param {{ secondi: number, etichetta: string, arrivo: Date }[]} durate
 * @param {{ scegli: (secondi: number) => void, modifica: () => void }} azioniScelta
 */
export function creaSceltaDurata(durate, { scegli, modifica }) {
  const elemento = document.createElement('div');
  elemento.className = 'scelta-durata';
  elemento.hidden = true;
  const domanda = document.createElement('p');
  domanda.className = 'domanda-durata';
  domanda.textContent = 'Quando vuoi ritrovarla?';
  const riga = document.createElement('div');
  riga.className = 'azioni durate';
  const pulsanti = durate.map((o) => {
    const b = document.createElement('button');
    b.type = 'button';
    const nome = document.createElement('span');
    nome.className = 'nome-durata';
    nome.textContent = o.etichetta;
    const data = document.createElement('span');
    data.className = 'arrivo-durata';
    data.textContent = o.arrivo.toLocaleDateString('it-IT', FORMATO_ARRIVO);
    b.append(nome, data);
    b.addEventListener('click', () => scegli(o.secondi));
    return b;
  });
  riga.append(...pulsanti);
  const torna = document.createElement('button');
  torna.type = 'button';
  torna.className = 'secondario modifica';
  torna.textContent = '‹ Modifica il messaggio';
  torna.addEventListener('click', () => modifica());
  elemento.append(domanda, riga, torna);

  const abilita = (si) => { for (const b of [...pulsanti, torna]) b.disabled = !si; };
  return {
    elemento,
    abilita,
    mostra() { abilita(true); elemento.hidden = false; pulsanti[0]?.focus({ preventScroll: true }); },
    nascondi() { elemento.hidden = true; },
  };
}

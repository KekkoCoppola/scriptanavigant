// Macchine a stati delle scene 3D: dicono solo in che fase si è e quali passaggi sono ammessi.
// La grafica e i salvataggi stanno nelle scene; qui niente DOM e niente WebGL, così si testa.

function crea(stato, passaggi) {
  return {
    get stato() {
      return stato;
    },
    /** Applica un evento; restituisce false se in questa fase non è ammesso (e lo stato non cambia). */
    invia(evento) {
      const dopo = passaggi[stato]?.[evento];
      if (!dopo) return false;
      stato = dopo;
      return true;
    },
  };
}

/**
 * Scena pergamena: attesa → inMano → sfilata → scrittura → salvataggio → salvato,
 * con ritorno a scrittura se il salvataggio fallisce.
 * Con viaggio > 0 (nuovo messaggio dalla spiaggia d'arrivo) la bottiglia è già in mano;
 * con un avviso da mostrare si parte direttamente dalla scrittura.
 */
export function flussoPergamena({ viaggio = 0, errore = null } = {}) {
  const inizio = errore ? 'scrittura' : viaggio > 0 ? 'inMano' : 'attesa';
  return crea(inizio, {
    attesa: { tocca: 'inMano' },
    inMano: { sfila: 'sfilata' },
    sfilata: { srotola: 'scrittura' },
    scrittura: { conferma: 'salvataggio' },
    salvataggio: { fallisce: 'scrittura', riesce: 'salvato' },
  });
}

/** Scena lancio: la pergamena entra, si tappa, si lancia, la bottiglia ammara. */
export function flussoLancio() {
  return crea('inserimento', {
    inserimento: { inserita: 'tappo' },
    tappo: { tappata: 'fionda' },
    fionda: { lanciata: 'volo' },
    volo: { ammarata: 'inMare' },
  });
}

/** Scena spiaggia d'arrivo: si prende la bottiglia, si stappa, la pergamena si srotola, si legge e si può richiudere o rileggere. */
export function flussoSpiaggia() {
  return crea('attesa', {
    attesa: { tocca: 'inMano' },
    inMano: { stappa: 'stappata' },
    stappata: { srotola: 'lettura' },
    lettura: { chiudi: 'chiusa' },
    chiusa: { rileggi: 'stappata' },
  });
}

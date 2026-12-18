// Modalità demo: dati finti per lavorare sulla grafica. Non legge e non scrive MAI su Firestore.
//
//   ?demo=pergamena               (&esito=errore per simulare un invio fallito)
//   ?demo=lancio
//   ?demo=viaggio&p=0.4           p = progresso da 0 a 1
//   ?demo=spiaggia                (&testo=... messaggio qualsiasi, &esito=errore precedenti mancanti)
//   ?demo=errore&tipo=rete        tipo: mancante | non-valido | rete | servizio

import { opzioniDurata } from './stato.js';

const ANNO_MS = 365 * 24 * 3600 * 1000;
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));

const MESSAGGIO = {
  numero: 2,
  testo: 'Caro dottore,\nche questo messaggio ti trovi felice come oggi.\nUn abbraccio!',
  creato: new Date(Date.now() - ANNO_MS - 3600_000),
};
const PRECEDENTI = [
  { numero: 1, testo: 'Il primo messaggio, scritto il giorno della festa.', creato: new Date(Date.now() - 2 * ANNO_MS) },
];

export function avvia(mostra, parametri) {
  const etichetta = document.createElement('div');
  etichetta.className = 'demo';
  etichetta.textContent = 'DEMO';
  document.body.append(etichetta);

  let bozza = '';
  if (parametri.has('testo')) MESSAGGIO.testo = parametri.get('testo');

  const pergamena = (viaggio = 0) => mostra('pergamena', { viaggio, bozza, durate: opzioniDurata(ANNO_MS / 1000, Date.now()) }, {
    salvaBozza: (t) => { bozza = t; },
    lancia: async () => {
      await attendi(800);
      if (parametri.get('esito') === 'errore') {
        throw new Error('Il servizio non risponde. Il testo è al sicuro: riprova tra poco.');
      }
      bozza = '';
      lancio(viaggio + 1);
    },
    avanti: () => spiaggia(),
  });

  const lancio = (viaggio = 1) => mostra('lancio', { viaggio }, { avanti: () => inViaggio(viaggio, 0) });

  // ?altre=N (0-19): N bottiglie degli altri sullo sfondo; ?altre=errore: registro illeggibile.
  const altreInMare = () => {
    if (!parametri.has('altre') || parametri.get('altre') === 'errore') return Promise.resolve(null);
    const n = Math.min(19, Math.max(0, Math.trunc(Number(parametri.get('altre'))) || 0));
    return Promise.resolve({ posti: Array.from({ length: n }, (_, i) => i), totale: n + 1 });
  };

  const inViaggio = (viaggio, p) => {
    const progresso = Math.min(0.999, Math.max(0, Number.isFinite(p) ? p : 0.4));
    const partenza = new Date(Date.now() - progresso * ANNO_MS);
    mostra('viaggio', { viaggio, partenza, arrivo: new Date(partenza.getTime() + ANNO_MS), progresso, inMare: altreInMare() });
  };

  const spiaggia = () => mostra('spiaggia', {
    viaggio: 2,
    partenza: new Date(Date.now() - ANNO_MS - 3600_000),
    arrivo: new Date(Date.now() - 3600_000),
    progresso: 1,
    messaggio: MESSAGGIO,
    precedenti: PRECEDENTI,
    errore: parametri.get('esito') === 'errore'
      ? 'Alcuni messaggi dei viaggi precedenti non sono stati caricati. Riprova più tardi.' : null,
  }, {
    apriMessaggio: async () => MESSAGGIO,
    nuovoMessaggio: () => pergamena(2),
  });

  const errore = (tipo) => mostra('errore', { errore: { tipo } }, { avanti: () => errore(tipo) });

  switch (parametri.get('demo')) {
    case 'pergamena': return pergamena(0);
    case 'lancio': return lancio(1);
    case 'viaggio': return inViaggio(1, Number.parseFloat(parametri.get('p')));
    case 'spiaggia': return spiaggia();
    case 'errore': return errore(parametri.get('tipo') ?? 'rete');
    default: return errore('non-valido');
  }
}

// Scena segnaposto: errore.
// contesto.errore.tipo: 'mancante' | 'non-valido' | 'rete' | 'servizio'
// azioni.avanti(): riprova (solo per rete e servizio)

export const TESTI = {
  'mancante': {
    titolo: 'Manca il codice della bottiglia',
    testo: 'Apri il link avvicinando il telefono al tag della bomboniera.',
    riprova: false,
  },
  'non-valido': {
    titolo: 'Bottiglia non trovata',
    testo: 'Il codice non corrisponde a nessuna bottiglia. Avvicina di nuovo il telefono al tag della bomboniera.',
    riprova: false,
  },
  'rete': {
    titolo: 'Nessuna connessione',
    testo: 'Il telefono non è connesso a internet. Controlla la connessione e riprova.',
    riprova: true,
  },
  'servizio': {
    titolo: 'Il servizio non risponde',
    testo: 'Al momento non è possibile raggiungere la bottiglia. Riprova tra qualche minuto.',
    riprova: true,
  },
};

export function monta(contenitore, contesto, azioni) {
  const info = TESTI[contesto.errore?.tipo] ?? TESTI.servizio;

  const titolo = document.createElement('h1');
  titolo.textContent = info.titolo;
  const testo = document.createElement('p');
  testo.textContent = info.testo;
  contenitore.append(titolo, testo);

  if (info.riprova) {
    const riprova = document.createElement('button');
    riprova.type = 'button';
    riprova.textContent = 'Riprova';
    riprova.addEventListener('click', () => azioni.avanti());
    contenitore.append(riprova);
  }

  return function smonta() {};
}

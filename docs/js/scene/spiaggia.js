// Scena segnaposto: spiaggia. La bottiglia è arrivata: si può rileggere il messaggio
// e lanciarne uno nuovo. Sotto, i messaggi dei viaggi precedenti.
// contesto: messaggio { numero, testo, creato }, precedenti [...], errore (avviso testuale)
// azioni:   apriMessaggio() -> Promise<messaggio>, nuovoMessaggio()

const formato = new Intl.DateTimeFormat('it-IT', { dateStyle: 'long' });

function blocco(m) {
  const testo = document.createElement('p');
  testo.className = 'messaggio';
  testo.textContent = m?.testo ?? '';
  return testo;
}

export function monta(contenitore, contesto, azioni) {
  let attivo = true;

  const titolo = document.createElement('h1');
  titolo.textContent = 'La bottiglia è arrivata a riva';

  const avviso = document.createElement('p');
  avviso.className = 'errore';
  avviso.setAttribute('role', 'alert');
  avviso.textContent = contesto.errore ?? '';

  const rileggi = document.createElement('button');
  rileggi.type = 'button';
  rileggi.textContent = 'Rileggi';
  rileggi.setAttribute('aria-expanded', 'false');
  rileggi.setAttribute('aria-controls', 'messaggio-arrivato');

  const nuovo = document.createElement('button');
  nuovo.type = 'button';
  nuovo.className = 'secondario';
  nuovo.textContent = 'Lancia un nuovo messaggio';
  nuovo.addEventListener('click', () => azioni.nuovoMessaggio());

  const zona = document.createElement('div');
  zona.id = 'messaggio-arrivato';
  zona.hidden = true;

  rileggi.addEventListener('click', async () => {
    if (!zona.hidden) {
      zona.hidden = true;
      rileggi.setAttribute('aria-expanded', 'false');
      return;
    }
    const m = await azioni.apriMessaggio();
    if (!attivo) return;
    const data = document.createElement('p');
    data.className = 'data';
    data.textContent = m?.creato ? `Scritto il ${formato.format(m.creato)}` : '';
    zona.replaceChildren(data, blocco(m));
    zona.hidden = false;
    rileggi.setAttribute('aria-expanded', 'true');
  });

  contenitore.append(titolo, avviso, rileggi, nuovo, zona);

  if (contesto.precedenti?.length) {
    const sezione = document.createElement('section');
    sezione.setAttribute('aria-labelledby', 'titolo-precedenti');
    const h2 = document.createElement('h2');
    h2.id = 'titolo-precedenti';
    h2.textContent = 'Messaggi dei viaggi precedenti';
    const lista = document.createElement('ol');
    lista.className = 'precedenti';
    for (const m of contesto.precedenti) {
      const voce = document.createElement('li');
      const data = document.createElement('p');
      data.className = 'data';
      data.textContent = `Viaggio ${m.numero}${m.creato ? `, scritto il ${formato.format(m.creato)}` : ''}`;
      voce.append(data, blocco(m));
      lista.append(voce);
    }
    sezione.append(h2, lista);
    contenitore.append(sezione);
  }

  return function smonta() { attivo = false; };
}

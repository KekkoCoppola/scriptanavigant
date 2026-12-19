// Scena segnaposto: viaggio. La bottiglia si sposta in base al progresso.
// contesto: progresso (0..1), partenza, arrivo, errore (avviso testuale)
// Il messaggio NON è mai presente qui: il database non lo concede durante il viaggio.

const formato = new Intl.DateTimeFormat('it-IT', { dateStyle: 'long', timeStyle: 'short' });

/** "Arriverà a riva il …", uguale nella scena semplice e in quella 3D. */
export const testoArrivo = (data) => {
  // spazi che non vanno a capo: "26 luglio 2027" resta intero sul cartiglio
  const quando = formato.format(data).replace(/^(\d+) (\S+) (\d+)/, '$1\u00a0$2\u00a0$3');
  return `Arriverà a riva il ${quando}.`;
};

export function monta(contenitore, contesto) {
  const titolo = document.createElement('h1');
  titolo.textContent = 'La bottiglia è in viaggio';

  const avviso = document.createElement('p');
  avviso.className = 'errore';
  avviso.setAttribute('role', 'alert');
  avviso.textContent = contesto.errore ?? '';

  const mare = document.createElement('div');
  mare.className = 'mare';
  mare.setAttribute('role', 'progressbar');
  mare.setAttribute('aria-label', 'Avanzamento del viaggio');
  mare.setAttribute('aria-valuemin', '0');
  mare.setAttribute('aria-valuemax', '100');

  const bottiglia = document.createElement('span');
  bottiglia.className = 'bottiglia';
  bottiglia.setAttribute('aria-hidden', 'true');
  bottiglia.textContent = '🍾';
  mare.append(bottiglia);

  const arrivo = document.createElement('p');
  arrivo.className = 'data';
  arrivo.textContent = contesto.arrivo ? testoArrivo(contesto.arrivo) : '';

  contenitore.append(titolo, avviso, mare, arrivo);

  const p0 = contesto.partenza?.getTime?.();
  const p1 = contesto.arrivo?.getTime?.();
  // In viaggio la bottiglia non tocca mai la riva: l'arrivo lo decide main.js cambiando scena.
  const calcola = () => (Number.isFinite(p0) && Number.isFinite(p1) && p1 > p0
    ? (Date.now() - p0) / (p1 - p0)
    : contesto.progresso);

  const aggiorna = () => {
    const p = Math.min(0.999, Math.max(0, calcola()));
    bottiglia.style.left = `${(p * 100).toFixed(2)}%`;
    mare.setAttribute('aria-valuenow', String(Math.floor(p * 100)));
  };
  aggiorna();
  const intervallo = setInterval(aggiorna, 1000);

  return function smonta() { clearInterval(intervallo); };
}

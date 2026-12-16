// Scena segnaposto: lancio. Parte solo dopo la conferma di scrittura del server.
// Tre passaggi a tempo, poi azioni.avanti().

const PASSAGGI = [
  'La pergamena si arrotola…',
  'La pergamena entra nella bottiglia…',
  'La bottiglia viene lanciata in mare!',
];

export function monta(contenitore, contesto, azioni) {
  const ridotto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const durata = ridotto ? 600 : 1400;

  const titolo = document.createElement('h1');
  titolo.textContent = 'Il messaggio è partito';
  const passo = document.createElement('p');
  passo.className = 'passaggio';
  passo.setAttribute('role', 'status');
  contenitore.append(titolo, passo);

  const timer = [];
  PASSAGGI.forEach((testo, i) => {
    timer.push(setTimeout(() => {
      passo.textContent = testo;
      passo.style.animation = 'none';
      void passo.offsetWidth; // riavvia l'animazione di comparsa
      passo.style.animation = '';
    }, i * durata));
  });
  timer.push(setTimeout(() => azioni.avanti(), PASSAGGI.length * durata));

  return function smonta() { timer.forEach(clearTimeout); };
}

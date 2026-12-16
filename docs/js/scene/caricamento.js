// Scena segnaposto: caricamento.
export function monta(contenitore) {
  const p = document.createElement('p');
  p.setAttribute('role', 'status');
  p.textContent = 'Caricamento…';
  contenitore.append(p);
  return function smonta() {};
}

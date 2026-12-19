// Scena 3D: caricamento. Il velo del mondo copre ancora tutto; qui solo il testo.
export const sulMondo = true;

export function monta(contenitore) {
  const p = document.createElement('p');
  p.setAttribute('role', 'status');
  p.className = 'avviso-mondo cartiglio';
  p.textContent = 'Caricamento…';
  contenitore.append(p);
  return function smonta() {};
}

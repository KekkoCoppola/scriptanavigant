// Gesti col dito (o col mouse) per i minigiochi, con i pointer events.

/** Un tocco: quasi fermo e breve. Altrimenti è un trascinamento. */
export function eTocco(dx, dy, durataMs) {
  return Math.hypot(dx, dy) < 12 && durataMs < 500;
}

/**
 * Segue un dito su `elemento`. muovi(dx, dy) a ogni spostamento, fine(dx, dy, tocco) al rilascio;
 * dx e dy sono in pixel dal punto di partenza. Restituisce la funzione che stacca tutto.
 */
export function trascina(elemento, { muovi = () => {}, fine = () => {} }) {
  let id = null;
  let x0 = 0;
  let y0 = 0;
  let t0 = 0;

  const giu = (ev) => {
    if (id !== null) return;
    id = ev.pointerId;
    x0 = ev.clientX;
    y0 = ev.clientY;
    t0 = performance.now();
    elemento.setPointerCapture?.(id);
  };
  const sposta = (ev) => {
    if (ev.pointerId !== id) return;
    muovi(ev.clientX - x0, ev.clientY - y0);
  };
  const su = (ev) => {
    if (ev.pointerId !== id) return;
    id = null;
    const dx = ev.clientX - x0;
    const dy = ev.clientY - y0;
    fine(dx, dy, eTocco(dx, dy, performance.now() - t0));
  };
  const annulla = (ev) => {
    if (ev.pointerId !== id) return;
    id = null;
    fine(0, 0, false);
  };

  elemento.addEventListener('pointerdown', giu);
  elemento.addEventListener('pointermove', sposta);
  elemento.addEventListener('pointerup', su);
  elemento.addEventListener('pointercancel', annulla);
  return function stacca() {
    elemento.removeEventListener('pointerdown', giu);
    elemento.removeEventListener('pointermove', sposta);
    elemento.removeEventListener('pointerup', su);
    elemento.removeEventListener('pointercancel', annulla);
  };
}

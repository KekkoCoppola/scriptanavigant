// Decide se il telefono può mostrare il mondo 3D. Altrimenti si usano le scene semplici.

/**
 * @param {Window} finestra
 * @returns {boolean} falso con "riduci movimento" attivo o senza WebGL2 (Three.js non usa più WebGL1).
 */
export function supportaMondo(finestra) {
  try {
    if (finestra.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    const canvas = finestra.document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2'));
  } catch {
    return false;
  }
}

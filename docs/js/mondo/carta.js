// Geometria della pergamena, senza WebGL: come si avvolge la carta e dove sta un riquadro
// dello schermo davanti alla camera.

/**
 * Un punto della carta a distanza s dal bordo fisso, quando ne sono srotolati `aperto` metri.
 * La parte srotolata è piatta; il resto si avvolge in una spirale che parte con raggio `raggio`
 * e si stringe piano, così i giri non si sovrappongono.
 * @returns {{ lungo: number, fuori: number }} lungo: lungo la carta; fuori: verso la camera
 */
export function piegaRotolo(s, aperto, raggio) {
  if (s <= aperto) return { lungo: s, fuori: 0 };
  const a = (s - aperto) / raggio;
  const r = raggio / (1 + 0.05 * a);
  return { lungo: aperto + r * Math.sin(a), fuori: raggio - r * Math.cos(a) };
}

/**
 * Converte un riquadro dello schermo (pixel CSS, come getBoundingClientRect) nel rettangolo che
 * lo copre esattamente su un piano a `distanza` metri davanti alla camera.
 * @returns {{ x: number, y: number, larghezza: number, altezza: number }} x, y: angolo in alto a sinistra
 */
export function rettangoloInCamera(rect, schermo, fovGradi, distanza) {
  const alto = 2 * distanza * Math.tan(((fovGradi / 2) * Math.PI) / 180);
  const largo = alto * (schermo.larghezza / schermo.altezza);
  const metroX = largo / schermo.larghezza;
  const metroY = alto / schermo.altezza;
  return {
    x: rect.left * metroX - largo / 2,
    y: alto / 2 - rect.top * metroY,
    larghezza: rect.width * metroX,
    altezza: rect.height * metroY,
  };
}

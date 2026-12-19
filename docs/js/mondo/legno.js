// Il legno dei tasti: venature tenui disegnate dal codice, come la carta della pergamena (foglio.js).
// Resta vicino al colore --legno di base.css, così la scritta chiara si legge ovunque sull'asse.

const LARGHEZZA = 512;
const ALTEZZA = 256;
const NODI = [{ x: 150, y: 92 }, { x: 388, y: 176 }];

function casuale(seme) {
  return () => {
    seme = (seme + 0x6d2b79f5) | 0;
    let t = Math.imul(seme ^ (seme >>> 15), 1 | seme);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Canvas 512x256 che si ripete senza giunte in orizzontale e in verticale. */
export function legnoCanvas() {
  const c = document.createElement('canvas');
  c.width = LARGHEZZA;
  c.height = ALTEZZA;
  const g = c.getContext('2d');
  const rng = casuale(11);

  g.fillStyle = '#6b3f1d';
  g.fillRect(0, 0, LARGHEZZA, ALTEZZA);

  for (let i = 0; i < 120; i++) {
    const y0 = rng() * ALTEZZA;
    const ampiezza = 1 + rng() * 4;
    const onde = 1 + Math.floor(rng() * 3); // numero intero di onde: i due lati combaciano
    const fase = rng() * Math.PI * 2;
    const chiara = rng() > 0.7;
    g.strokeStyle = chiara
      ? `rgba(168, 108, 58, ${0.08 + rng() * 0.14})`
      : `rgba(40, 19, 6, ${0.1 + rng() * 0.22})`;
    g.lineWidth = 0.6 + rng() * 2;
    // la stessa venatura anche sopra e sotto, per ripetersi in verticale
    for (const salto of [-ALTEZZA, 0, ALTEZZA]) {
      g.beginPath();
      for (let x = 0; x <= LARGHEZZA; x += 8) {
        let y = y0 + salto + ampiezza * Math.sin((x / LARGHEZZA) * Math.PI * 2 * onde + fase);
        // le venature girano attorno ai nodi
        for (const n of NODI) {
          const d = y0 + salto - n.y;
          y += Math.sign(d || 1) * 13 * Math.exp(-(((x - n.x) / 34) ** 2)) * Math.exp(-Math.abs(d) / 20);
        }
        if (x === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
  }

  for (const n of NODI) {
    const ombra = g.createRadialGradient(n.x, n.y, 1, n.x, n.y, 12);
    ombra.addColorStop(0, 'rgba(34, 15, 4, 0.7)');
    ombra.addColorStop(1, 'rgba(34, 15, 4, 0)');
    g.fillStyle = ombra;
    g.fillRect(n.x - 12, n.y - 12, 24, 24);
  }
  return c;
}

// Le ore che passano: mescola due luci del mondo (colori sRGB, numeri, nebbia, direzione del sole)
// e scorre una sequenza di luci, dal cielo di partenza a quello d'arrivo. Funzioni pure, senza Three.js.

const limita = (p) => Math.min(1, Math.max(0, p));

/** '#rrggbb' a metà strada (p da 0 a 1) tra due colori, interpolando i canali sRGB. */
export function mescolaColore(a, b, p) {
  const ca = parseInt(a.slice(1), 16);
  const cb = parseInt(b.slice(1), 16);
  let esito = 0;
  for (const spostamento of [16, 8, 0]) {
    const x = (ca >> spostamento) & 255;
    const y = (cb >> spostamento) & 255;
    esito |= Math.round(x + (y - x) * p) << spostamento;
  }
  return `#${esito.toString(16).padStart(6, '0')}`;
}

/**
 * Luce intermedia tra a e b. Le chiavi presenti in una sola delle due valgono 0 nell'altra (es. stelle).
 * soleDir: interpolazione normalizzata, sempre di lunghezza 1.
 */
export function mescolaLuce(a, b, p) {
  const esito = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[k] ?? 0;
    const y = b[k] ?? 0;
    if (typeof x === 'string') esito[k] = mescolaColore(x, y, p);
    else if (Array.isArray(x)) esito[k] = x.map((v, i) => v + (y[i] - v) * p);
    else if (typeof x === 'number') esito[k] = x + (y - x) * p;
    else {
      const v = { x: x.x + (y.x - x.x) * p, y: x.y + (y.y - x.y) * p, z: x.z + (y.z - x.z) * p };
      const l = Math.hypot(v.x, v.y, v.z) || 1;
      esito[k] = { x: v.x / l, y: v.y / l, z: v.z / l };
    }
  }
  return esito;
}

/** La luce al punto p (0–1) di una sequenza di luci a passo uguale; p = 1 è esattamente l'ultima. */
export function campionaOre(sequenza, p) {
  const n = sequenza.length - 1;
  if (n <= 0) return mescolaLuce(sequenza[0], sequenza[0], 0);
  const q = limita(p) * n;
  const i = Math.min(n - 1, Math.floor(q));
  return mescolaLuce(sequenza[i], sequenza[i + 1], q - i);
}

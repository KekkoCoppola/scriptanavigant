// Le onde del mare: la stessa formula serve allo shader (mare.js) e al galleggiamento della bottiglia.
// Somma di sinusoidi: h = Σ ampiezza · sin(k · (direzione · (x, z)) − ω · t + fase).

export const ONDE = Object.freeze([
  { ampiezza: 0.12, lunghezza: 9.0, velocita: 1.3, direzione: [0.9, 0.44], fase: 0.0 },
  { ampiezza: 0.07, lunghezza: 5.3, velocita: 1.0, direzione: [0.6, -0.8], fase: 1.7 },
  { ampiezza: 0.04, lunghezza: 2.9, velocita: 0.8, direzione: [-0.3, 0.95], fase: 4.1 },
  { ampiezza: 0.025, lunghezza: 1.6, velocita: 0.6, direzione: [0.98, -0.2], fase: 2.3 },
]);

/** Altezza del mare nel punto (x, z) al tempo t (secondi). */
export function altezzaOnda(x, z, t) {
  let h = 0;
  for (const o of ONDE) {
    const k = (2 * Math.PI) / o.lunghezza;
    const [dx, dz] = o.direzione;
    h += o.ampiezza * Math.sin(k * (dx * x + dz * z) - k * o.velocita * t + o.fase);
  }
  return h;
}

/** Codice GLSL equivalente ad altezzaOnda, da includere nello shader del mare. */
export function glslOnde() {
  const termini = ONDE.map((o) => {
    const k = ((2 * Math.PI) / o.lunghezza).toFixed(6);
    const [dx, dz] = o.direzione.map((v) => v.toFixed(6));
    return `${o.ampiezza.toFixed(6)} * sin(${k} * (${dx} * p.x + ${dz} * p.y) - ${k} * ${o.velocita.toFixed(6)} * t + ${o.fase.toFixed(6)})`;
  });
  return `float altezzaOnda(vec2 p, float t) {\n  return ${termini.join('\n       + ')};\n}\n`;
}

/** GLSL: normale della superficie dalle derivate esatte delle stesse onde; `scala` le smorza vicino a riva. */
export function glslNormaleOnde() {
  const f = (v) => v.toFixed(6);
  const righe = ONDE.map((o) => {
    const k = (2 * Math.PI) / o.lunghezza;
    const [dx, dz] = o.direzione;
    return `  a = ${f(k)} * (${f(dx)} * p.x + ${f(dz)} * p.y) - ${f(k)} * ${f(o.velocita)} * t + ${f(o.fase)};\n`
      + `  g += ${f(o.ampiezza * k)} * cos(a) * vec2(${f(dx)}, ${f(dz)});`;
  });
  return `vec3 normaleOnde(vec2 p, float t, float scala) {\n  vec2 g = vec2(0.0);\n  float a;\n${righe.join('\n')}\n`
    + '  g *= scala;\n  return normalize(vec3(-g.x, 1.0, -g.y));\n}\n';
}

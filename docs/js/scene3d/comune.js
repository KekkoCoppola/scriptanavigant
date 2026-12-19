// Pezzi in comune tra le scene 3D: animazioni legate ai fotogrammi, srotolamento pergamena,
// segni guida minimali dopo 2 s di inattività e gesti direzionali 1:1 col dito.

import { rettangoloInCamera } from '../mondo/carta.js';
import { RAGGIO_PERGAMENA, LUNGHEZZA_PERGAMENA } from '../mondo/bottiglia.js';

export const DISTANZA_FOGLIO = 0.36; // metri tra la camera e il foglio 3D
export const RAGGIO_ROTOLO = 0.022; // raggio del rotolo davanti alla camera, alla stessa scala
export const liscio = (p) => p * p * (3 - 2 * p);

/**
 * anima(durata, passo): chiama passo(p) a ogni fotogramma con p da 0 a 1 e si risolve alla fine.
 * Ogni animazione si registra in `stacchi`, così la scena la ferma quando viene smontata.
 */
export function creaAnimatore(mondo, stacchi) {
  return function anima(durata, passo) {
    return new Promise((risolvi) => {
      const inizio = performance.now();
      const stacca = mondo.ogniFotogramma(() => {
        const p = Math.min(1, (performance.now() - inizio) / durata);
        passo(p);
        if (p >= 1) {
          stacca();
          risolvi();
        }
      });
      stacchi.push(stacca);
    });
  };
}

/** Pixel CSS corrispondenti a `metri` alla distanza della bottiglia in mano (~0,55 m). */
export function pixelPerDistanzaInMano(mondo, metri) {
  const alto = 2 * 0.55 * Math.tan(((mondo.camera.fov / 2) * Math.PI) / 180);
  const px = (metri / alto) * window.innerHeight;
  return Math.max(96, Math.min(window.innerHeight * 0.42, px));
}

/** Il rettangolo del foglio HTML `elemento`, nello spazio della camera alla distanza del foglio 3D. */
export function rettangoloFoglio(mondo, elemento) {
  const r = elemento.getBoundingClientRect();
  const schermo = { larghezza: mondo.canvas.clientWidth, altezza: mondo.canvas.clientHeight };
  return rettangoloInCamera(r, schermo, mondo.camera.fov, DISTANZA_FOGLIO);
}

/**
 * Il rotolo già sfilato dalla bottiglia vola, in orizzontale, sul bordo alto del foglio mentre la
 * bottiglia scende fuori vista; poi diventa il foglio 3D e si srotola verso il basso.
 * vivo(): falso se nel frattempo la scena è stata smontata. Restituisce true se è arrivato in fondo.
 */
export async function srotolaVersoFoglio({ mondo, rettangolo, foglio3d, anima, vivo }) {
  const bottiglia = mondo.bottiglia;
  const rotolo = bottiglia.pergamena;
  const r = rettangolo;
  mondo.camera.attach(rotolo);
  const daPos = rotolo.position.clone();
  const daQuat = rotolo.quaternion.clone();
  const daScala = rotolo.scale.clone();
  const aPos = daPos.clone().set(r.x + r.larghezza / 2, r.y, -DISTANZA_FOGLIO + RAGGIO_ROTOLO);
  const aQuat = daQuat.clone().set(0, 0, -Math.SQRT1_2, Math.SQRT1_2); // asse lungo x
  const aScala = daScala.clone().set(
    RAGGIO_ROTOLO / RAGGIO_PERGAMENA, r.larghezza / LUNGHEZZA_PERGAMENA, RAGGIO_ROTOLO / RAGGIO_PERGAMENA,
  );
  await anima(650, (p) => {
    const e = liscio(p);
    rotolo.position.lerpVectors(daPos, aPos, e);
    rotolo.quaternion.slerpQuaternions(daQuat, aQuat, e);
    rotolo.scale.lerpVectors(daScala, aScala, e);
    bottiglia.mano.giu = e; // la bottiglia scende fuori vista
  });
  if (!vivo()) return false;

  rotolo.visible = false;
  foglio3d.imposta(r, DISTANZA_FOGLIO, RAGGIO_ROTOLO);
  foglio3d.apri(0);
  foglio3d.mesh.visible = true;
  mondo.audio?.apriPergamena();
  await anima(950, (p) => foglio3d.apri(liscio(p)));
  return vivo();
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function creaSvgFreccia(verso) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 36 88');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('freccia-snella', verso === 'su' ? 'su' : 'giu');

  const stelo = document.createElementNS(SVG_NS, 'line');
  stelo.setAttribute('x1', '18');
  stelo.setAttribute('x2', '18');
  stelo.setAttribute('y1', verso === 'su' ? '74' : '14');
  stelo.setAttribute('y2', verso === 'su' ? '14' : '74');

  const punta = document.createElementNS(SVG_NS, 'path');
  punta.setAttribute('d', verso === 'su' ? 'M10 23 L18 13 L26 23' : 'M10 65 L18 75 L26 65');

  const punto = document.createElementNS(SVG_NS, 'circle');
  punto.setAttribute('cx', '18');
  punto.setAttribute('cy', verso === 'su' ? '68' : '20');
  punto.setAttribute('r', '2.3');
  punto.classList.add('punto-guida');

  svg.append(stelo, punta, punto);
  return svg;
}

function creaSvgTocco() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 56 56');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('segno-tocco');

  const onda = document.createElementNS(SVG_NS, 'circle');
  onda.setAttribute('cx', '28');
  onda.setAttribute('cy', '28');
  onda.setAttribute('r', '15');
  onda.classList.add('onda-tocco');

  const centro = document.createElementNS(SVG_NS, 'circle');
  centro.setAttribute('cx', '28');
  centro.setAttribute('cy', '28');
  centro.setAttribute('r', '5');
  centro.classList.add('centro-tocco');

  svg.append(onda, centro);
  return svg;
}

/**
 * Testo guida + segno grafico minimale (freccia snella o anello tocco) che appare dopo 2 s di fermo.
 * Nessun pulsante d'azione: la guida indica la gesture diretta.
 */
export function creaGuidaGesto(contenitore) {
  const barra = document.createElement('div');
  barra.className = 'invito';
  barra.hidden = true;
  const testo = document.createElement('p');
  testo.className = 'cartiglio';
  barra.append(testo);

  const segno = document.createElement('div');
  segno.className = 'segno-guida';
  segno.setAttribute('aria-hidden', 'true');
  segno.hidden = true;

  contenitore.append(barra, segno);

  let timer = 0;
  let attivo = false;
  let attesaCorrente = 2000;

  function programma() {
    clearTimeout(timer);
    if (!attivo) return;
    timer = setTimeout(() => {
      if (attivo) segno.classList.add('visibile');
    }, attesaCorrente);
  }

  function posiziona(x = null, y = null, angoloRad = 0) {
    if (x === null || y === null) {
      segno.style.left = '';
      segno.style.top = '';
      segno.classList.remove('su-punto');
    } else {
      segno.style.left = `${x}px`;
      segno.style.top = `${y}px`;
      segno.classList.add('su-punto');
    }
    segno.style.transform = angoloRad
      ? `translate(-50%, -50%) rotate(${angoloRad.toFixed(3)}rad)`
      : 'translate(-50%, -50%)';
  }

  return {
    barra,
    /** Mostra il testo guida e prepara il segno ('su' | 'giu' | 'tocco') dopo `attesaMs`. */
    mostra(frase, tipo, { attesaMs = 2000, x = null, y = null, angoloRad = 0 } = {}) {
      attivo = true;
      attesaCorrente = attesaMs;
      testo.textContent = frase;
      barra.hidden = false;
      segno.classList.remove('visibile');
      segno.hidden = false;
      segno.replaceChildren(tipo === 'tocco' ? creaSvgTocco() : creaSvgFreccia(tipo));
      posiziona(x, y, angoloRad);
      programma();
    },
    posiziona,
    /** Nasconde il segno mentre l'utente sta toccando o trascinando. */
    pausa() {
      clearTimeout(timer);
      segno.classList.remove('visibile');
    },
    /** Riavvia il conto dei 2 secondi se l'utente lascia prima di completare. */
    riprendi() {
      if (attivo) programma();
    },
    nascondi() {
      attivo = false;
      clearTimeout(timer);
      barra.hidden = true;
      segno.hidden = true;
      segno.classList.remove('visibile');
    },
    distruggi() {
      attivo = false;
      clearTimeout(timer);
      barra.remove();
      segno.remove();
    },
  };
}

/**
 * Trascinamento stretto lungo un singolo asse verticale (`verso`: -1 su, +1 giù).
 * Ignora altri versi o scorrimenti orizzontali; segue 1:1 il dito su `distanzaPx`;
 * al raggiungimento di >= 0.96 completa subito; al rilascio anticipato ritorna a 0.
 */
export function trascinaDirezione(elemento, {
  verso,
  distanzaPx,
  aptica = null,
  guida = null,
  suProgresso,
  suCompleta,
  suRitorno,
}) {
  let id = null;
  let x0 = 0;
  let y0 = 0;
  let p = 0;
  let finito = false;

  const giu = (ev) => {
    if (finito || id !== null) return;
    id = ev.pointerId;
    x0 = ev.clientX;
    y0 = ev.clientY;
    p = 0;
    aptica?.reimpostaScorre(0);
    guida?.pausa();
    elemento.setPointerCapture?.(id);
  };

  const sposta = (ev) => {
    if (finito || ev.pointerId !== id) return;
    const dx = ev.clientX - x0;
    const dy = ev.clientY - y0;
    const lungo = dy * verso;
    // non valgono movimenti nell'altro verso o prevalentemente orizzontali
    if (lungo <= 0 || lungo < Math.abs(dx) * 0.72) {
      if (p !== 0) {
        p = 0;
        suProgresso(0);
      }
      return;
    }
    const dist = typeof distanzaPx === 'function' ? distanzaPx() : distanzaPx;
    p = Math.min(1, lungo / Math.max(40, dist));
    suProgresso(p);
    aptica?.scorre(p);
    if (p >= 0.96) {
      finito = true;
      id = null;
      suCompleta();
    }
  };

  const fine = (ev) => {
    if (finito || ev.pointerId !== id) return;
    id = null;
    const da = p;
    p = 0;
    if (da > 0.01) aptica?.ritorno();
    suRitorno(da);
    guida?.riprendi();
  };

  elemento.addEventListener('pointerdown', giu);
  elemento.addEventListener('pointermove', sposta);
  elemento.addEventListener('pointerup', fine);
  elemento.addEventListener('pointercancel', fine);

  return function stacca() {
    finito = true;
    elemento.removeEventListener('pointerdown', giu);
    elemento.removeEventListener('pointermove', sposta);
    elemento.removeEventListener('pointerup', fine);
    elemento.removeEventListener('pointercancel', fine);
  };
}

/** Semplice tocco (pointerdown + pointerup breve e fermo) su `elemento`. */
export function suToccoSemplice(elemento, { guida = null, suTap }) {
  let id = null;
  let x0 = 0;
  let y0 = 0;
  let t0 = 0;
  let fatto = false;

  const giu = (ev) => {
    if (fatto || id !== null) return;
    id = ev.pointerId;
    x0 = ev.clientX;
    y0 = ev.clientY;
    t0 = performance.now();
    guida?.pausa();
  };
  const su = (ev) => {
    if (fatto || ev.pointerId !== id) return;
    id = null;
    if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 18 && performance.now() - t0 < 600) {
      fatto = true;
      suTap(ev);
    } else {
      guida?.riprendi();
    }
  };
  const annulla = (ev) => {
    if (ev.pointerId === id) {
      id = null;
      guida?.riprendi();
    }
  };

  elemento.addEventListener('pointerdown', giu);
  elemento.addEventListener('pointerup', su);
  elemento.addEventListener('pointercancel', annulla);
  return function stacca() {
    fatto = true;
    elemento.removeEventListener('pointerdown', giu);
    elemento.removeEventListener('pointerup', su);
    elemento.removeEventListener('pointercancel', annulla);
  };
}

// Pezzi in comune tra le scene 3D: animazioni legate ai fotogrammi e il rotolo che esce dalla
// bottiglia, vola davanti alla camera e si srotola nel foglio (per scrivere o per leggere).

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
  await anima(950, (p) => foglio3d.apri(liscio(p)));
  return vivo();
}

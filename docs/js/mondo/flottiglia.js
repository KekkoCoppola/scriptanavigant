// Bottiglie degli altri sullo sfondo del viaggio: copie della bottiglia vera (stesso vetro, stessa
// pergamena, stesso tappo), che condividono geometrie e materiali con lei, quindi niente memoria in più.
// Dalle copie si tolgono i dettagli che da lontano non si vedono (spago, bordi della carta, luccichio):
// restano 4 chiamate di disegno per bottiglia.
// I posti sono fissi rispetto alla propria bottiglia (POSTI_FLOTTIGLIA): vanno con lei nella corrente,
// e ognuna dondola sulle onde vere del mare nella sua posizione.

import * as THREE from '../../vendor/three.js';
import { galleggiamento, POSTI_FLOTTIGLIA } from './gioco.js';

const MEZZO = 0.15; // centro della bottiglia sull'asse: ruota attorno a questo punto (come la vera)
const DISTESA = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -(Math.PI / 2 - 0.14)));
const SU = new THREE.Vector3(0, 1, 0);

/** Copia del corpo della bottiglia vera (vetro, pergamena, tappo) senza i dettagli minuti. */
function modelloDa(corpo) {
  const m = corpo.clone(true); // geometrie e materiali condivisi
  m.position.set(0, 0, 0);
  m.quaternion.identity();
  m.scale.set(1, 1, 1);
  const via = [];
  m.traverse((o) => {
    o.layers.set(0); // sfondo: niente strato della bottiglia in primo piano
    o.castShadow = false;
    o.receiveShadow = false;
    if (o.isMesh && (o.material.blending === THREE.AdditiveBlending || /Torus|Sphere/.test(o.geometry.type))) via.push(o);
  });
  for (const o of via) o.removeFromParent();
  return m;
}

/**
 * @param {{ scena: THREE.Scene, bottiglia: { gruppo: THREE.Object3D, corpo: THREE.Object3D }, ogniFotogramma: Function }} mondo
 * @returns {{ mostra(posti: number[]): void, distruggi(): void }}
 */
export function creaFlottiglia(mondo) {
  const modello = modelloDa(mondo.bottiglia.corpo);
  const gruppo = new THREE.Group();
  const bottiglie = POSTI_FLOTTIGLIA.map((p, i) => {
    const b = i === 0 ? modello : modello.clone(true);
    b.visible = false;
    b.scale.setScalar(p.scala);
    gruppo.add(b);
    return b;
  });
  mondo.scena.add(gruppo);

  let attivi = [];
  const q = new THREE.Quaternion();
  const qOnda = new THREE.Quaternion();
  const qGiro = new THREE.Quaternion();
  const normale = new THREE.Vector3();
  const centro = new THREE.Vector3();

  const togli = mondo.ogniFotogramma((t) => {
    const b = mondo.bottiglia.gruppo.position;
    for (const indice of attivi) {
      const p = POSTI_FLOTTIGLIA[indice];
      const copia = bottiglie[indice];
      // piccola deriva propria, lenta, così non sembrano incollate alla nostra
      const x = b.x + p.x + 0.12 * Math.sin(t * 0.07 + indice * 1.7);
      const z = b.z + p.z;
      const g = galleggiamento(x, z, t, null);
      normale.set(-g.pendenzaX, 1, -g.pendenzaZ).normalize();
      qOnda.setFromUnitVectors(SU, normale);
      qGiro.setFromAxisAngle(SU, indice * 0.9 + 0.2 * Math.sin(t * 0.3 + indice));
      q.copy(qOnda).multiply(qGiro).multiply(DISTESA);
      // stessa linea di galleggiamento della propria bottiglia (+1,4 cm sull'onda)
      centro.set(x, g.y + 0.014 * p.scala, z);
      copia.quaternion.copy(q);
      copia.position.set(0, -MEZZO * p.scala, 0).applyQuaternion(q).add(centro);
    }
  });

  return {
    mostra(posti) {
      attivi = [...new Set(posti)].filter((p) => Number.isInteger(p) && p >= 0 && p < bottiglie.length);
      bottiglie.forEach((b, i) => { b.visible = attivi.includes(i); });
    },
    distruggi() {
      togli();
      attivi = [];
      // geometrie e materiali sono della bottiglia vera: si toglie solo dalla scena
      mondo.scena.remove(gruppo);
    },
  };
}

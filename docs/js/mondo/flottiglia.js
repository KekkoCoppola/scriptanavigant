// Bottiglie degli altri sullo sfondo del viaggio. Modello leggero e istanziato: tre InstancedMesh
// (pergamena, tappo, vetro) per tutte le bottiglie, cioè tre chiamate di disegno in tutto.
// I posti sono fissi rispetto alla propria bottiglia (POSTI_FLOTTIGLIA): vanno con lei nella corrente,
// e ognuna dondola sulle onde vere del mare nella sua posizione.

import * as THREE from '../../vendor/three.js';
import { galleggiamento, POSTI_FLOTTIGLIA } from './gioco.js';

// Profilo semplificato della bottiglia vera (raggio, altezza in metri): da lontano basta.
const PROFILO = [
  [0.0, 0.012], [0.04, 0.004], [0.0475, 0.02], [0.0475, 0.162], [0.045, 0.184],
  [0.0235, 0.228], [0.0145, 0.25], [0.0145, 0.289], [0.0178, 0.3], [0.0138, 0.304],
];
const MEZZO = 0.15; // centro della bottiglia sull'asse: ruota attorno a questo punto
const DISTESA = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -(Math.PI / 2 - 0.14)));
const SU = new THREE.Vector3(0, 1, 0);

/**
 * @param {{ scena: THREE.Scene, bottiglia: { gruppo: THREE.Object3D }, ogniFotogramma: Function }} mondo
 * @returns {{ mostra(posti: number[]): void, distruggi(): void }}
 */
export function creaFlottiglia(mondo) {
  const n = POSTI_FLOTTIGLIA.length;

  const geoVetro = new THREE.LatheGeometry(PROFILO.map(([r, y]) => new THREE.Vector2(r, y)), 12);
  const geoTappo = new THREE.CylinderGeometry(0.0175, 0.0145, 0.04, 8).translate(0, 0.302, 0);
  const geoCarta = new THREE.CylinderGeometry(0.0108, 0.0108, 0.15, 8).translate(0, 0.1, 0);
  const matVetro = new THREE.MeshStandardMaterial({
    // vetro acquamarina scuro e quasi opaco: chiaro e trasparente sparirebbe sul mare chiaro dell'orizzonte
    color: 0x3f9488, emissive: 0x0b2a28, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.88, depthWrite: false,
  });
  const matTappo = new THREE.MeshStandardMaterial({ color: 0xb88553, roughness: 0.9 });
  const matCarta = new THREE.MeshStandardMaterial({ color: 0xf3e6c4, roughness: 0.85 });

  const istanze = [[geoCarta, matCarta], [geoTappo, matTappo], [geoVetro, matVetro]].map(([g, m]) => {
    const im = new THREE.InstancedMesh(g, m, n);
    im.count = 0;
    im.frustumCulled = false; // le posizioni cambiano ogni fotogramma: il volume di partenza non vale
    return im;
  });
  istanze[2].renderOrder = 1; // il vetro trasparente dopo il contenuto
  const gruppo = new THREE.Group();
  gruppo.add(...istanze);
  mondo.scena.add(gruppo);

  let attivi = [];
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const qOnda = new THREE.Quaternion();
  const qGiro = new THREE.Quaternion();
  const normale = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const centro = new THREE.Vector3();
  const scala = new THREE.Vector3();

  const togli = mondo.ogniFotogramma((t) => {
    if (!attivi.length) return;
    const b = mondo.bottiglia.gruppo.position;
    attivi.forEach((indice, k) => {
      const p = POSTI_FLOTTIGLIA[indice];
      // piccola deriva propria, lenta, così non sembrano incollate alla nostra
      const x = b.x + p.x + 0.12 * Math.sin(t * 0.07 + indice * 1.7);
      const z = b.z + p.z;
      const g = galleggiamento(x, z, t, null);
      normale.set(-g.pendenzaX, 1, -g.pendenzaZ).normalize();
      qOnda.setFromUnitVectors(SU, normale);
      qGiro.setFromAxisAngle(SU, indice * 0.9 + 0.2 * Math.sin(t * 0.3 + indice));
      q.copy(qOnda).multiply(qGiro).multiply(DISTESA);
      // più in alto della propria (0,014): da lontano il mare copre il vetro e resterebbe solo il tappo
      centro.set(x, g.y + 0.06 * p.scala, z);
      pos.set(0, -MEZZO * p.scala, 0).applyQuaternion(q).add(centro);
      scala.setScalar(p.scala);
      m4.compose(pos, q, scala);
      for (const im of istanze) im.setMatrixAt(k, m4);
    });
    for (const im of istanze) im.instanceMatrix.needsUpdate = true;
  });

  return {
    mostra(posti) {
      attivi = [...new Set(posti)].filter((p) => Number.isInteger(p) && p >= 0 && p < n);
      for (const im of istanze) im.count = attivi.length;
    },
    distruggi() {
      togli();
      attivi = [];
      mondo.scena.remove(gruppo);
      for (const im of istanze) im.dispose();
      for (const x of [geoVetro, geoTappo, geoCarta, matVetro, matTappo, matCarta]) x.dispose();
    },
  };
}

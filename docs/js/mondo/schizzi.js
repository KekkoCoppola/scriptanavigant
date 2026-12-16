// Lo schizzo d'acqua quando la bottiglia cade in mare: un anello di schiuma che si allarga e qualche goccia.

import * as THREE from '../../vendor/three.js';

const GOCCE = 16;
const DURATA = 1.4; // secondi
const GRAVITA = 9.8;

function texturaAnello() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,0)');
  r.addColorStop(0.62, 'rgba(255,255,255,0.15)');
  r.addColorStop(0.8, 'rgba(255,255,255,0.95)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function creaSchizzi(scena) {
  const gruppo = new THREE.Group();
  gruppo.visible = false;
  scena.add(gruppo);

  const anello = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: texturaAnello(), transparent: true, depthWrite: false }),
  );
  anello.renderOrder = 1;
  gruppo.add(anello);

  const geoGoccia = new THREE.SphereGeometry(0.045, 6, 4);
  const materialeGoccia = new THREE.MeshBasicMaterial({ color: '#f4fbff', transparent: true });
  const gocce = Array.from({ length: GOCCE }, () => {
    const m = new THREE.Mesh(geoGoccia, materialeGoccia);
    gruppo.add(m);
    return { mesh: m, v: new THREE.Vector3() };
  });

  let eta = DURATA;

  return {
    /** Fa partire lo schizzo nel punto `posizione` (sulla superficie del mare). */
    lancia(posizione) {
      gruppo.position.copy(posizione);
      gruppo.visible = true;
      eta = 0;
      gocce.forEach((g, i) => {
        const a = (i / GOCCE) * Math.PI * 2 + Math.random() * 0.4;
        const fuori = 0.6 + Math.random() * 0.9;
        g.v.set(Math.cos(a) * fuori, 2.4 + Math.random() * 1.8, Math.sin(a) * fuori);
        g.mesh.position.set(0, 0.02, 0);
        g.mesh.visible = true;
      });
    },
    aggiorna(dt) {
      if (eta >= DURATA) return;
      eta = Math.min(DURATA, eta + dt);
      const p = eta / DURATA;
      anello.scale.setScalar(0.35 + 2.6 * (1 - (1 - p) * (1 - p)));
      anello.material.opacity = 0.85 * (1 - p);
      materialeGoccia.opacity = Math.max(0, 1 - p * 1.3);
      for (const g of gocce) {
        if (!g.mesh.visible) continue;
        g.v.y -= GRAVITA * dt;
        g.mesh.position.addScaledVector(g.v, dt);
        if (g.mesh.position.y < 0) g.mesh.visible = false; // ricaduta in acqua
      }
      if (eta >= DURATA) gruppo.visible = false;
    },
    distruggi() {
      scena.remove(gruppo);
      anello.geometry.dispose();
      anello.material.map.dispose();
      anello.material.dispose();
      geoGoccia.dispose();
      materialeGoccia.dispose();
    },
  };
}

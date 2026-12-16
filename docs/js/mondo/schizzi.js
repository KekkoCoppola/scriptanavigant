// Lo schizzo d'acqua AAA quando la bottiglia cade in mare: doppio anello di schiuma,
// corona d'impatto e 40 gocce/spruzzi balistici in una sola chiamata di disegno (Points).

import * as THREE from '../../vendor/three.js';
import { textureParticella } from './texture.js';

const GOCCE = 40;
const DURATA = 1.65;
const GRAVITA = 9.8;

function texturaAnello() {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(48, 48, 0, 48, 48, 44);
  r.addColorStop(0, 'rgba(255,255,255,0)');
  r.addColorStop(0.52, 'rgba(255,255,255,0.06)');
  r.addColorStop(0.72, 'rgba(255,255,255,0.88)');
  r.addColorStop(0.84, 'rgba(240,252,255,0.32)');
  r.addColorStop(0.95, 'rgba(255,255,255,0)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 96, 96);
  return new THREE.CanvasTexture(c);
}

export function creaSchizzi(scena) {
  const gruppo = new THREE.Group();
  gruppo.visible = false;
  scena.add(gruppo);

  const texAnello = texturaAnello();
  const anello1 = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: texAnello, transparent: true, depthWrite: false }),
  );
  const anello2 = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: texAnello, transparent: true, depthWrite: false }),
  );
  anello1.renderOrder = 1.2;
  anello2.renderOrder = 1.2;
  gruppo.add(anello1, anello2);

  // particelle balistiche in un'unica chiamata Points
  const pos = new Float32Array(GOCCE * 3);
  const vel = new Float32Array(GOCCE * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const matGocce = new THREE.PointsMaterial({
    map: textureParticella(),
    color: '#f6fcff',
    size: 0.14,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const gocce = new THREE.Points(geo, matGocce);
  gocce.renderOrder = 2.5;
  gruppo.add(gocce);

  let eta = DURATA;

  return {
    lancia(posizione) {
      gruppo.position.copy(posizione);
      gruppo.visible = true;
      eta = 0;
      for (let i = 0; i < GOCCE; i++) {
        const a = (i / GOCCE) * Math.PI * 2 + Math.random() * 0.45;
        const corona = i < 16;
        const fuori = corona ? 0.35 + Math.random() * 0.65 : 0.7 + Math.random() * 1.15;
        const su = corona ? 3.0 + Math.random() * 1.9 : 1.7 + Math.random() * 1.5;
        pos[i * 3] = Math.cos(a) * 0.08;
        pos[i * 3 + 1] = 0.03;
        pos[i * 3 + 2] = Math.sin(a) * 0.08;
        vel[i * 3] = Math.cos(a) * fuori;
        vel[i * 3 + 1] = su;
        vel[i * 3 + 2] = Math.sin(a) * fuori;
      }
      geo.attributes.position.needsUpdate = true;
    },
    aggiorna(dt) {
      if (eta >= DURATA) return;
      eta = Math.min(DURATA, eta + dt);
      const p = eta / DURATA;

      anello1.scale.setScalar(0.35 + 3.1 * (1 - (1 - p) * (1 - p)));
      anello1.material.opacity = 0.9 * (1 - p);

      const p2 = Math.max(0, (p - 0.12) / 0.88);
      anello2.visible = p > 0.12;
      anello2.scale.setScalar(0.25 + 2.2 * (1 - (1 - p2) * (1 - p2)));
      anello2.material.opacity = 0.7 * (1 - p2);

      matGocce.opacity = Math.max(0, 1 - p * 1.15);
      matGocce.size = 0.13 + p * 0.08;
      const drag = Math.exp(-dt * 1.1);
      for (let i = 0; i < GOCCE; i++) {
        const o = i * 3;
        if (pos[o + 1] < -0.05) continue;
        vel[o] *= drag;
        vel[o + 2] *= drag;
        vel[o + 1] -= GRAVITA * dt;
        pos[o] += vel[o] * dt;
        pos[o + 1] += vel[o + 1] * dt;
        pos[o + 2] += vel[o + 2] * dt;
      }
      geo.attributes.position.needsUpdate = true;
      if (eta >= DURATA) gruppo.visible = false;
    },
    distruggi() {
      scena.remove(gruppo);
      anello1.geometry.dispose();
      anello2.geometry.dispose();
      texAnello.dispose();
      anello1.material.dispose();
      anello2.material.dispose();
      geo.dispose();
      matGocce.dispose();
    },
  };
}

// Particelle atmosferiche in una sola chiamata di disegno (Points):
// pulviscolo dorato nella brezza sulla spiaggia e leggera nebbia marina sulle onde al largo.

import * as THREE from '../../vendor/three.js';
import { textureParticella } from './texture.js';

const CONTEGGIO = 54;

export function creaParticelle(scena) {
  const pos = new Float32Array(CONTEGGIO * 3);
  const fasi = new Float32Array(CONTEGGIO);
  const vel = new Float32Array(CONTEGGIO);

  for (let i = 0; i < CONTEGGIO; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 14;
    pos[i * 3 + 1] = 0.25 + Math.random() * 2.8;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 14;
    fasi[i] = Math.random() * Math.PI * 2;
    vel[i] = 0.4 + Math.random() * 0.7;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aFase', new THREE.BufferAttribute(fasi, 1));
  geo.setAttribute('aVel', new THREE.BufferAttribute(vel, 1));

  const uniforms = {
    uTempo: { value: 0 },
    uCentro: { value: new THREE.Vector3() },
    uColore: { value: new THREE.Color('#fff2d2') },
    uMappa: { value: textureParticella() },
    uOpacita: { value: 0.48 },
    uScala: { value: 26 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aFase;
      attribute float aVel;
      uniform float uTempo;
      uniform vec3 uCentro;
      uniform float uScala;
      varying float vAlfa;
      void main() {
        vec3 rel = position;
        // scorrimento continuo avvolto in un cubo 14x3x14 attorno alla camera/scena
        rel.x = mod(rel.x + uTempo * 0.35 * aVel - uCentro.x + 7.0, 14.0) - 7.0 + uCentro.x;
        rel.z = mod(rel.z + uTempo * 0.18 * aVel - uCentro.z + 7.0, 14.0) - 7.0 + uCentro.z;
        rel.y += 0.22 * sin(uTempo * 0.85 * aVel + aFase);
        vec4 mv = modelViewMatrix * vec4(rel, 1.0);
        float dist = -mv.z;
        // svanisce vicino all'obiettivo e lontano
        float fade = smoothstep(0.6, 2.2, dist) * (1.0 - smoothstep(8.0, 14.0, dist));
        float scint = 0.55 + 0.45 * sin(uTempo * 1.9 + aFase * 3.0);
        vAlfa = fade * scint;
        gl_PointSize = clamp((uScala * (0.65 + 0.55 * aVel)) / max(dist, 0.5), 2.0, 26.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform sampler2D uMappa;
      uniform vec3 uColore;
      uniform float uOpacita;
      varying float vAlfa;
      void main() {
        float a = texture2D(uMappa, gl_PointCoord).a * vAlfa * uOpacita;
        if (a < 0.004) discard;
        gl_FragColor = vec4(uColore * (1.1 + vAlfa * 0.8), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 3.5;
  scena.add(points);

  return {
    points,
    impostaLuce(luce, isMare) {
      uniforms.uColore.value.set(isMare ? luce.schiuma : luce.sole);
      uniforms.uOpacita.value = luce.stelle ? 0.18 : isMare ? 0.28 : 0.46;
      uniforms.uScala.value = isMare ? 20 : 28;
    },
    aggiorna(t, camera) {
      uniforms.uTempo.value = t;
      uniforms.uCentro.value.set(camera.position.x, 0, camera.position.z);
    },
    distruggi() {
      scena.remove(points);
      geo.dispose();
      mat.dispose();
    },
  };
}

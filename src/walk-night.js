// Night readability for the walk hero (src/walk.js). Two cheap things:
//  - a small emissive lift on the figure's materials, scaled by how dark it is
//    (a material uniform: it adds no light and forces no shader rebuild);
//  - a soft contact blob under the feet, so the figure sits on the ground.
// No light is added: a new light would rebuild every lit material in the scene.
import * as THREE from 'three';

export const NIGHT_LIFT_MAX = 0.3; // emissive strength at full night

// 0 by day .. NIGHT_LIFT_MAX at night; night is the atmosphere's 0..1 value
export function nightLift(night) {
  const n = Number.isFinite(night) ? Math.min(1, Math.max(0, night)) : 0;
  return n * n * (3 - 2 * n) * NIGHT_LIFT_MAX; // smoothstep: no visible step at dusk
}

let blobTexture = null;
function blobMap() {
  if (blobTexture) return blobTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.25)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  blobTexture = new THREE.CanvasTexture(c);
  return blobTexture;
}

// Call once per figure: lists its materials and gives each textured one an
// emissive map, so the lift keeps the texture's detail.
export function prepareNight(root) {
  const mats = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) if (m?.isMeshStandardMaterial) mats.add(m);
  });
  const list = [];
  for (const m of mats) {
    if (m.map && !m.emissiveMap) { m.emissiveMap = m.map; m.needsUpdate = true; }
    list.push({ m, textured: !!m.emissiveMap });
  }
  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: blobMap(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false }),
  );
  blob.name = 'walk-contact-blob';
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.03; // metres: the root is scaled to world units
  blob.scale.setScalar(0.95);
  blob.renderOrder = 1;
  blob.raycast = () => {};
  root.add(blob);
  let last = -1;
  return {
    list,
    blob,
    apply(night) {
      const k = nightLift(night);
      if (Math.abs(k - last) < 0.002) return;
      last = k;
      for (const { m, textured } of list) {
        if (textured) m.emissive.setRGB(0.82 * k, 0.9 * k, k);
        else m.emissive.copy(m.color).multiplyScalar(k * 1.4);
      }
    },
    dispose() { blob.geometry.dispose(); blob.material.dispose(); },
  };
}

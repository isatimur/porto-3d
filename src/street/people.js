import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { fitToHeight, inPlace } from '../character-model.js';
import { WALL_LENGTH, wallPoint } from './quay.js';

const DIR = `${import.meta.env.BASE_URL}assets/characters/3d/`;
const HEIGHTS = [1.65, 1.78, 1.68, 1.58, 1.8, 1.65, 1.4, 1.8];
const WALK_MS = 1.25;
const CLIP_MS = 1.4;
const SHOWN_WITHIN = 95;
const MOVES_WITHIN = 55;
const ASIDE = { within: 3, back: 5, most: 1.4, speed: 1.8 };
const STREET = { from: 6, to: WALL_LENGTH - 24 };

export async function createPeople(scene, random, count) {
  const loader = new GLTFLoader();
  const [idle, ...people] = await Promise.all([loader.loadAsync(`${DIR}heroi-idle.glb`), ...HEIGHTS.map((_, i) => loader.loadAsync(`${DIR}crowd/passante-${i + 1}.glb`))]);
  const stand = inPlace(idle.animations[0]);
  const cast = people.map((g, i) => ({ model: fitToHeight(g.scene, HEIGHTS[i]), walk: inPlace(g.animations[0]) }));
  const crowd = Array.from({ length: count }, (_, i) => {
    const { model, walk } = cast[i % cast.length];
    const body = clone(model);
    const root = new THREE.Group();
    root.add(body);
    root.scale.setScalar(0.96 + random() * 0.08);
    const mixer = new THREE.AnimationMixer(body);
    const walks = i % 5 < 3;
    const action = mixer.clipAction(walks ? walk : stand);
    action.play();
    action.time = random() * action.getClip().duration;
    action.timeScale = walks ? WALK_MS / CLIP_MS : 0.9 + random() * 0.2;
    scene.add(root);
    return { root, mixer, walks, aside: 0, s: STREET.from + random() * (STREET.to - STREET.from), out: walks ? 6.2 + random() * 1.6 : 5.6 + random() * 0.6, way: random() < 0.5 ? 1 : -1, turn: random() * Math.PI * 2 };
  });

  function stepAside(p, dt, d, x, z) {
    const { f } = wallPoint(p.s, p.out);
    const away = (p.root.position.x - x) * f.nx + (p.root.position.z - z) * f.nz >= 0 ? 1 : -1;
    if (d < ASIDE.within) p.aside = Math.max(-ASIDE.most, Math.min(ASIDE.most, p.aside + away * ASIDE.speed * dt));
    else if (d > ASIDE.back) p.aside *= Math.exp(-dt);
  }

  function place(p) {
    const at = wallPoint(p.s, p.out + p.aside);
    p.root.position.set(at.x, 0, at.z);
    p.root.rotation.y = p.walks ? at.yaw + (p.way > 0 ? Math.PI / 2 : -Math.PI / 2) : p.turn;
  }
  crowd.forEach(place);

  return {
    near: (x, z, r) => crowd.find((p) => (p.root.position.x - x) ** 2 + (p.root.position.z - z) ** 2 < r * r),
    update(dt, x, z) {
      for (const p of crowd) {
        const d = Math.hypot(p.root.position.x - x, p.root.position.z - z);
        p.root.visible = d < SHOWN_WITHIN;
        if (d > MOVES_WITHIN) continue;
        const blocked = p.walks && d < 1.4;
        if (p.walks && !blocked) {
          p.s += p.way * WALK_MS * dt;
          if (p.s < STREET.from || p.s > STREET.to) p.way *= -1;
        }
        stepAside(p, dt, d, x, z);
        place(p);
        if (!blocked) p.mixer.update(dt);
      }
    },
  };
}

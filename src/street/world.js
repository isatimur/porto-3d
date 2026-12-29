import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Batch, randomFrom, rgb, shade } from './batch.js';
import { buildHouses, buildSkyline, inside } from './houses.js';
import { buildBoats, buildQuay, buildWall, furnish, furnishUpper, leavesMesh, onQuay, RIDE_AREA, WATER_Y } from './quay.js';
import { farMaterial, landMaterial, waterMaterial } from './materials.js';
import { buildSlope, createSlope, slopeMeshes, UPPER_AREA } from './slope.js';
import { Kit } from '../models/kit.js';
import bridges from '../models/porto/ponte-luis-i.js';

const BASE = import.meta.env.BASE_URL;
const PROP_HEIGHT = { barrel: 0.95, lantern: 1.05, plant: 1.35, board: 1.15, lifebuoy: 0.72 };
const CROWN = { cards: 85, card: 0.8 };
const HILL_GREENS = ['#4a6b2c', '#5a7a34', '#3c5a28', '#6c7f3e', '#44602f'].map(rgb);
const BRIDGE = { x: 185.5, z: 45.3, yaw: 0.2344, y: WATER_Y - 0.8, half: 205 };

const frontLine = (x) => (x < -10.4 ? -0.4 - (x + 66.6) * 0.0587 : -3.7 - (x + 10.4) * 0.2);
const middle = (p, k) => p.reduce((s, q) => s + q[k], 0) / p.length;

function onTerrace(b) {
  const x = middle(b.p, 0);
  if (x < -86.5 || x > 71) return false;
  const gap = frontLine(x) - Math.max(...b.p.map((q) => q[1]));
  return gap < 9.5 && gap > -3;
}

function terrainMesh({ x0, z0, step, cols, rows, heights }) {
  const g = new THREE.PlaneGeometry(1, 1, cols - 1, rows - 1);
  const p = g.attributes.position;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c;
    const x = x0 + c * step;
    const z = z0 + r * step;
    let y = heights[i];
    const nearQuay = [[0, 0], [step, 0], [-step, 0], [0, step], [0, -step]].some(([dx, dz]) => onQuay(x + dx, z + dz));
    if (nearQuay) y = Math.min(y, -1.2);
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, landMaterial());
  mesh.receiveShadow = true;
  return mesh;
}

function crownGeometry(random) {
  const cards = Array.from({ length: CROWN.cards }, () => {
    const t = random() * Math.PI * 2;
    const c = random() * 2 - 1;
    const s = Math.sqrt(1 - c * c);
    const r = 0.6 + random() * 0.45;
    const card = new THREE.PlaneGeometry(CROWN.card, CROWN.card);
    card.rotateX(random() * 3.14).rotateY(random() * 6.28).translate(Math.cos(t) * s * r, 1 + c * r * 0.85, Math.sin(t) * s * r);
    const n = card.attributes.normal;
    for (let i = 0; i < n.count; i++) n.setXYZ(i, Math.cos(t) * s * 0.8, c * 0.6 + 0.4, Math.sin(t) * s * 0.8);
    return card;
  });
  return mergeGeometries(cards);
}

function hillTrees(trees, material, random) {
  const g = crownGeometry(random);
  const colors = new Float32Array(trees.length * 3);
  const mesh = new THREE.InstancedMesh(g, material, trees.length);
  const o = new THREE.Object3D();
  trees.forEach(([x, y, z, r], i) => {
    o.position.set(x, y - 0.4, z);
    o.rotation.y = random() * 6.28;
    o.scale.set(r, r * (0.95 + random() * 0.5), r);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    colors.set(shade(HILL_GREENS[Math.floor(random() * HILL_GREENS.length)], 0.75 + random() * 0.4), i * 3);
  });
  g.setAttribute('color', new THREE.InstancedBufferAttribute(colors, 3));
  mesh.name = 'hill-trees';
  mesh.receiveShadow = true;
  return mesh;
}

function bridgeMesh(material, terrain) {
  const { x0, z0, step, cols, rows, heights } = terrain;
  const cos = Math.cos(BRIDGE.yaw);
  const sin = Math.sin(BRIDGE.yaw);
  const ground = (x, z) => {
    const wx = BRIDGE.x + x * cos + z * sin;
    const wz = BRIDGE.z - x * sin + z * cos;
    const c = Math.max(0, Math.min(cols - 1, Math.round((wx - x0) / step)));
    const r = Math.max(0, Math.min(rows - 1, Math.round((wz - z0) / step)));
    return heights[r * cols + c] - BRIDGE.y;
  };
  const outline = [[-9, -BRIDGE.half], [9, -BRIDGE.half], [9, BRIDGE.half], [-9, BRIDGE.half]];
  const kit = new Kit(7);
  bridges['ponte-luis-i'](kit, { footprint: { outline, ground, rawGround: ground } });
  const g = kit.build();
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name);
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  const mesh = new THREE.Mesh(g, material);
  mesh.position.set(BRIDGE.x, BRIDGE.y, BRIDGE.z);
  mesh.rotation.y = BRIDGE.yaw;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'bridge';
  return mesh;
}

async function placeProps(scene, props) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  await Promise.all(Object.entries(props).filter(([, list]) => list.length).map(async ([name, list]) => {
    const { scene: model } = await loader.loadAsync(`${BASE}street/models/${name}.glb`);
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const k = PROP_HEIGHT[name] ? PROP_HEIGHT[name] / size.y : 1;
    const o = new THREE.Object3D();
    const centre = new THREE.Matrix4().makeTranslation(-(box.min.x + box.max.x) / 2, -box.min.y, name === 'lantern' ? -box.min.z : -(box.min.z + box.max.z) / 2);
    model.traverse((part) => {
      if (!part.isMesh) return;
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, list.length);
      const local = centre.clone().multiply(part.matrixWorld);
      list.forEach((at, i) => {
        o.position.set(at.x, at.y, at.z);
        o.rotation.set(0, at.yaw, 0);
        o.scale.setScalar(k);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix.clone().multiply(local));
      });
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.name = `prop-${name}`;
      scene.add(mesh);
    });
  }));
}

export async function buildWorld(scene, materials, onStep) {
  const street = await (await fetch(`${BASE}street/ribeira.json`)).json();
  onStep(0.45);
  const random = randomFrom(41);
  const detail = new Batch();
  const distance = (b) => {
    const x = middle(b.p, 0);
    const z = middle(b.p, 1);
    if (x < -86) return Math.max(0, Math.hypot(Math.max(0, -172 - x), Math.min(0, z + 40)) - 12);
    return Math.max(0, frontLine(x) - z - 12);
  };
  const houses = buildHouses(detail, street.near, { onTerrace, distance });
  onStep(0.6);
  buildWall(detail, random);
  buildQuay(detail, random);
  const slope = createSlope(street.slope);
  buildSlope(detail, slope);
  const { props, leaves, solids } = furnish(detail, random);
  furnishUpper(detail, { leaves, solids, heightAt: slope.heightAt }, random);
  props.barrel.push(...buildBoats(detail, random));
  scene.add(...detail.meshes(materials));
  scene.add(leavesMesh(leaves, materials.leaf));
  onStep(0.7);

  const skyline = new Batch();
  buildSkyline(skyline, street.far);
  scene.add(...skyline.meshes({ far: farMaterial() }));
  scene.add(hillTrees(street.trees, materials.leaf, random));
  scene.add(terrainMesh(street.terrain), ...slopeMeshes(slope, materials.setts, landMaterial()));
  scene.add(bridgeMesh(materials.bridge, street.terrain));
  const water = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2), waterMaterial());
  water.position.y = WATER_Y;
  water.receiveShadow = true;
  water.name = 'water';
  scene.add(water);
  onStep(0.8);
  await placeProps(scene, props);
  onStep(0.9);

  const rings = houses.filter((h) => !onTerrace(h)).map((h) => h.ring);
  const blocked = (x, z, r = 0.35) => !(inside(RIDE_AREA, x, z) || inside(UPPER_AREA, x, z))
    || solids.some((s) => (s.x - x) ** 2 + (s.z - z) ** 2 < (s.r + r) ** 2)
    || rings.some((ring) => inside(ring, x, z));
  return { blocked, solids, heightAt: slope.rideHeight };
}

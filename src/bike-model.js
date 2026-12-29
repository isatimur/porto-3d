import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { METRES_PER_UNIT } from './geo.js';
import { createAzulejoTexture } from './textures.js';

const WHEEL_R = 0.34;
const BAR = { y: 1.15, z: -0.78 };
const FRONT_AXLE = { y: WHEEL_R - BAR.y, z: -0.22 };
const REAR_AXLE_Z = 0.12;
const DISPLAY = { w: 256, h: 160 };
const FINGER_SPACING = 0.0215;

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = v3(0, 1, 0);

function rod(a, b, r0, r1 = r0, sides = 14) {
  const dir = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r1, r0, dir.length(), sides);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
const tube = (points, r, segments = 28, sides = 10) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), segments, r, sides);
const ball = (at, sx, sy, sz, tilt = 0) => new THREE.SphereGeometry(1, 20, 14).scale(sx, sy, sz).rotateX(tilt).translate(at.x, at.y, at.z);
const block = (w, h, d, at, r = 0.008) => new RoundedBoxGeometry(w, h, d, 3, r).translate(at.x, at.y, at.z);

function materials() {
  const std = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  return {
    enamel: std(0x1d4a8f, 0.32, 0.25),
    steel: std(0x9aa0a6, 0.52, 0.6),
    rubber: std(0x17181a, 0.88),
    plastic: std(0x24272b, 0.55),
    brass: std(0xc79a3c, 0.28, 0.8),
    leather: std(0x34363a, 0.68),
    seam: std(0xc9a063, 0.75),
    sleeve: std(0x2f3f38, 0.92),
    skin: std(0xc99272, 0.65),
    tiles: new THREE.MeshStandardMaterial({ map: createAzulejoTexture(256), color: 0xc8cdd4, roughness: 0.62 }),
  };
}

function assemble(parts, mats, name) {
  const group = new THREE.Group();
  group.name = name;
  const byMaterial = new Map();
  for (const [key, geometry] of parts) {
    if (!byMaterial.has(key)) byMaterial.set(key, []);
    byMaterial.get(key).push(geometry.index ? geometry.toNonIndexed() : geometry);
  }
  for (const [key, list] of byMaterial) {
    const mesh = new THREE.Mesh(mergeGeometries(list), mats[key]);
    mesh.name = `${name}-${key}`;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return group;
}

function handlebarParts() {
  const parts = [
    ['steel', tube([v3(-0.35, 0, 0.07), v3(-0.24, 0.008, 0.035), v3(-0.11, 0, -0.012), v3(0, -0.006, -0.02), v3(0.11, 0, -0.012), v3(0.24, 0.008, 0.035), v3(0.35, 0, 0.07)], 0.0125, 48)],
    ['plastic', rod(v3(0, -0.01, -0.02), v3(0, -0.2, 0.05), 0.026, 0.032)],
    ['plastic', block(0.066, 0.055, 0.07, v3(0, 0, -0.018), 0.016)],
    ['plastic', new RoundedBoxGeometry(0.158, 0.105, 0.03, 4, 0.012).rotateX(-0.62).translate(0, 0.052, -0.012)],
    ['brass', ball(v3(-0.128, 0.032, -0.004), 0.027, 0.02, 0.027)],
    ['steel', ball(v3(-0.128, 0.052, -0.004), 0.005, 0.005, 0.005)],
  ];
  for (const side of [-1, 1]) {
    parts.push(
      ['rubber', rod(v3(side * 0.222, 0.006, 0.029), v3(side * 0.352, 0, 0.071), 0.0175)],
      ['plastic', block(0.03, 0.036, 0.04, v3(side * 0.198, 0.006, 0.018), 0.01)],
      ['steel', tube([v3(side * 0.195, -0.002, -0.004), v3(side * 0.23, -0.012, -0.03), v3(side * 0.31, -0.014, -0.012)], 0.0052, 16, 8)],
      ['rubber', tube([v3(side * 0.19, -0.002, -0.006), v3(side * 0.13, 0.018, -0.07), v3(side * 0.05, -0.02, -0.1), v3(side * 0.02, -0.13, -0.07)], 0.0032, 24, 6)],
    );
  }
  return parts;
}

function frontBoxParts() {
  const y = -0.115, z = -0.27;
  const lid = new THREE.BoxGeometry(0.33, 0.012, 0.24);
  const uv = lid.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.75, uv.getY(i) * 0.5);
  const parts = [
    ['plastic', block(0.35, 0.15, 0.26, v3(0, y - 0.03, z), 0.018)],
    ['tiles', lid.translate(0, y + 0.052, z)],
  ];
  for (const x of [-0.12, 0.12]) parts.push(['steel', rod(v3(x, y - 0.1, z + 0.02), v3(x * 0.5, FRONT_AXLE.y + 0.02, FRONT_AXLE.z), 0.005)]);
  return parts;
}

function forkParts() {
  const parts = [['enamel', new THREE.TorusGeometry(WHEEL_R + 0.028, 0.02, 8, 26, 2.1).scale(1, 1, 1.5).rotateY(Math.PI / 2).rotateX(0.5).translate(0, FRONT_AXLE.y, FRONT_AXLE.z)]];
  for (const x of [-0.055, 0.055]) parts.push(['steel', rod(v3(x, -0.36, 0.03), v3(x, FRONT_AXLE.y, FRONT_AXLE.z), 0.013, 0.01)]);
  return parts;
}

function wheel(mats) {
  const parts = [
    ['rubber', new THREE.TorusGeometry(WHEEL_R - 0.024, 0.024, 12, 48).rotateY(Math.PI / 2)],
    ['steel', new THREE.TorusGeometry(WHEEL_R - 0.052, 0.009, 8, 44).rotateY(Math.PI / 2)],
    ['steel', new THREE.CylinderGeometry(0.03, 0.03, 0.09, 14).rotateZ(Math.PI / 2)],
  ];
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2;
    parts.push(['steel', rod(v3(k % 2 ? 0.03 : -0.03, 0, 0), v3(0, Math.cos(a) * (WHEEL_R - 0.05), Math.sin(a) * (WHEEL_R - 0.05)), 0.0016, 0.0016, 4)]);
  }
  return assemble(parts, mats, 'bike-wheel');
}

function frameParts() {
  const head = v3(0, 0.86, BAR.z + 0.11);
  const crank = v3(0, 0.3, -0.24);
  const seat = v3(0, 0.78, -0.02);
  const parts = [
    ['enamel', rod(v3(0, 0.95, BAR.z + 0.07), v3(0, 0.76, BAR.z + 0.13), 0.034)],
    ['enamel', rod(head, crank, 0.036, 0.04)],
    ['enamel', rod(crank, seat, 0.02)],
    ['enamel', tube([v3(0, 0.8, BAR.z + 0.13), v3(0, 0.62, -0.42), v3(0, 0.56, -0.12)], 0.021)],
    ['rubber', ball(v3(0, 0.84, 0.05), 0.085, 0.035, 0.14)],
    ['plastic', new THREE.CylinderGeometry(0.075, 0.075, 0.07, 22).rotateZ(Math.PI / 2).translate(0, crank.y, crank.z)],
  ];
  for (const x of [-0.05, 0.05]) {
    const axle = v3(x, WHEEL_R, REAR_AXLE_Z);
    parts.push(['enamel', rod(v3(x * 0.6, crank.y, crank.z), axle, 0.012)], ['enamel', rod(v3(x * 0.4, 0.68, -0.05), axle, 0.01)]);
  }
  return parts;
}

function gloveParts(side) {
  const parts = [];
  for (let k = 0; k < 4; k++) {
    const x = (k - 1.5) * FINGER_SPACING;
    const reach = [0.96, 1, 0.98, 0.88][k];
    const finger = new THREE.TorusGeometry(0.0285 * reach, 0.0118 * reach, 10, 22, 4.1).rotateZ(-1.35).rotateY(Math.PI / 2);
    parts.push(['leather', finger.translate(x, 0, 0)]);
    parts.push(['leather', ball(v3(x, 0.031 * reach, 0.006), 0.0125, 0.0115, 0.017, -0.3)]);
  }
  parts.push(
    ['leather', ball(v3(0, 0.019, 0.044), 0.043, 0.017, 0.05, 0.42)],
    ['leather', ball(v3(-side * 0.036, 0.004, 0.036), 0.019, 0.017, 0.036, 0.5)],
    ['leather', tube([v3(-side * 0.042, 0.004, 0.034), v3(-side * 0.056, -0.004, 0.008), v3(-side * 0.05, -0.022, -0.014)], 0.0128, 14, 10)],
    ['leather', rod(v3(side * 0.002, 0.01, 0.066), v3(side * 0.03, -0.024, 0.122), 0.027, 0.034, 22)],
    ['skin', rod(v3(side * 0.026, -0.02, 0.114), v3(side * 0.062, -0.062, 0.19), 0.0265, 0.031, 20)],
    ['sleeve', rod(v3(side * 0.052, -0.05, 0.168), v3(side * 0.2, -0.24, 0.47), 0.039, 0.06, 24)],
  );
  for (let k = 0; k < 4; k++) {
    const x = (k - 1.5) * FINGER_SPACING;
    parts.push(['leather', tube([v3(x, 0.034, 0.012), v3(x * 0.92, 0.037, 0.036), v3(x * 0.7, 0.022, 0.07)], 0.0088, 14, 8)]);
  }
  parts.push(['seam', rod(v3(-0.026, 0.036, 0.062), v3(0.026, 0.036, 0.062), 0.0022, 0.0022, 6)]);
  return parts;
}

function createDisplay() {
  const canvas = document.createElement('canvas');
  canvas.width = DISPLAY.w;
  canvas.height = DISPLAY.h;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.132, 0.0825), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  mesh.name = 'bike-display';
  mesh.rotation.x = -0.62;
  mesh.position.set(0, 0.0655, 0.0012);
  let drawn = '';
  function show(kmh, gradePct, charge) {
    const key = `${kmh}|${gradePct}|${charge}`;
    if (key === drawn) return;
    drawn = key;
    ctx.fillStyle = '#0d1b26';
    ctx.fillRect(0, 0, DISPLAY.w, DISPLAY.h);
    ctx.fillStyle = '#e9f3f7';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '700 104px system-ui, sans-serif';
    ctx.fillText(String(kmh), 142, 104);
    ctx.textAlign = 'left';
    ctx.font = '600 26px system-ui, sans-serif';
    ctx.fillText('km/h', 156, 104);
    ctx.fillStyle = gradePct > 0 ? '#ffc05c' : '#7fd6a4';
    ctx.fillText(gradePct === 0 ? '' : `${gradePct > 0 ? '▲' : '▼'} ${Math.abs(gradePct)}%`, 156, 66);
    ctx.strokeStyle = '#e9f3f7';
    ctx.lineWidth = 3;
    ctx.strokeRect(196, 16, 42, 20);
    ctx.fillStyle = '#e9f3f7';
    ctx.fillRect(238, 22, 5, 8);
    ctx.fillRect(200, 20, 34 * charge, 12);
    ctx.fillStyle = '#2f5f86';
    ctx.fillRect(20, 128, 216, 10);
    ctx.fillStyle = '#5db4e6';
    ctx.fillRect(20, 128, 216 * Math.min(1, kmh / 50), 10);
    texture.needsUpdate = true;
  }
  show(0, 0, 1);
  return { mesh, show };
}

export function createBikeModel() {
  const mats = materials();
  const root = new THREE.Group();
  root.name = 'bike';
  root.scale.setScalar(1 / METRES_PER_UNIT);
  const tilt = new THREE.Group();
  root.add(tilt);
  tilt.add(assemble(frameParts(), mats, 'bike-frame'));

  const cockpit = new THREE.Group();
  cockpit.position.set(0, BAR.y, BAR.z);
  tilt.add(cockpit);
  cockpit.add(assemble([...handlebarParts(), ...frontBoxParts(), ...forkParts()], mats, 'bike-cockpit'));
  for (const side of [-1, 1]) {
    const hand = assemble(gloveParts(side), mats, 'bike-hand');
    hand.position.set(side * 0.288, 0.003, 0.05);
    hand.rotation.y = -side * 0.31;
    cockpit.add(hand);
  }
  const display = createDisplay();
  cockpit.add(display.mesh);

  const front = wheel(mats);
  front.position.set(0, FRONT_AXLE.y, FRONT_AXLE.z);
  cockpit.add(front);
  const rear = wheel(mats);
  rear.position.set(0, WHEEL_R, REAR_AXLE_Z);
  tilt.add(rear);

  return {
    root,
    show: display.show,
    pose({ heading, slope, steer, lean, rolledM }) {
      root.rotation.set(slope, -heading, 0, 'YXZ');
      tilt.rotation.z = -lean;
      cockpit.rotation.y = -steer;
      front.rotation.x = rear.rotation.x = -rolledM / WHEEL_R;
    },
    dispose() {
      root.traverse((o) => o.geometry?.dispose());
      for (const m of Object.values(mats)) m.dispose();
      display.mesh.material.map.dispose();
      display.mesh.material.dispose();
    },
  };
}

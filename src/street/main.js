import * as THREE from 'three/webgpu';
import './street.css';
import { createBikeModel } from '../bike-model.js';
import { createBikeState, stepBike } from '../bike-physics.js';
import { randomFrom } from './batch.js';
import { createControls } from './controls.js';
import { loadMaterials } from './materials.js';
import { createPeople } from './people.js';
import { EDGE_LINE, RIDE_AREA, WALL_LINE } from './quay.js';
import { inside } from './houses.js';
import { UPPER_AREA } from './slope.js';
import { createSound } from './sound.js';
import { addSky, addSun, createPacer, createPicture, createRenderer } from './view.js';
import { buildWorld } from './world.js';

const EYE = { up: 1.72, back: 0.08 };
const LOOK_DOWN = -0.17;
const RADIUS = 0.42;
const WHEELBASE = 1.1;
const FULL_CHARGE_KM = 40;
const BATTERY_AT_START = 0.92;
const PLACES = [
  { id: 'arcos', name: { en: 'The arches', pt: 'Os arcos', ru: 'Аркады' }, x: -62, z: 11.4, heading: 81.6 },
  { id: 'praca', name: { en: 'Praça da Ribeira', pt: 'Praça da Ribeira', ru: 'Площадь Рибейра' }, x: -104, z: 15, heading: 68 },
  { id: 'azulejo', name: { en: 'Azulejo houses', pt: 'Casas de azulejo', ru: 'Дома в азулежу' }, x: 26, z: -1.5, heading: 282 },
  { id: 'ponte', name: { en: 'Below the bridge', pt: 'Junto à ponte', ru: 'У моста Луиша I' }, x: 141, z: -27, heading: 104 },
];
const TEXT = {
  en: { title: 'Ribeira by bike', street: 'Cais da Ribeira', square: 'Praça da Ribeira', city: 'Porto', go: 'Pedal', steer: 'Steer', stop: 'Brake', bell: 'Bell', places: 'Places', city3d: 'Whole city', failed: 'This device could not start the 3D view.' },
  pt: { title: 'Ribeira de bicicleta', street: 'Cais da Ribeira', square: 'Praça da Ribeira', city: 'Porto', go: 'Pedalar', steer: 'Virar', stop: 'Travar', bell: 'Campainha', places: 'Lugares', city3d: 'Cidade toda', failed: 'Este dispositivo não conseguiu abrir a vista 3D.' },
  ru: { title: 'Рибейра на велосипеде', street: 'Cais da Ribeira', square: 'Praça da Ribeira', city: 'Порту', go: 'Крутить', steer: 'Руль', stop: 'Тормоз', bell: 'Звонок', places: 'Места', city3d: 'Весь город', failed: 'На этом устройстве 3D не запустилось.' },
};

const query = new URLSearchParams(location.search);
const language = [query.get('lang'), navigator.language?.slice(0, 2)].find((l) => TEXT[l]) ?? 'en';
const words = TEXT[language];
const el = (id) => document.getElementById(id);
const small = query.has('lite') || matchMedia('(pointer: coarse)').matches || (navigator.deviceMemory ?? 8) < 4;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

function dress() {
  document.documentElement.lang = language;
  document.title = `${words.title} · Porto 3D`;
  for (const node of document.querySelectorAll('[data-text]')) node.textContent = words[node.dataset.text];
}

function createMap(canvas) {
  const g = canvas.getContext('2d');
  const k = canvas.width / 110;
  const line = (points, color, width, close) => {
    g.beginPath();
    points.forEach(([x, z], i) => (i ? g.lineTo(x * k, z * k) : g.moveTo(x * k, z * k)));
    if (close) g.closePath();
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke();
  };
  return (x, z, heading) => {
    const h = canvas.width / 2;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#1d2830';
    g.fillRect(0, 0, h * 2, h * 2);
    g.translate(h, h);
    g.rotate(-heading);
    g.translate(-x * k, -z * k);
    g.fillStyle = '#4a5a63';
    for (const area of [RIDE_AREA, UPPER_AREA]) {
      g.beginPath();
      area.forEach(([px, pz], i) => (i ? g.lineTo(px * k, pz * k) : g.moveTo(px * k, pz * k)));
      g.fill();
    }
    line(EDGE_LINE, '#7fb4d6', 5, false);
    line(WALL_LINE, '#e9dcc0', 5, false);
    g.setTransform(1, 0, 0, 1, h, h);
    g.beginPath();
    g.moveTo(0, -13);
    g.lineTo(9, 10);
    g.lineTo(0, 5);
    g.lineTo(-9, 10);
    g.closePath();
    g.fillStyle = '#f4b942';
    g.fill();
  };
}

const edgeDistance = (x, z) => Math.min(...EDGE_LINE.slice(1).map(([bx, bz], i) => {
  const [ax, az] = EDGE_LINE[i];
  const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
  return Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z);
}));

async function start() {
  dress();
  const progress = (v) => el('bar').style.setProperty('--done', v);
  const canvas = el('view');
  const renderer = await createRenderer(canvas, { small });
  progress(0.1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(64, 1, 0.08, 3200);
  const [materials, sunDirection] = await Promise.all([loadMaterials(renderer, { small }), addSky(scene, `${import.meta.env.BASE_URL}street/sky.hdr`)]);
  progress(0.35);
  addSun(scene, sunDirection, { small });
  const world = await buildWorld(scene, materials, progress);
  const people = await createPeople(scene, randomFrom(77), small ? 12 : 34);
  const bike = createBikeModel();
  bike.root.scale.setScalar(1);
  bike.root.traverse((o) => {
    if (o.isMesh) o.receiveShadow = true;
  });
  scene.add(bike.root);
  progress(0.95);

  const sound = createSound();
  const list = el('places');
  const showPlaces = (open = list.hidden) => {
    list.hidden = !open;
    el('places-button').setAttribute('aria-expanded', String(open));
  };
  const controls = createControls(canvas, { onBell: () => sound.bell(), onPlaces: () => showPlaces() });
  const drawMap = createMap(el('map'));
  const ride = { x: 0, y: 0, z: 0, grade: 0, heading: 0, rolled: 0, bike: createBikeState(), bob: 0 };

  function go(place) {
    Object.assign(ride, { x: place.x, y: world.heightAt(place.x, place.z), z: place.z, grade: 0, heading: THREE.MathUtils.degToRad(place.heading), bike: createBikeState() });
    Object.assign(controls.look, { yaw: 0, pitch: 0 });
    showPlaces(false);
  }
  for (const place of PLACES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = place.name[language];
    button.addEventListener('click', () => go(place));
    list.append(button);
  }
  el('places-button').addEventListener('click', () => showPlaces());
  el('bell').addEventListener('click', () => sound.bell());
  for (const wake of ['keydown', 'pointerdown']) window.addEventListener(wake, () => sound.wake(), { once: true });
  go(PLACES.find((p) => p.id === query.get('at')) ?? PLACES[0]);

  function move(dt) {
    const input = controls.read(dt, Math.abs(ride.bike.speed) > 0.6);
    const [ahead, across] = [Math.sin(ride.heading) * WHEELBASE / 2, -Math.cos(ride.heading) * WHEELBASE / 2];
    const isUpper = inside(UPPER_AREA, ride.x, ride.z);
    const front = world.heightAt(ride.x + ahead, ride.z + across, isUpper);
    const rear = world.heightAt(ride.x - ahead, ride.z - across, isUpper);
    const settle = Math.min(1, dt * 9);
    ride.grade += ((front - rear) / WHEELBASE - ride.grade) * settle;
    ride.y += ((front + rear) / 2 - ride.y) * Math.min(1, dt * 14);
    ride.bike = stepBike(ride.bike, { ...input, grade: ride.grade }, dt);
    ride.heading += ride.bike.yawRate * dt;
    const step = ride.bike.speed * dt;
    const [dx, dz] = [Math.sin(ride.heading) * step, -Math.cos(ride.heading) * step];
    const free = (x, z) => !world.blocked(x, z, RADIUS) && !(people.near(x, z, 0.65) && !people.near(ride.x, ride.z, 0.65));
    if (free(ride.x + dx, ride.z + dz)) {
      ride.x += dx;
      ride.z += dz;
    } else if (free(ride.x + dx, ride.z)) {
      ride.x += dx;
      ride.bike.speed *= Math.exp(-dt * 5);
    } else if (free(ride.x, ride.z + dz)) {
      ride.z += dz;
      ride.bike.speed *= Math.exp(-dt * 5);
    } else ride.bike.speed *= Math.exp(-dt * 14);
    ride.rolled += step;
  }

  function show(dt) {
    const { speed, steer, lean } = ride.bike;
    ride.bob += Math.abs(speed) * dt;
    const rattle = calm ? 0 : Math.min(1, Math.abs(speed) / 7) * (Math.sin(ride.bob * 5.1) * 0.004 + Math.sin(ride.bob * 13.7) * 0.0022);
    bike.root.position.set(ride.x, ride.y, ride.z);
    const pitch = Math.atan(ride.grade);
    bike.pose({ heading: ride.heading, slope: pitch, steer, lean, rolledM: ride.rolled });
    const kmh = Math.round(Math.abs(speed) * 3.6);
    bike.show(kmh, Math.round(ride.grade * 100), Math.max(0.1, BATTERY_AT_START - Math.abs(ride.rolled) / 1000 / FULL_CHARGE_KM));
    const side = Math.sin(lean) * 1.1;
    camera.position.set(ride.x + Math.cos(ride.heading) * side - Math.sin(ride.heading) * EYE.back, ride.y + EYE.up + rattle, ride.z + Math.sin(ride.heading) * side + Math.cos(ride.heading) * EYE.back);
    camera.rotation.set(LOOK_DOWN + pitch - controls.look.pitch, -ride.heading - controls.look.yaw, calm ? 0 : -lean * 0.4, 'YXZ');
    el('speed').textContent = kmh;
    el('street').textContent = ride.x < -88 ? words.square : words.street;
    drawMap(ride.x, ride.z, ride.heading);
    sound.update(Math.abs(speed), edgeDistance(ride.x, ride.z));
  }

  const pacer = createPacer(renderer, camera, { small });
  const picture = createPicture(renderer, scene, camera, { small });
  let last = performance.now();
  let frames = 0;
  const times = [];
  function frame() {
    const now = performance.now();
    const ms = now - last;
    last = now;
    const dt = Math.min(0.05, ms / 1000);
    move(dt);
    people.update(dt, ride.x, ride.z);
    show(dt);
    picture.render();
    pacer.frame(ms);
    times.push(ms);
    if (times.length > 600) times.shift();
    frames += 1;
    if (frames === 3) {
      progress(1);
      document.body.classList.add('ready');
      window.__street.readyMs = Math.round(performance.now());
      setTimeout(() => el('keys').classList.add('gone'), 9000);
    }
  }
  window.__street = { ride, renderer, scene, camera, pacer, times, go, world, places: PLACES, webgpu: renderer.backend.isWebGPUBackend === true };
  renderer.setAnimationLoop(frame);
}

start().catch((error) => {
  console.error('[street]', error);
  document.body.classList.add('failed');
  el('failed').hidden = false;
});

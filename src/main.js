import { t, language, locale, initLanguage } from './i18n.js';
import * as THREE from 'three';
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import './style.css';
import { loadData, loadStory } from './data.js';
import { createProjection, METRES_PER_UNIT } from './geo.js';
import { buildPadWalls, openWaterTest } from './pad-walls.js';
import { installAtmosphereFog, createRenderer, createAtmosphere, createGround, FOG_UNIFORMS, TIMES, DEFAULT_TIME, DPR, deviceDpr } from './scene.js';
import { setWaterLite, setWaterLiteLive, setBridgeLamps, setBridgeNight } from './water.js';
import { setDeckBases } from './bridge-decks.js';
import { buildRoads, RIBBON_LIFT, pavedHalfOf } from './roads.js';
import { buildNetwork, setStreetDrape, plazaRings } from './road-network.js';
import { buildStreetGround, EDGE_M as SG_EDGE_M } from './street-ground.js';
import { buildLandmarks, LAMP_UNIFORM } from './landmarks.js';
import { buildBuildings, BUILDING_UNIFORMS, setBuildingsLite } from './buildings.js';
import { buildNature, buildNatureBase } from './nature.js';
import { walkRequest } from './walk-aim.js';
import { WALK_LOD, WALK_FAR_U, walkTiersU, walkCasts } from './walk-lod.js';
import { createEffects } from './effects.js';
import { createIntro } from './intro.js';
import { createInstruments } from './ui.js';
import { fitLandmark, padFor, getDims } from './fit.js';
import { terracePads, terraceLevelAt, nearTerrace } from './terraces.js';
import { createMeta } from './model-meta.js';
import { createModelClient } from './model-client.js';
import { createCameraRig } from './camera.js';
import { createSkyline, createCinema } from './tour.js';
import { createStory } from './story.js';
import { createUI, createLoader, placesWord, mountTool } from './ui.js';
import { createSearch, IMPORTANCE } from './search.js';
import { assetUrl, thumbUrl } from './data.js';
import { createRouteLayer, createFlyAlong } from './routes.js';
import { createPanorama } from './panorama.js';
import { installShare } from './share.js';
import { createGuide } from './guide.js';
import { createFlyKeys } from './fly.js';
import { createTiles } from './tiles.js';
import { createLayers } from './layers.js';
import { createLayersUI } from './layers-ui.js';
import { CITY, loadCity, applyCityShell } from './city.js';
import { initPerf, showNotice } from './perf.js';
import { CLASSES, MAX_PRESSURE, knobsFor, modeToClass } from './perf-classes.js';

initLanguage();

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  || new URLSearchParams(location.search).has('reduced');
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
// phones and small tablets
const MOBILE = window.matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;

// ------------------------------------------------------------ quality class
// Light mode (classes M, S, P): the phone budgets of every module (`mobile`
// below: trees, traffic, birds, leaves, tiles and MS radius), no
// post-processing, a 1024 shadow map cast by the landmarks only, a simpler
// water shader, no MS far ring. ?quality=ultra|high|medium|low|potato forces
// a class and saves it; ?quality=auto forgets the saved choice and the
// learned class. The tier is a device class (perf-classes.js:
// P potato, S low, M medium, L high, XL ultra). perf.js scores the device
// (GPU name, memory, cores, screen, network), honours ?quality= and the menu
// choice, and starts a visit in the class an earlier visit ended in. The
// governor (governor.js) then moves inside the class and, when needed, down.
// `TIER.tier` stays 'low' for the phone-budget classes (M, S, P) and 'high'
// for L and XL, so the module budgets that read `LITE` keep their meaning.
const perf = initPerf();
const TIER = { tier: perf.lite ? 'low' : 'high', reason: perf.reason, weak: perf.cls === 'S' || perf.cls === 'P', cls: perf.cls, score: perf.detected.score };
// light mode: every module gets its phone budget through `mobile`
const LITE = perf.lite;
// the lite scene (src/lite/, class Potato): the same data through much cheaper builders
const LITE_SCENE = perf.liteScene;
DPR.cap = perf.cfg.dprCap;
if (LITE || perf.cfg.waterLite) {
  setWaterLite(true);
  setBuildingsLite(LITE);
}

// The walk page (/play, vercel.json rewrite): the same map, but it opens in
// walk mode on the Ribeira quay (cities/porto.json walk_start), among the
// crowd. The map at / opens as before; its walk button loads the same chunk.
const PLAY = /^\/play\/?$/.test(location.pathname);
if (PLAY && !/(^|[#&])walk(&|$)/.test(location.hash.slice(1))) history.replaceState(null, '', `${location.pathname}${location.search}#walk`);

const BIKE = /^\/bike\/?$/.test(location.pathname);
if (BIKE && !/(^|[#&])bike(&|$)/.test(location.hash.slice(1))) history.replaceState(null, '', `${location.pathname}${location.search}#bike&season=summer`);

// Exposed for tests and debugging: renderer.info, ready flags, flight count.
const debug = (window.__porto = { ready: false, flights: 0, dataStatus: null, play: PLAY });
debug.tier = { ...TIER, dprCap: DPR.cap, mobile: MOBILE, reducedMotion };
// Load phases in ms since navigation (docs/perf, /tmp/perf/measure.mjs)
debug.timing = {};
let stopBoot = null; // set while the boot view runs (start)
// without WebGL: the text version of the history routes (scripts/route-pages.mjs)
const textRoutes = () => CITY.id === 'porto' && { href: `/route/${language === 'pt' ? '' : `${language}/`}`, text: t('Текстовая версия исторических маршрутов') };
const mark = (name) => {
  debug.timing[name] = Math.round(performance.now());
};

async function start() {
  // the city's own start time of day (cities/<id>.json default_time); a
  // saved or linked choice still wins (see setTime below)
  const START_TIME = TIMES.includes(CITY.default_time) ? CITY.default_time : DEFAULT_TIME;
  // the opening flight (makeIntro) starts with the boot view; the rig
  // takes the camera when it ends (introDoneHook, set once the rig exists)
  let intro = null;
  let introDoneHook = null;
  const loader = createLoader();
  if (!perf.caps.webgl2) {
    // three.js needs WebGL 2: say so plainly instead of a blank page
    loader.done();
    showNotice(t('Нужен WebGL 2'), t('Этот браузер или видеокарта не поддерживает WebGL 2, поэтому 3D-карта Порту здесь не откроется. Попробуйте свежий Chrome, Firefox, Edge или Safari на другом устройстве.'), { link: textRoutes() });
    return;
  }
  loader.set(0.08, t('Загружаем данные'));

  // The HUD (src/hud.js, from braga-3d): the walk and game controls in one
  // shell with seven slots, one sheet and one toast line. On by default
  // (cities/porto.json hud_default); ?hud=1 keeps the plain walk HUD, ?hud=2
  // forces the shell. If the chunk fails to load, the plain HUD shows.
  const hudParam = new URLSearchParams(location.search).get('hud');
  const HUD2 = hudParam === '2' || (CITY.hud_default === true && hudParam !== '1');
  let hud = null;
  if (HUD2) {
    // the safe areas come alive on iOS
    const meta = document.querySelector('meta[name=viewport]');
    if (meta && !/viewport-fit/.test(meta.content)) meta.content += ', viewport-fit=cover';
    try {
      const { createHud } = await import('./hud.js');
      hud = createHud({ reducedMotion });
    } catch {
      hud = null;
    }
  }
  debug.hud = hud;

  // The optional layers (layer-defs.js, from braga-3d): ?layers= > the
  // visitor's saved choice > the device class default. A layer that is off
  // is never fetched; the Layers panel (layers-ui.js) switches them later
  // without a reload. The landmarks, the routes, the history routes, the
  // story, the trams, trains and boats of life.js are core: no layer gates
  // them.
  const layers = createLayers({ cls: perf.cls, cityId: CITY.id });
  debug.layers = layers;
  debug.buildingClock = () => BUILDING_UNIFORMS.uClock.value; // check-layers: the MS fade clock runs

  mark('start');
  // the history routes (quest.js, data/quest.json): a lazy chunk, made on
  // the first #quest or menu click; Porto's data only. A #quest deep link
  // fetches the chunk and the route data now, beside the map's data, and
  // opens the route's card as soon as the landmarks exist (below): the card
  // is HTML over the canvas and does not wait for the city to be built.
  let quest = null;
  let questLoad = null;
  const hasQuest = CITY.id === 'porto';
  const questChunk = hasQuest && /(^|[#&])quest(=|&|$)/.test(location.hash) ? import('./quest.js') : null;
  questChunk?.then((m) => m.preloadQuest()).catch(() => {}); // a failure shows when the route opens
  // the lite scene's builders (a separate chunk: the full scene never loads it)
  const lite = LITE_SCENE ? await import('./lite/index.js') : null;
  // the bridges' builder chunk: its fit rules hold functions the terrain needs
  const bridgesGroup = import('./models/loader.js').then((m) => m.loadGroup('bridges'));
  bridgesGroup.catch(() => {}); // reported where it is awaited
  const loaded = await loadData(() => loader.set(0.35, t('Данные получены')));
  mark('data');
  // data.js returns landmarks and routes already localized
  const { landmarks, routes, status, terrain: terrainData, footprints } = loaded;
  // roads.json and buildings.json are still downloading (data.js): `roads`
  // is the city's origin and bbox until roadsReady, `buildings` null until
  // buildingsReady. Both are awaited right before their build step.
  let roads = loaded.roads;
  let buildings = null;
  debug.dataStatus = status;
  if (!landmarks.length) loader.set(0.4, `${CITY.name[language] || CITY.name.en}: ${t('пока без достопримечательностей')}`);
  await nextFrame();

  const proj = createProjection(roads.origin, roads.bbox, landmarks, terrainData);
  const { project, heightAt, terrain } = proj;
  debug.projection = { S: proj.S, metresPerUnit: METRES_PER_UNIT, terrain: terrain.source, datum: +terrain.datum.toFixed(1) };
  debug.heightAt = heightAt;
  debug.terrain = terrain;
  debug.project = project;
  // the riverside squares and quays (cities/<id>.json quay_terraces): level
  // paving at the real quay height, in the terrain before anything reads it
  for (const pad of terracePads(CITY.quay_terraces, { project, terrain, S: proj.S })) terrain.addPad(pad);

  // the shared height fog replaces the stock chunks before any shader exists
  installAtmosphereFog();
  const canvas = document.getElementById('scene');
  const renderer = createRenderer(canvas, { antialias: !LITE_SCENE });
  if (LITE_SCENE) {
    // unlit vertex colours straight to the canvas: no tone curve, no shadow pass
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = false;
  }
  const scene = new THREE.Scene();
  // near follows the orbit distance in the render loop (0.5 .. 6 units)
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 16000);
  debug.renderer = renderer;
  debug.scene = scene;
  debug.camera = camera;

  const atmosphere = LITE_SCENE
    ? lite.createAtmosphereLite(renderer, scene, { reducedMotion, time: START_TIME })
    : createAtmosphere(renderer, scene, { reducedMotion, shadowSize: perf.cfg.shadow || 1024 });
  debug.atmosphere = atmosphere;
  debug.liteScene = LITE_SCENE;
  if (!perf.cfg.shadow) atmosphere.sun.castShadow = false; // class P: no shadow pass at all

  mark('atmosphere');

  // ------------------------------------------------------------ boot view
  // Progressive start: the sky, the terrain and one gold pin per landmark
  // are drawn (and the intro flies) before the heavy layers exist. The
  // ground is built on the raw DEM first; the landmark pads are patched in
  // once the fits are done (ground.userData.applyPads, scene.js).
  // __porto.ready still means "fully built and interactive".
  loader.set(0.45, t('Строим рельеф'));
  const tb = terrain.bounds;
  // the street-ground district (porto-041): a 3 m ground lattice there, the
  // ground shaped to the streets once the road network exists (below)
  const sg = !LITE_SCENE && CITY.street_ground && !/[?&]streetground=0\b/.test(location.search) ? CITY.street_ground : null;
  const sgRect = sg
    ? (() => {
        const a = project(sg.s, sg.w);
        const c = project(sg.n, sg.e);
        return { x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z) };
      })()
    : null;
  const ground = LITE_SCENE ? lite.createGroundLite({ terrain, heightAt, atmosphere, S: proj.S }) : createGround(terrain, { lite: LITE, district: sgRect, stepM: sg?.step_m ?? 3 });
  const surfaceAt = LITE_SCENE ? ground.userData.surfaceAt : heightAt;

  // Geometry LOD by the distance from the camera to the focus (world units;
  // 250 units = 1 km). Within CAST_NEAR_U (2.8 km) the scene is untouched.
  //   ground: every 2nd grid line beyond g1, every 4th beyond g2
  //   street lines: body quads only beyond l1; minor lines dropped beyond l2
  // Phones step in earlier; a governor level of 2 or more pulls all of them in.
  // Applied from the first frame (the boot view), then every frame.
  const CAST_NEAR_U = 700;
  const GEO_LOD = LITE ? { g1: 600, g2: 800, l1: 350, l2: 600 } : { g1: 1200, g2: 1e9, l1: 800, l2: 2500 };
  const geoState = { ground: -1, lines: -1 };
  let roadsRef = null; // the road layer, once built
  let cityRef = null; // the OSM core buildings, once built
  let tiles = null; // the streamed city around the core, once the roads exist
  let geoTick = 0;
  function applyGeoLod(camDist) {
    const k = perf.knobs.geo; // class baseline times the governor's close-range cut
    const pick = (cur, d, a, b) => {
      // 8 % hysteresis around each threshold
      const up = (t, on) => d > t * k * (on ? 0.92 : 1);
      return up(b, cur >= 2) ? 2 : up(a, cur >= 1) ? 1 : 0;
    };
    const g = pick(geoState.ground, camDist, GEO_LOD.g1, GEO_LOD.g2);
    if (g !== geoState.ground) {
      geoState.ground = g;
      ground.userData.setLod(g);
    }
    if (roadsRef) {
      let l = pick(geoState.lines, camDist, GEO_LOD.l1, GEO_LOD.l2);
      // close up the constant-width lines are faded to ~10-30 % (roads.js
      // setViewDistance) under the street surfaces: their joins are not seen
      if (l === 0 && camDist < 150) l = 1;
      if (l !== geoState.lines) {
        geoState.lines = l;
        roadsRef.setGeoLod(l);
      }
    }
    // the core buildings' own tiers (near / mid / roofs only) follow the camera
    // from the first frame, not only once the streamed tiles exist
    if (cityRef && (LITE_SCENE || geoTick++ % 10 === 0)) cityRef.group.userData.updateLod?.(camera.position, camera.userData.focus || home.target);
    debug.geoLod = geoState;
  }
  // The road layer's city-wide meshes draw only their cells in view
  // (cell-runs.js): right before each render, with this frame's camera and
  // shadow camera (three.js would update both inside render, too late here).
  function cullCells() {
    if (!roadsRef?.updateCells) return;
    camera.updateMatrixWorld();
    const sun = atmosphere.sun;
    let shadowCam = null;
    if (sun?.castShadow && renderer.shadowMap.enabled) {
      sun.shadow.updateMatrices(sun);
      shadowCam = sun.shadow.camera;
    }
    roadsRef.updateCells(camera, shadowCam);
  }
  scene.add(ground);
  // light mode: only the landmarks cast shadows; the hill-shadow proxy goes
  const groundShadow = ground.getObjectByName('ground-shadow');
  if (LITE && groundShadow) groundShadow.visible = false;
  // The proxy writes neither colour nor depth in the view, but three.js still
  // drew each of its tiles there (one draw call each). It stays hidden and is
  // shown only while the shadow map renders: three.js projects the view list
  // before the shadow pass and the shadow pass reads `visible` on its own walk.
  else if (groundShadow) {
    groundShadow.visible = false;
    const shadowMap = renderer.shadowMap;
    const renderShadows = shadowMap.render;
    shadowMap.render = function (...args) {
      groundShadow.visible = true;
      try {
        return renderShadows.apply(this, args);
      } finally {
        groundShadow.visible = false;
      }
    };
  }
  mark('ground');
  // beyond the DEM rectangle the land fades into the haze
  Object.assign(FOG_UNIFORMS.fogRect.value, { x: terrain.bounds.x0, y: terrain.bounds.zN, z: terrain.bounds.x1, w: terrain.bounds.zS });

  // The cheap half of the nature layer, before the first frame: the land
  // cover tints the ground (woods, grass, fields), and the sea, the Douro and
  // the ponds are there from the start. Trees, the built-up channel and the
  // rest follow in the deferred layers.
  let natureBase = null;
  try {
    natureBase = buildNatureBase({ data: loaded.nature, project, heightAt, rect: { x0: tb.x0, zN: tb.zN, x1: tb.x1, zS: tb.zS }, noWater: LITE_SCENE });
  } catch (e) {
    console.error('[porto] nature base failed', e);
  }
  if (natureBase) {
    ground.userData.setLandcover(natureBase.landcover, natureBase.landRect);
    if (natureBase.water) scene.add(natureBase.water.mesh);
  }
  mark('base');

  // The city around the core streams in from the boot view on (tiles.js).
  // Right away it loads the tile index and tints the ring's built-up land
  // from the building counts; its workers start once the core's buildings
  // exist, and the main thread takes 2 ms a frame. The streets' lines come
  // from the road layer later (roadHolder), the trees from the nature layer.
  const roadHolder = {};
  // (the lite scene draws the core only: no streamed ring.) Only when the
  // ring layer is on: off, not even its index is fetched, and the land
  // beyond the core keeps the core's own cover (no built-up tint).
  // startRing() runs again when the Layers panel switches it on later.
  let natureFull = null; // the full nature layer, once built (buildNatureLayer)
  function startRing() {
    if (tiles || LITE_SCENE) return;
    tiles = createTiles({ renderer, scene, camera, terrain, heightAt, proj, roadLayer: roadHolder, nature: natureFull || natureBase, ground, mobile: LITE, debug });
    // switched on after ready: the governor's current radius (at boot it is
    // applied with the other knobs, as before layers existed)
    if (debug.ready) tiles.setBudgetScale(perf.knobs.radius);
    if (WALK_LOD.on) tiles.setWalkProfile(walkTiersU()); // switched on during a walk
    if (cityRef) tiles.refreshCore(); // the core's built-up channel is already painted
  }
  if (layers.on('ring')) startRing();

  // the landmark positions before the fits: the centre of the OSM outline's
  // box (the fit's pivot), else the point itself
  const bootPts = landmarks.map((l) => {
    const o = footprints?.[l.id]?.outline;
    if (o?.length) {
      const p = o.map((q) => project(q[0], q[1]));
      const x = (Math.min(...p.map((v) => v.x)) + Math.max(...p.map((v) => v.x))) / 2;
      const z = (Math.min(...p.map((v) => v.z)) + Math.max(...p.map((v) => v.z))) / 2;
      return { id: l.id, x, z };
    }
    const c = project(l.lat, l.lon);
    return { id: l.id, x: c.x, z: c.z };
  });
  const home = homeFrom(bootPts);
  camera.position.copy(home.position);
  camera.lookAt(home.target);
  const boot = createBootView(bootPts);
  intro = makeIntro();
  boot.start();
  // a build step that throws later stops the boot view (see the .catch below)
  stopBoot = () => {
    boot.stop();
    intro?.skip();
  };

  // Layers that arrive late (roads, the core's buildings) fade in over a
  // second or so instead of popping into the bare ground. Each fade starts
  // on the first frame that draws after the layer exists; reduced motion
  // shows them at once.
  const fades = [];
  function fadeIn(apply, ms) {
    if (reducedMotion) return apply(1);
    apply(0);
    fades.push({ apply, ms, t0: 0 });
  }
  function stepFades() {
    if (!fades.length) return;
    const now = performance.now();
    for (let i = fades.length - 1; i >= 0; i--) {
      const f = fades[i];
      if (!f.t0) f.t0 = now;
      const k = Math.min(1, (now - f.t0) / f.ms);
      f.apply(k * k * (3 - 2 * k));
      if (k >= 1) fades.splice(i, 1);
    }
  }

  // Fit every landmark to its footprint: the fits level the ground under
  // them (terrain pads), and everything after reads that ground. Yield
  // every ~60 ms, so the boot view keeps drawing.
  // The models are lazy when the baked cache is there (data/fits.json): the fit
  // takes the model-derived numbers from it and builds nothing; the detailed
  // models come from the model worker when the camera nears (landmarks.js).
  // ?lazymodels=0 builds all of them here, as before (A/B tests, screenshots).
  const lazyModels = !!loaded.fits && new URLSearchParams(location.search).get('lazymodels') !== '0';
  let fitCtx;
  let modelClient = null;
  if (lazyModels) {
    // the four big bridges' pad rules hold functions (the terrain calls them):
    // they come from the bridges group, fetched since the start of the page
    const ruleSources = {};
    const withFn = Object.keys(loaded.fits.models).filter((id) => loaded.fits.models[id].fn);
    if (withFn.length) {
      loader.set(0.5, t('Загружаем модели'));
      const bridges = await bridgesGroup;
      for (const id of withFn) ruleSources[id] = bridges[id].rule;
    }
    const meta = createMeta(loaded.fits, ruleSources);
    fitCtx = { project, rawAt: terrain.rawAt, footprints, models: meta.models, baked: (id) => meta.entry(id) };
    modelClient = createModelClient({
      origin: { lat: proj.lat0, lon: proj.lon0 },
      grid: terrain.grid,
      footprints,
      dims: getDims(),
      landmarks: landmarks.map((l) => ({ id: l.id, model: l.model, lat: l.lat, lon: l.lon })),
      specs: Object.fromEntries(Object.entries(loaded.fits.models).map(([id, m]) => [id, m.spec])),
      groupOf: loaded.fits.groups,
    });
  } else {
    const { models } = await import('./models.js');
    fitCtx = { project, rawAt: terrain.rawAt, footprints, models };
  }
  // a landmark on a quay terrace takes the terrace level as its base
  fitCtx.terraceLevel = (x, z) => terraceLevelAt(terrain.pads, x, z);
  debug.lazyModels = lazyModels;
  debug.modelClient = modelClient;
  const fits = [];
  let tYield = performance.now();
  for (const l of landmarks) {
    fits.push(fitLandmark(l, fitCtx));
    if (performance.now() - tYield > 60) {
      await nextFrame();
      tYield = performance.now();
    }
  }
  mark('fits');
  for (const f of fits) {
    const pad = f.fallback ? null : padFor(f);
    if (pad) terrain.addPad(pad);
  }
  ground.userData.applyPads();
  // the pads build up 2.5 m at most: a retaining wall under the edge of any pad that stands higher
  // (folded flat until the landmark's model shows a floor there: onModel below)
  const padWalls = buildPadWalls(terrain, { S: proj.S, inWater: openWaterTest(natureBase?.areas) });
  if (padWalls) {
    scene.add(padWalls);
    debug.padWalls = padWalls.userData.stats;
  }
  natureBase?.rebuildWater(scene); // the pads moved the ground under the banks
  mark('pads');
  // the bridges' decks in the street network ride the models' own base
  setDeckBases(Object.fromEntries(fits.filter((f) => /^ponte-/.test(f.id)).map((f) => [f.id, f.base])));

  // The landmark massing and labels land first, straight after the fits: the
  // boot view already has the sky, the terrain and one pin per landmark, and
  // these give it the city's silhouette and names while the heavier layers
  // (roads, buildings) still build. Progressive start, never a blank screen.
  loader.set(0.58, t('Ставим достопримечательности'));
  await nextFrame();
  const outlines = landmarks.map((l) => footprints?.[l.id]?.outline?.map((q) => project(q[0], q[1])) ?? null);
  // lite scene: only the 12 most important landmarks ever get their detailed model
  // (when selected or filmed); the others stay coloured boxes
  const topIds = new Set([...landmarks].sort((a, b) => (IMPORTANCE[b.id] ?? 3) - (IMPORTANCE[a.id] ?? 3)).slice(0, 12).map((l) => l.id));
  // during a history route a label click is a find-on-map pick (quest.js)
  const marks = buildLandmarks(landmarks, fits, surfaceAt, outlines, (i) => (quest?.active ? quest.mapPick(i) : select(i)), {
    lite: LITE,
    massing: true,
    lazy: lazyModels,
    client: modelClient,
    // a pad wall stands only under the model's own floor: it waits for the model
    onModel: padWalls ? (id, mesh) => padWalls.userData.reveal(id, mesh) : undefined,
    ...(LITE_SCENE ? { liteScene: true, atmosphere, modelAllowed: (it) => topIds.has(it.data.id) } : {}),
  });
  // (the lite scene builds a detailed model only for a selected or filmed landmark, keeps 3)
  const modelBudget = (k) => (LITE_SCENE ? { keep: 3, ahead: 0, idle: 0 } : { keep: k.modelsKeep, ahead: k.modelsAhead, idle: k.modelsIdle });
  marks.setModelBudget(modelBudget(perf.knobs));
  scene.add(marks.group);
  {
    // the lit bridges' lamp points, for the glitter on the river at night
    const lamps = [];
    for (const f of fits) {
      for (const m of f.markers || []) if (m.name === 'bridge-lamp') lamps.push({ x: f.pivot.x + m.pos[0], y: f.pivot.y + m.pos[1], z: f.pivot.z + m.pos[2], w: m.data?.w ?? 1 });
    }
    setBridgeLamps(lamps);
    debug.bridgeLamps = lamps.length;
  }
  debug.landmarks = marks.items.map((it) => ({
    id: it.data.id,
    type: it.type,
    size_m: [+it.fit.sizeM.long.toFixed(1), +it.fit.sizeM.short.toFixed(1), +it.fit.sizeM.height.toFixed(1)],
    bearing: +it.fit.target.bearing.toFixed(1),
    front: +it.fit.frontDeg.toFixed(1),
    uniform: it.fit.uniform,
    height_source: it.fit.heightSource,
    x: +it.x.toFixed(1),
    z: +it.z.toFixed(1),
    base: +it.base.toFixed(2),
    top: +it.top.toFixed(2),
  }));

  mark('landmarks');

  // #quest deep link: the route's card opens now, over the boot view. Its
  // camera flights, the UI hooks and the skyline come with attach() once the
  // city is built (ensureQuest below); until then the card reads and answers.
  // If the chunk is late, the usual path (applyHash) opens the route instead.
  let questEarly = !!questChunk;
  questChunk
    ?.then(({ createQuest }) => {
      if (quest || !questEarly) return;
      const id = new URLSearchParams(location.hash.replace(/^#/, '')).get('quest');
      quest = createQuest({
        camera,
        items: marks.items,
        home,
        reducedMotion,
        city: CITY.id || 'porto',
        atmosphere,
        getLife: () => null,
        forceShow: (set) => marks.setForced(set),
        setTime: (name) => atmosphere.setTime(name, { animate: !reducedMotion }),
        onExit: () => history.replaceState(null, '', location.pathname + location.search),
        onError: (e) => console.warn('[porto] the history route could not open early', e),
      });
      debug.quest = quest;
      mark('questEarly');
      return quest.start(() => questEarly, id).then(() => quest.active && mark('questOpen'));
    })
    .catch(() => {});

  loader.set(0.66, t('Прокладываем улицы'));
  roads = await loaded.roadsReady;
  mark('roadsData');
  await nextFrame();
  // The street ground (porto-041, src/street-ground.js): the network on the
  // plain ground gives each street's profile; the ground in the district takes
  // it, and everything built from here on (the roads' own network, buildings,
  // street furniture, people, the walker) reads that one ground.
  if (sgRect && terrain.district) {
    const t0 = performance.now();
    const net0 = buildNetwork(roads, project, heightAt);
    // the ribbons drape inside the district's faded edge (below)
    const e = SG_EDGE_M * proj.S;
    const dr = terrain.district;
    const drape = { x0: dr.x0 + e, x1: dr.x1 - e, z0: dr.z0 + e, z1: dr.z1 - e };
    const field = buildStreetGround(net0, terrain.district, {
      plazas: plazaRings(net0, proj.S, drape),
      baseAt: terrain.baseAt,
      // a quay terrace keeps its level (streets cross the landmark sites), and
      // so does the bank under a quay deck (under the quay level, 4.5 m above
      // sea level: quays.js lays its decks where the bank is low)
      padInside: (x, z) => terrain.padInside(x, z, true) || terrain.baseAt(x, z) / proj.S + terrain.datum < 4.5,
      S: proj.S,
      lift: RIBBON_LIFT,
      pavedHalf: (w) => pavedHalfOf(w, net0),
    });
    terrain.setStreetGround(field);
    ground.userData.applyStreetGround();
    // the ribbons drape on that ground; the networks built from here on
    // (roads, street furniture, people) are new
    setStreetDrape(drape);
    debug.streetGround = { ...field.stats, ms: Math.round(performance.now() - t0), district: terrain.district };
    mark('streetGround');
    await nextFrame();
  }
  const roadLayer = LITE_SCENE
    ? lite.buildRoadsLite(roads, project, surfaceAt, atmosphere, proj.S)
    : buildRoads(roads, project, heightAt, { waterRibbon: !loaded.nature, lite: LITE, paved: (x, z) => nearTerrace(terrain.pads, x, z, 8 * proj.S) });
  scene.add(roadLayer.group);
  fadeIn((k) => roadLayer.setReveal(k), 1200);
  debug.roadSegments = roadLayer.counts;
  debug.roadNet = roadLayer.net; // tests: the street network the ribbons are drawn from
  debug.roadCells = () => roadLayer.cellStats; // per object: cells, runs, drawn of total


  roadsRef = roadLayer;
  Object.assign(roadHolder, { lines: roadLayer.lines, glows: roadLayer.glows });
  applyGeoLod(camera.position.distanceTo(home.target));
  mark('roads');

  loader.set(0.74, t('Возводим здания'));
  buildings = await loaded.buildingsReady;
  mark('buildingsData');
  // The layers that come after the first full frame are separate chunks
  // (life with traffic, people and weather; the seasons; the MS ring; the
  // quays; the POI list). They start downloading now that the critical data
  // is in, so on a slow link they do not compete with it and are there when
  // the deferred build steps ask for them.
  // (the lite scene has none of them: no life, seasons, MS ring, quays; the POI
  // list loads when the search asks)
  const late = LITE_SCENE
    ? { pois: import('./pois.js') }
    : {
        life: import('./life.js'),
        seasons: import('./seasons.js'),
        ms: import('./buildings-ms.js'),
        quays: import('./quays.js'),
        traffic: import('./traffic-model.js'),
        pois: import('./pois.js'),
      };
  for (const p of Object.values(late)) p.catch((e) => console.warn('[porto] a late layer failed to load', e));
  late.pois.then((m) => m.installPois(debug)).catch(() => {}); // __porto.pois: opening hours for the search
  await nextFrame();
  const cityMasks = {
    outlines: outlines.filter(Boolean),
    bridges: outlines.filter((outline, i) => outline && landmarks[i].id.startsWith('ponte-')),
    plans: fits.filter((f) => !f.fallback).map((f) => f.plan),
  };
  const city = LITE_SCENE
    ? lite.createCityLite({ buildings, project, surfaceAt, atmosphere, S: proj.S, masks: cityMasks, budget: perf.cls === 'P' ? 6500 : 9000 })
    : buildBuildings(buildings, project, heightAt, cityMasks);
  if (LITE_SCENE) {
    // the ground reads the built-up share from the city's coarse blocks
    ground.userData.setBuilt(city.builtAt);
    city.group.userData.updateLod = (camPos, focus) => city.update(focus, camPos.distanceTo(focus));
  }
  scene.add(city.group);
  cityRef = city;
  fadeIn((k) => {
    if (!city.material) return; // empty buildings.json: no material
    city.material.userData.reveal.value = k;
    if (k >= 1 && city.material.defines.BRG_REVEAL !== undefined) {
      // done: the plain shader again (no discard path in the core's fill)
      delete city.material.defines.BRG_REVEAL;
      city.material.needsUpdate = true;
    }
  }, 1500);
  // far start view: no building or landmark shadows in the boot frames either
  // (they are sub-pixel from here; the loop re-enables them when it closes in)
  if (home.position.distanceTo(home.target) >= CAST_NEAR_U) {
    for (const m of city.group.children) m.castShadow = false;
    marks.group.traverse((m) => {
      if (!m.isMesh) return;
      m.userData.castOrig ??= m.castShadow;
      m.castShadow = false;
    });
  }
  debug.buildings = city.stats;
  mark('buildings');
  await nextFrame();
  // the urban tint of the ground; the sites of landmarks in the city get it
  // too, with a 14 m forecourt (the buildings under them are skipped, and a
  // station or a church would stand on a lawn)
  const URBAN_CATS = new Set(['civic', 'religious', 'museum', 'culture', 'education']);
  const forecourt = 14 / METRES_PER_UNIT;
  if (!LITE_SCENE) natureBase?.paintBuilt(
    city.footprints,
    fits.flatMap((f, i) => (f.fallback || !URBAN_CATS.has(landmarks[i]?.category) ? [] : [{ ...f.plan, hu: f.plan.hu + forecourt, hv: f.plan.hv + forecourt }])),
  );
  tiles?.refreshCore();
  mark('built');

  // Woods, parks and water from OSM, the streamed tiles around the core, and
  // life and the seasons on top: built after the first full frame, when the
  // browser is idle (deferLayers below). Until then they are null.
  let nature = null;
  let life = null;
  let seasons = null;
  function buildNatureLayer() {
    // Trees keep off streets, buildings, water and every landmark
    // (outline, fitted plan and model box).
    nature = buildNature({
      base: natureBase,
      data: loaded.nature,
      project,
      heightAt,
      rect: { x0: tb.x0, zN: tb.zN, x1: tb.x1, zS: tb.zS },
      roads,
      buildings: city.footprints,
      avoid: {
        outlines: outlines.filter(Boolean),
        plans: fits.filter((f) => !f.fallback).map((f) => f.plan),
        boxes: marks.items.map((it) => it.realBox || it.box).filter(Boolean),
      },
      // light mode: at most 2500 tree clumps in all, core and streamed tiles
      budget: LITE ? 1200 : 5000,
      streamCap: LITE ? 1300 : undefined,
      mobile: LITE,
    });
    scene.add(nature.group);
    if (nature.landcover) ground.userData.setLandcover(nature.landcover, nature.landRect);
    debug.nature = nature.stats;
    nature.setNearRadius(perf.knobs.natureNearM);
    mark('nature');
    // the streamed woods get their trees (the tiles already run, see below)
    natureFull = nature;
    tiles?.setNature(nature);
  }
  // Microsoft footprints in the OSM gaps, core and ring (buildings-ms.js;
  // ?ms=0 off). Built with the deferred layers below: it is the heaviest of
  // the core passes, so the first interactive frame does not wait on it.
  const msPlans = fits.filter((f) => !f.fallback).map((f) => f.plan);
  let ms = null;
  let msModule = null; // the module, once the deferred step has it
  function createMs() {
    if (ms || !msModule) return;
    ms = msModule.createMsBuildings({ scene, camera, terrain, heightAt, proj, footprints, plans: msPlans, osm: city.footprints, mobile: LITE, lite: LITE, debug });
    if (WALK_LOD.on) ms.setWalkProfile?.(walkTiersU()); // built during a walk
  }
  const lightInfo = { dir: atmosphere.sunDir, color: new THREE.Color(), ambient: new THREE.Color() };
  const _amb = new THREE.Color();

  const routeLayer = createRouteLayer({ project, heightAt, landmarks, items: marks.items });
  scene.add(routeLayer.group);

  const labelRenderer = new CSS2DRenderer({ element: document.getElementById('labels') });
  // The label pass walks only the two groups that hold CSS2D objects (the
  // landmark labels, the route badges), not the whole scene: CSS2DRenderer
  // visits every object it is given and first updates all their matrices,
  // which the frame's WebGL render has just done (it was 9 % of a frame at 4x
  // CPU). Both groups hang straight off the scene, so visibility is the same.
  const labelRoot = new THREE.Object3D();
  labelRoot.matrixWorldAutoUpdate = false;
  Object.defineProperty(labelRoot, 'children', { get: () => [marks.group, routeLayer.group] });

  // The exact home view from the fitted landmarks. The boot view framed the
  // outline centres (a few units off at most): the same `home` object is
  // updated in place, so a running intro lands on the exact view, and a
  // camera still resting at the boot home moves with it.
  {
    const exact = homeFrom(marks.items);
    debug.homeShift = +home.position.distanceTo(exact.position).toFixed(2);
    const atHome = !intro?.active && camera.position.distanceTo(home.position) < 0.01;
    home.target.copy(exact.target);
    home.position.copy(exact.position);
    if (atHome) {
      camera.position.copy(home.position);
      camera.lookAt(home.target);
    }
  }

  // Overview: fit Tibães (west) to Sameiro (east), seen from the south.
  // The target sits left of the landmark centre so the map clears the list.
  // (a city without landmarks yet frames its core bbox instead)
  // pts: [{ x, z, id | data.id }] (boot positions or marks.items)
  function homeFrom(pts) {
    const coreBox = roads.bbox || CITY.core_bbox;
    const coreSW = project(coreBox.s, coreBox.w);
    const coreNE = project(coreBox.n, coreBox.e);
    const xs = pts.length ? pts.map((it) => it.x) : [coreSW.x, coreNE.x];
    const zs = pts.length ? pts.map((it) => it.z) : [coreSW.z, coreNE.z];
    const midX = (Math.min(...xs) + Math.max(...xs)) / 2;
    const midZ = (Math.min(...zs) + Math.max(...zs)) / 2;
    const span = Math.max(...xs) - Math.min(...xs);
    // Phones and other narrow portrait screens start much closer: on the
    // historic centre (cathedral), seen from the west with the eastern hills
    // (Bom Jesus, Sameiro) behind it. The full west-to-east span is
    // unreadable on a 390 px wide screen. The target sits 350 units (1.4 km)
    // in front of the cathedral, so the cathedral lands in the middle of the
    // map strip above the bottom sheet and both sanctuaries clear the header
    // (checked at 390 x 844: cathedral at y 305 of the 47..540 strip).
    const narrow = window.innerWidth <= 900 || window.innerHeight > window.innerWidth;
    // (cities/<id>.json start_view.narrow_landmark: the Sé for Braga)
    const centreId = CITY.start_view.narrow_landmark || CITY.start_view.landmark;
    const centre = pts.find((it) => (it.id ?? it.data?.id) === centreId);
    const phone = narrow && centre;
    const homeOffset = phone
      ? new THREE.Vector3().setFromSphericalCoords(span * 0.3, 1.3, -1.55) // camera west, a little south
      : new THREE.Vector3().setFromSphericalCoords(span * 1.3, 1.0, 0.1);
    const homeTarget = phone
      ? new THREE.Vector3(centre.x, 0, centre.z).addScaledVector(new THREE.Vector3(homeOffset.x, 0, homeOffset.z).normalize(), 350)
      : new THREE.Vector3(midX - span * 0.1, 0, midZ - 60);
    return { target: homeTarget, position: homeTarget.clone().add(homeOffset) };
  }

  // The boot view: its own small render loop (sky, terrain, whatever layer
  // is already built, a gold pin per landmark) until the full loop starts.
  // dt is clamped to 1/30 s, so a long build step slows the intro down
  // instead of making it jump.
  function createBootView(pts) {
    const pinGeo = new THREE.OctahedronGeometry(1, 0);
    pinGeo.scale(0.3, 0.5, 0.3); // unit height, as the landmark pins
    const pinMat = new THREE.MeshBasicMaterial({ color: 0xffc862, transparent: true, opacity: 0.92 });
    pinMat.toneMapped = false;
    const pins = new THREE.InstancedMesh(pinGeo, pinMat, Math.max(1, pts.length));
    pins.count = pts.length;
    pins.frustumCulled = false;
    pins.name = 'boot-pins';
    scene.add(pins);
    const base = pts.map((p) => heightAt(p.x, p.z) + 12); // about a roof above the ground
    const app = document.getElementById('app');
    const _m = new THREE.Matrix4();
    const _p = new THREE.Vector3();
    const _q = new THREE.Quaternion();
    const _s = new THREE.Vector3();
    const _up = new THREE.Vector3(0, 1, 0);
    let raf = 0;
    let last = performance.now();
    let clockB = 0;
    let firstB = true;
    let bw = 0;
    let bh = 0;
    function tick() {
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      const dt = Math.min(Math.max(0, (now - last) / 1000), 1 / 30);
      last = now;
      clockB += dt;
      const w = app.clientWidth;
      const h = app.clientHeight;
      if (w && h && (w !== bw || h !== bh)) {
        bw = w;
        bh = h;
        renderer.setPixelRatio(deviceDpr());
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
      renderer.info.reset();
      intro?.update(dt);
      const camDist = camera.position.distanceTo(home.target);
      applyGeoLod(camDist);
      roadsRef?.setViewDistance(camDist); // the close-range markings stay hidden from far
      const near = THREE.MathUtils.clamp(camDist * 0.004, 0.5, 6);
      if (Math.abs(near - camera.near) > camera.near * 0.1) {
        camera.near = near;
        camera.updateProjectionMatrix();
      }
      camera.userData.focus = home.target;
      atmosphere.update(dt, camera);
      natureBase?.water?.update(dt, null); // the sea moves from the first frame
      stepFades();
      // the fade clock: tiles.js advances it; main.js while the ring layer is off
      if (tiles) tiles.update(dt);
      else BUILDING_UNIFORMS.uClock.value += dt;
      for (let i = 0; i < pts.length; i++) {
        _p.set(pts[i].x, base[i], pts[i].z);
        const H = Math.max(0.05, camera.position.distanceTo(_p) * 0.018);
        _p.y += H * 0.9 + (reducedMotion ? 0 : Math.sin(clockB * 1.6 + i * 1.3) * H * 0.12);
        _q.setFromAxisAngle(_up, reducedMotion ? i : clockB * 0.6 + i);
        _m.compose(_p, _q, _s.set(H, H, H));
        pins.setMatrixAt(i, _m);
      }
      pins.instanceMatrix.needsUpdate = true;
      cullCells();
      renderer.render(scene, camera);
      debug.calls = renderer.info.render.calls;
      debug.triangles = renderer.info.render.triangles;
      if (firstB) {
        firstB = false;
        mark('firstFrame');
        loader.set(1, t('Готово'));
        loader.done();
      }
    }
    return {
      start() {
        if (!raf) raf = requestAnimationFrame(tick);
      },
      stop() {
        cancelAnimationFrame(raf);
        raf = 0;
        scene.remove(pins);
        pinGeo.dispose();
        pinMat.dispose();
      },
    };
  }

  // The opening flight: once per browser session, never over a deep link
  // or under reduced motion. ?intro=1 forces it, ?intro=0 skips it. It
  // starts with the boot view, before the city is built.
  function makeIntro() {
    const param = new URLSearchParams(location.search).get('intro');
    const deep = PLAY || BIKE || /(^|[#&])((place|route|quest)=|(cinema|story|quest|walk|bike)(&|$))/.test(location.hash);
    let seen = false;
    try {
      seen = sessionStorage.getItem('porto-intro') === '1';
    } catch {
      seen = false;
    }
    if (!(param === '1' || param === 'hold' || (param !== '0' && !reducedMotion && !deep && !seen))) return null;
    debug.introDone = false;
    // high over the Cávado side, north of the data edge, looking steeply
    // down across the city: the frame's lower edge still lands on real
    // ground. The swing to the southern overview passes the west.
    const D = tb.zS - tb.zN;
    const startTarget = new THREE.Vector3(home.target.x + 150, 0, tb.zN + 0.35 * D);
    const it = createIntro({
      camera,
      home,
      heightAt,
      start: {
        position: new THREE.Vector3(home.target.x - 420, 2600, tb.zN - 650),
        target: startTarget,
      },
      onDone: () => {
        debug.introDone = true;
        introDoneHook?.();
      },
    });
    debug.intro = it;
    // ?intro=hold: frozen at the start, for tests (debug.intro.seek(k))
    if (param === 'hold') it.seek(0);
    try {
      sessionStorage.setItem('porto-intro', '1');
    } catch {
      // without storage the intro may play again on reload
    }
    return it;
  }

  // ------------------------------------------------------------ effects
  // On by default on desktop; off on phones and under reduced motion.
  // ?fx=1 / ?fx=0 forces it (tests, screenshots). The user's own choice is
  // saved; the automatic low-end downgrade below never is.
  // (classes that draw straight to the canvas never allocate the post targets
  // until the user turns the effects on: effects.js `lazy`)
  const fx = createEffects(renderer, scene, camera, { reducedMotion, lazy: !perf.cfg.fx });
  const fxParam = new URLSearchParams(location.search).get('fx');
  let fxSaved = null;
  try {
    fxSaved = localStorage.getItem('porto-fx');
  } catch {
    fxSaved = null;
  }
  const fxForced = fxParam === '1' || fxParam === '0';
  // classes M, S and P: no post-processing unless ?fx=1; L and XL: on, unless
  // the user saved "off" or prefers reduced motion
  const fxWanted = fxForced ? fxParam === '1' : perf.cfg.fx ? (fxSaved ? fxSaved === 'on' : !reducedMotion) : false;
  const fxButton = document.getElementById('fx-toggle');
  // Emissive things need linear HDR values above the bloom threshold; with
  // effects off they are drawn untone-mapped and keep their plain colours.
  const glowBoost = [];
  function registerGlow(material, k) {
    if (!material?.color || glowBoost.some((g) => g.material === material)) return;
    glowBoost.push({ material, base: material.color.clone(), k });
  }
  registerGlow(marks.pins?.material, 2.8);
  // the gold OSM outlines stay gold under tone mapping instead of going white
  registerGlow(marks.outlineMaterial, 0.62);
  let sized = false; // resize() below has run: the canvas ratio follows the effects switch
  function setFx(on, { save = false, reason = '' } = {}) {
    fx.setEnabled(on);
    if (sized) resize();
    atmosphere.setLinearOutput(on);
    for (const g of glowBoost) g.material.color.copy(g.base).multiplyScalar(on ? g.k : 1);
    roadLayer.setBloom?.(on);
    routeLayer?.setBloom?.(on);
    if (fxButton) {
      fxButton.setAttribute('aria-pressed', String(on));
      fxButton.querySelector('.fx-state').textContent = on ? t('вкл') : t('выкл');
    }
    if (save) {
      try {
        localStorage.setItem('porto-fx', on ? 'on' : 'off');
      } catch {
        // storage may be blocked; the choice lasts for this page
      }
    }
    debug.fx = { enabled: on, reason: reason || (fxForced ? 'url' : fxSaved ? 'saved' : 'default') };
  }
  let userFx = false; // the user's own switch: the governor leaves the effects alone from then on
  fxButton?.addEventListener('click', () => {
    userFx = true;
    setFx(!fx.enabled, { save: true, reason: 'user' });
  });

  // ------------------------------------------------------------ quality knobs
  // The loop that decides is governor.js (p95 frame time, one `pressure` dial
  // from the least visible cut to the most visible; perf.js wires it). This
  // applies what it decides. Every knob has a runtime setter, so moving
  // inside a class, or to the class below, never rebuilds the scene. The
  // structural budgets (tree count, the phone module budgets) follow the
  // class the visit started in.
  const rates = { labelHz: perf.knobs.labelHz, simHz: perf.knobs.simHz };
  let fxGovOff = false; // the governor, not the user, turned the effects off
  function applyKnobs(k, why = '') {
    DPR.cap = perf.cfg.dprCap;
    DPR.scale = k.res; // dynamic resolution: the fastest and least visible cut
    atmosphere.setShadowSize(k.shadow);
    marks.setNearRadiusM(k.landmarkNearM);
    marks.setModelBudget(modelBudget(k));
    marks.setLodBias(1 / Math.max(0.3, k.geo)); // close range: clustered copies sooner
    cityRef?.group.userData.setLodScale?.(k.geo); // close range: detail and roof tiers end nearer
    cityRef?.group.userData.setCapsOnly?.(k.geo <= 0.6); // deepest cut: far tiles are flat tops only
    roadsRef?.setDetailScale?.(k.geo); // close range: markings and sidewalks end nearer
    nature?.setNearRadius(k.natureNearM);
    tiles?.setBudgetScale(k.radius);
    setWaterLiteLive(k.waterLite);
    fx.setPostLevel(Math.min(3, k.post));
    if (!userFx && !fxForced) {
      // post level 4: no composer at all, straight to the canvas
      if (k.post >= 4 && fx.enabled) {
        fxGovOff = true;
        setFx(false, { reason: 'governor' });
      } else if (k.post < 4 && fxGovOff) {
        fxGovOff = false;
        setFx(true, { reason: 'governor' });
      }
    }
    rates.labelHz = k.labelHz;
    rates.simHz = k.simHz;
    debug.governor = { level: k.pressure, cls: perf.cls, res: k.res, dpr: +(k.dpr).toFixed(2), shadow: k.shadow, radiusK: k.radius, post: k.post, geo: k.geo, why };
    if (why) resize();
  }
  debug.governor = { level: 0, cls: perf.cls, res: 1, dpr: perf.cfg.dprCap, shadow: perf.cfg.shadow, radiusK: perf.cfg.tileScale, post: perf.cfg.postLevel };
  // test/debug hook: force a pressure level (0 full .. MAX_PRESSURE cheapest)
  debug.setGovernorLevel = (n) => {
    const p = Math.max(0, Math.min(MAX_PRESSURE, n | 0));
    if (perf.gov) perf.gov.force(perf.cls, p, performance.now());
    else {
      perf.knobs = knobsFor(perf.cls, p);
      applyKnobs(perf.knobs, 'forced');
    }
  };
  debug.perfSystem = perf;
  applyKnobs(perf.knobs); // the class's own baseline, before the first full frame

  // The menu: Auto / Ultra / High / Medium / Low / Potato. A choice inside the
  // same module budget (L with XL, or M with S and P) applies live; across
  // that line the scene is built again, which a reload does cleanly.
  const qualitySel = document.getElementById('quality');
  if (qualitySel) {
    qualitySel.value = perf.mode;
    qualitySel.addEventListener('change', () => {
      const mode = perf.setMode(qualitySel.value);
      const url = new URL(location.href);
      url.searchParams.delete('quality'); // the saved choice must win after a reload
      history.replaceState(null, '', url);
      const target = modeToClass(mode) || perf.detected.cls;
      // (Potato runs the lite scene, the others the full one: crossing that line reloads)
      if (!perf.gov || CLASSES[target].lite !== LITE || (CLASSES[target].scene === 'lite') !== LITE_SCENE) {
        setTimeout(() => location.reload(), 150);
        return;
      }
      perf.mode = mode;
      perf.reason = mode === 'auto' ? 'detected' : 'menu';
      perf.gov.setCeiling(mode === 'auto' ? perf.detected.cls : target, mode === 'auto');
      perf.gov.force(target, 0, performance.now());
    });
  }

  // A lost WebGL context (a phone under memory pressure, a driver reset, a
  // GPU switch): three.js stops drawing and rebuilds its state when the
  // browser hands a context back; what lives only in GPU memory (the
  // environment map) is made again here.
  let lostNotice = null;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lostNotice ??= showNotice('', t('Видеокарта остановилась. Восстанавливаем сцену…'), { toast: true });
    debug.contextLost = (debug.contextLost || 0) + 1;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lostNotice?.remove();
    lostNotice = null;
    atmosphere.rebuildEnv();
    debug.contextRestored = (debug.contextRestored || 0) + 1;
  });

  const indexById = new Map(landmarks.map((l, i) => [l.id, i]));
  const routeById = new Map(routes.map((r) => [r.id, r]));
  let active = -1; // landmark index in the detail panel
  let route = null; // { route, plan, path, box, stopIdx: [] } while a route is shown
  let tour = null; // fly-along driver while it plays
  let cinema = null; // cinema and story modes, created further down
  let story = null;
  let bike = null;
  let bikeLoad = null;
  let walk = null; // walk mode: the street at eye height (walk.js, a lazy chunk)
  let walkLoad = null;
  let game = null; // the discovery game (game.js, a lazy chunk; from braga-3d)
  let gameLoad = null;
  // (quest, questLoad, hasQuest: at the top of start())
  // startMode() numbers each request; a route whose chunk or data arrives
  // after a newer request (or after Esc, cancelQuestLoad) does not start
  let modeRequest = 0;
  let questLoading = false;

  const rig = createCameraRig(camera, canvas, heightAt, {
    reducedMotion,
    bounds: terrain.bounds, // keyboard flight keeps near the terrain rectangle
    onFlightEnd: () => {
      debug.flights++;
    },
    // the streamers load around the destination while the camera is still on its way
    onFlightStart: (target, duration) => {
      tiles?.prefetch(target.x, target.z, duration + 8);
      ms?.prefetch(target.x, target.z, duration + 8);
    },
    // a click or wheel on the map ends whatever drove the camera
    onTourCancel: () => {
      cinema?.stop();
      story?.stop();
      finishTour();
    },
  });
  rig.controls.target.copy(home.target);
  rig.controls.update();
  debug.rig = rig; // scripted views for screenshots: __porto.rig.flyTo(pos, target, s)

  const ui = createUI(landmarks, routes, {
    onSelect: (i) => select(i),
    onClose: () => close(),
    onBack: () => close(),
    onStep: (d) => step(d),
    onFilter: (hidden) => {
      marks.setHiddenCategories(hidden);
      if (active >= 0 && hidden.has(landmarks[active].category)) close();
    },
    onRouteSelect: (id) => openRoute(id),
    onRouteClose: () => exitRoute(),
    onStopClick: (k) => select(route.stopIdx[k]),
    onPlayToggle: () => (tour ? stopTour() : startTour()),
    onPanorama: (p, from) => panorama.open(p, from),
    onShare: () => share(),
    // callout card: «Подробнее» opens the full panel; «360°» the viewer
    // (an image) or the panel's 360° tab (a video)
    onMore: () => showPanel(),
    onWalkHere: (place) => walkHere(place),
    onPanoCallout: (p, from) => {
      if (p.type === 'image') panorama.open(p, from);
      else {
        showPanel();
        ui.selectTab('pano');
      }
    },
  });

  // ------------------------------------------------------------ search
  const search = createSearch({
    landmarks,
    routes,
    roads,
    project,
    heightAt,
    scene,
    camera,
    rig,
    renderer,
    reducedMotion,
    onPlace: (i) => {
      if (route) exitRoute();
      select(i);
    },
    onRoute: (id) => openRoute(id),
    toast: (msg, ms) => ui.toast(msg, ms),
    isBlocked: () => !!(cinema?.active || story?.active || intro?.active || game?.active || quest?.active || walk?.active),
  });
  debug.search = search;

  // ------------------------------------------------------------ render loop control
  let paused = false;
  const panorama = createPanorama({
    reducedMotion,
    onOpen: () => pauseLoop(),
    onClose: () => resumeLoop(),
  });

  // ------------------------------------------------------------ hash
  function setHash(h) {
    const url = location.pathname + location.search + (h ? `#${h}` : '');
    if (url !== location.pathname + location.search + location.hash) history.replaceState(null, '', url);
  }
  // #place=<id> or #route=<id>, plus time= and the weather (weather= or
  // live=1, from live.js) when they differ from the default
  function currentHash() {
    const parts = [];
    // the history routes keep #quest=<id> (or #quest) while they run (a reload resumes)
    if (bike?.active) parts.push('bike');
    else if (walk?.active) parts.push('walk');
    else if (game?.active) parts.push('game');
    else if (quest?.active) parts.push(quest.hash);
    else if (route) parts.push(`route=${route.route.id}`);
    else if (active >= 0) parts.push(`place=${landmarks[active].id}`);
    // a history route shows daylight but the link keeps the visitor's own light
    const held = quest?.heldLight;
    const time = held ? held.time : atmosphere.time;
    if (time !== START_TIME) parts.push(`time=${time}`);
    // until life and the seasons exist (deferLayers), keep what the link said
    const was = life && seasons ? null : new URLSearchParams(location.hash.replace(/^#/, ''));
    if (life) {
      const h = held ? held.hash : debug.life?.live.hash;
      if (h) parts.push(h);
    } else for (const k of ['weather', 'live']) if (was.has(k)) parts.push(`${k}=${was.get(k)}`);
    if (seasons) {
      if (debug.season && debug.season !== debug.seasons?.today) parts.push('season=' + (debug.season === 'fall' ? 'autumn' : debug.season));
    } else if (was.has('season')) parts.push(`season=${was.get('season')}`);
    return parts.join('&');
  }
  function applyHash() {
    const q = new URLSearchParams(location.hash.replace(/^#/, ''));
    const tm = q.get('time');
    // (while a history route shows daylight, the hash carries the visitor's
    // held light: that one is not a new choice)
    const heldTime = quest?.heldLight?.time;
    if (tm && TIMES.includes(tm) && tm !== atmosphere.time && tm !== heldTime) setTime(tm, { writeHash: false });
    // #cinema, #story and #quest open the guided modes
    if (q.has('cinema')) return void (cinema.active || startMode('cinema'));
    if (q.has('story')) return void (story.active || startMode('story'));
    if (q.has('bike')) return void (bike?.active || (walk?.active ? getOnBike() : startMode('bike')));
    if (q.has('walk')) return void (walk?.active || startMode('walk'));
    if (q.has('game')) return void (game?.active || startMode('game'));
    walk?.stop(); // the link no longer says #walk (Back)
    game?.stop(); // nor #game
    if (q.has('quest') && hasQuest) return void (quest?.active ? quest.open(q.get('quest')) : startMode('quest', q.get('quest')));
    cancelQuestLoad();
    const r = q.get('route');
    const p = q.get('place');
    if (r) {
      if (routeById.has(r)) {
        if (route?.route.id !== r) openRoute(r);
      } else console.warn(`[porto] #route=${r}: no such route`);
    } else if (p) {
      if (!indexById.has(p)) console.warn(`[porto] #place=${p}: no such place`);
      else if (indexById.get(p) !== active) select(indexById.get(p));
    }
  }

  // Real scale is the only view: every model is 1:1 (fit.js), never scaled.
  // The key of the old diorama switch is dropped.
  try {
    localStorage.removeItem('porto-scale');
  } catch {
    // storage may be blocked
  }

  // ------------------------------------------------------------ time of day
  // morning, day, sunset (default: golden hour), night. Saved in
  // localStorage and, when not the default, in the hash as time=.
  const timeButtons = [...document.querySelectorAll('#time-switch [data-time]')];
  function setTime(name, { animate = !reducedMotion, writeHash = true, persist = true } = {}) {
    if (!TIMES.includes(name)) name = START_TIME;
    for (const b of timeButtons) b.setAttribute('aria-pressed', String(b.dataset.time === name));
    atmosphere.setTime(name, { animate });
    // only a choice is saved: the start-up call must not turn the city's
    // default into a "choice" that hides a later change of default_time
    if (persist) {
      try {
        localStorage.setItem('porto-time', name);
      } catch {
        // storage may be blocked; the hash still carries the choice
      }
    }
    debug.time = name;
    if (writeHash) setHash(currentHash());
  }
  for (const b of timeButtons) b.addEventListener('click', () => setTime(b.dataset.time));
  {
    let saved = null;
    try {
      saved = localStorage.getItem('porto-time');
    } catch {
      saved = null;
    }
    const fromHash = new URLSearchParams(location.hash.replace(/^#/, '')).get('time');
    const initial = fromHash || saved || START_TIME;
    if (quest?.heldLight) {
      // an early history route already shows daylight: the visitor's own
      // light waits behind it and comes back on exit
      for (const b of timeButtons) b.setAttribute('aria-pressed', String(b.dataset.time === (TIMES.includes(initial) ? initial : START_TIME)));
      quest.holdTime(TIMES.includes(initial) ? initial : START_TIME);
    } else setTime(initial, { animate: false, writeHash: false, persist: false });
  }
  debug.setTime = setTime;

  async function share() {
    const url = location.href.split('#')[0].replace(/\?$/, '') + (currentHash() ? `#${currentHash()}` : '');
    let ok = false;
    try {
      await navigator.clipboard.writeText(url);
      ok = true;
    } catch {
      // fallback for browsers without the async clipboard or without permission
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
      document.body.append(ta);
      ta.select();
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      ta.remove();
    }
    debug.lastShare = url;
    ui.toast(ok ? `${t('Ссылка скопирована:')} ${url.replace(/^https?:\/\//, '')}` : `${t('Скопируйте ссылку:')} ${url}`, ok ? 2600 : 6000);
  }

  // ------------------------------------------------------------ places
  function stopPos(i) {
    if (!route) return null;
    const k = route.stopIdx.indexOf(i);
    return k >= 0 ? `${k + 1} / ${route.stopIdx.length}` : null;
  }

  // A place opens as the callout card next to its building (C1). The full
  // panel comes with «Подробнее», and stays while it is open (arrows step
  // through it). Inside a route the panel opens at once, as before: the
  // route panel holds the right-hand side.
  function select(i) {
    if (i == null || i < 0) return;
    if (tour) stopTour();
    active = i;
    marks.setActive(i);
    if (route || ui.isOpen()) showPanel();
    else {
      ui.callout.show(landmarks[i]);
      ui.markActive(i);
    }
    frameActive();
    setHash(currentHash()); // a shown route keeps #route=, else #place=
  }

  function showPanel() {
    if (active < 0) return;
    const vis = ui.visibleIndices();
    ui.callout.hide();
    ui.show(active, {
      pos: stopPos(active) || `${vis.indexOf(active) + 1} / ${vis.length}`,
      back: route ? t('к маршруту') : null,
    });
  }

  // Where the subject should land on screen. Callout, desktop: in the free
  // map between the list and the card's side; phones: in the strip above
  // the docked card. With the full panel: the old framing.
  function calloutFocus() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    if (!ui.callout.open) return null;
    if (W <= 900) {
      const cardTop = H - (ui.callout.size.h || 170) - 24;
      return { x: W / 2, y: 70 + (cardTop - 70) * 0.5, fill: Math.max(0.3, (cardTop - 90) / H) };
    }
    // Desktop: the free map area is split in two: the subject on the left
    // (a disc of sw px across), the card on the right of it, 24 px between.
    // The subject centre sits at the left share; placeCallout() puts the
    // card at the subject's edge, so the card never lies on the subject.
    const side = document.querySelector('.side')?.getBoundingClientRect();
    const left = (side?.right ?? 0) + 16;
    const freeW = W - 24 - left;
    const cardW = ui.callout.size.w || 360;
    const sw = Math.min(0.62 * H, Math.max(0.3 * H, freeW - cardW - 24));
    const slack = Math.max(0, freeW - cardW - 24 - sw);
    return { x: left + sw / 2 + slack * 0.3, y: H * 0.54, fill: sw / H };
  }

  function frameActive() {
    const it = marks.items[active];
    if (!it) return;
    rig.frame(it.box, { panelOpen: true, bearing: it.viewBearing, base: it.draped ? null : it.base, focus: calloutFocus(), orbit: (15 * Math.PI) / 180 });
  }

  function close() {
    if (active < 0) return;
    active = -1;
    ui.hide();
    ui.callout.hide();
    marks.setActive(-1);
    if (route) ui.reopenRoute();
    setHash(currentHash());
  }

  function step(d) {
    const vis = route ? route.stopIdx : ui.visibleIndices();
    if (!vis.length) return;
    const pos = vis.indexOf(active);
    const next = pos < 0 ? (d > 0 ? 0 : vis.length - 1) : (pos + d + vis.length) % vis.length;
    select(vis[next]);
  }

  // ------------------------------------------------------------ routes
  // The part of the screen the panels leave for the map, in CSS px.
  // Desktop: between the side list and the right panel, below the header.
  // Mobile: above the bottom sheet.
  function freeView() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const side = document.querySelector('.side').getBoundingClientRect();
    if (W > 900) return { left: side.right + 12, right: W - 440, top: 90, bottom: H - 20 };
    return { left: 0, right: W, top: 70, bottom: H * 0.36 };
  }

  function setDim(onRoute) {
    for (const it of marks.items) it.labelEl.classList.toggle('is-dim', !!onRoute && !onRoute.has(it.index));
    // model and pin dimming lives in landmarks.js; use it when it exists
    marks.setDimmed?.(onRoute);
  }

  function openRoute(id) {
    const r = routeById.get(id);
    if (!r) return;
    if (tour) stopTour();
    ui.callout.hide();
    if (active >= 0) {
      active = -1;
      ui.hide();
      marks.setActive(-1);
    }
    const built = routeLayer.show(r);
    route = { ...built, stopIdx: r.stops.map((s) => indexById.get(s.landmark_id)) };
    setDim(new Set(route.stopIdx));
    ui.setView('routes');
    ui.showRoute(r, built.plan);
    rig.fitBox(built.box, freeView());
    setHash(currentHash()); // route=, plus time= / weather= when set
    debug.route = { id, stops: route.stopIdx.length, total: +built.path.total.toFixed(0), points: built.path.xyz.length, lines: routeLayer.group.children.filter((c) => c.isLine2).length };
  }

  function exitRoute() {
    if (!route) return;
    if (tour) stopTour();
    route = null;
    routeLayer.clear();
    setDim(null);
    ui.callout.hide();
    if (active >= 0) {
      active = -1;
      ui.hide();
      marks.setActive(-1);
    }
    ui.hideRoute();
    setHash(currentHash());
    debug.route = null;
  }

  function pulseLabel(i) {
    for (const it of marks.items) it.labelEl.classList.toggle('is-pulse', it.index === i);
  }

  function startTour() {
    if (!route) return;
    if (active >= 0) close();
    ui.reopenRoute();
    tour = createFlyAlong(route.path, {
      reducedMotion,
      heightAt,
      lateral: window.innerWidth > 900 ? 0.3 : 0,
      onStop: (k) => {
        ui.setStopActive(k);
        if (!reducedMotion) {
          routeLayer.pulse(k);
          pulseLabel(route.stopIdx[k]);
        }
        debug.tourStops = (debug.tourStops || 0) + 1;
      },
      onEnd: () => finishTour(),
    });
    rig.drive(tour);
    ui.setPlaying(true);
    debug.tour = tour;
    debug.tourStops = 0;
  }

  function finishTour() {
    if (!tour) return;
    tour = null;
    ui.setPlaying(false);
    routeLayer.pulse(-1);
    pulseLabel(-1);
  }

  function stopTour() {
    rig.stopDrive();
    finishTour();
  }

  // ------------------------------------------------------------ cinema, story
  // Two guided modes that drive the camera through the rig (tour.js,
  // story.js). Both hide the panels, change the time of day as they go and
  // put it back on exit; the hash says #cinema or #story while they run.
  // The flight-clearance grid is made the first time a guided mode asks for
  // it (it needs the landmark boxes and the pads, both final by then); the
  // building list itself was let go after the core was built.
  buildings = null;
  let skyGrid = null;
  const skyOf = () => (skyGrid ??= createSkyline({ rects: city.skyRects, buildings: null, project, heightAt, boxes: marks.items.map((it) => it.realBox) }));
  const sky = {
    at: (x, z, r) => skyOf().at(x, z, r),
    get size() {
      return skyOf().size;
    },
  };
  const modeTime = (name) => {
    atmosphere.setTime(name, { animate: !reducedMotion });
    debug.time = name;
  };
  const modeCtx = {
    camera,
    rig,
    items: marks.items,
    sky,
    heightAt,
    home,
    reducedMotion,
    setTime: modeTime,
    getTime: () => atmosphere.time,
    prefetch: (i) => marks.prefetch(i), // lazy models: the next shot's landmark is built ahead
    onExit: () => {
      setTime(atmosphere.time, { writeHash: false }); // buttons and storage follow
      setHash(currentHash());
    },
  };
  cinema = createCinema(modeCtx);
  const storyLabels = (ids) => {
    const on = new Set(ids);
    for (const it of marks.items) it.labelEl.classList.toggle('is-story-focus', on.has(it.data.id));
    for (const it of marks.items) if (on.has(it.data.id)) marks.prefetch(it.index);
  };
  story = createStory({
    ...modeCtx,
    load: loadStory,
    // AI chapter pictures (public/art): not on the lite, P and S classes, nor with ?art=0
    art: !perf.lite && perf.cls !== 'P' && perf.cls !== 'S' && new URLSearchParams(location.search).get('art') !== '0',
    onFocus: storyLabels,
    onExit: () => {
      storyLabels([]);
      modeCtx.onExit();
    },
    onError: () => {
      ui.toast(t('Не удалось загрузить историю'), 4000);
      setHash(currentHash());
    },
  });
  // History routes: a few landmarks each, one task per stop (quest.js,
  // data/quest.json). The chunk and the data load on the first use.
  const questCtx = () => ({
    ...modeCtx,
    city: CITY.id || 'porto',
    atmosphere,
    getLife: () => life,
    // a find-on-map task's candidates show whatever the category filter
    forceShow: (set) => marks.setForced(set),
    // the route puts the visitor's light back itself (live mode too);
    // nothing is saved, so the city's default time stays a default
    onExit: () => setHash(currentHash()),
    onFocus: storyLabels,
    onEnter: () => {
      ui.callout.hide();
      if (active >= 0) close();
    },
    onPlace: (i) => select(i),
    onRoute: () => setHash(currentHash()),
    onError: () => {
      ui.toast(t('Не удалось загрузить маршрут'), 4000);
      setHash(currentHash());
    },
  });
  function ensureQuest() {
    if (quest) return Promise.resolve(quest);
    questLoad ??= (questChunk || import('./quest.js'))
      .then(({ createQuest }) => {
        quest ??= createQuest(questCtx());
        debug.quest = quest;
        return quest;
      })
      .catch((error) => {
        questLoad = null;
        throw error;
      });
    return questLoad;
  }
  // Esc or a hash edit while the route still loads: stay on the map
  function cancelQuestLoad() {
    if (!questLoading) return false;
    questLoading = false;
    modeRequest++;
    setHash(currentHash());
    return true;
  }
  // an early route (#quest deep link) gets the camera, the skyline and the
  // UI hooks now; a chunk that comes after this point takes the usual path
  questEarly = false;
  quest?.attach(questCtx());
  if (hasQuest) {
    const questBtn = document.createElement('button');
    questBtn.type = 'button';
    questBtn.className = 'tool mode-btn';
    questBtn.id = 'quest-toggle';
    questBtn.setAttribute('aria-controls', 'quest');
    questBtn.title = t('Откройте исторический Порту: маршруты с заданием на каждой остановке');
    questBtn.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8l1.6 3.5 3.8.4-2.8 2.6.8 3.8L8 10.2 4.6 12.1l.8-3.8-2.8-2.6 3.8-.4z" /></svg><span class="mode-label">${t('Исторические маршруты')}</span>`;
    mountTool(questBtn, 'modes', { closes: true });
    questBtn.addEventListener('click', () => (quest?.active ? quest.stop() : startMode('quest')));
  }
  // Walk mode: the street at eye height (walk.js, a lazy chunk with the GLB
  // walker and the GLB passers-by). The walker stops at the outlines of the
  // buildings and of the landmark models; a landmark people walk on (a quay,
  // a square, a garden) is not solid.
  const WALK_OPEN = new Set(CITY.walk_open_landmarks || []);
  const WALK_PLAN = new Set(CITY.walk_plan_landmarks || []);
  let crowdModels = null; // crowd-models.js, from the walk chunk
  // the street layer's crowds (porto-streetscape.js, street-kit.js)
  const streetCrowds = () => [life?.street?.porto?.people, life?.street?.kit?.crowd].filter(Boolean);
  // their paths are the walk lanes: where a walk may start ({ X, Z, Y })
  let walkLanes = null;
  let walkLanesFrom = 0;
  let walkWater = null;
  function streetForWalk() {
    const crowds = streetCrowds();
    if (!crowds.length) return null;
    if (!walkLanes || walkLanesFrom !== crowds.length) {
      const X = [], Z = [], Y = [];
      for (const c of crowds) {
        for (const p of c.paths) {
          for (let k = 0; k < p.x.length; k++) {
            X.push(p.x[k]);
            Z.push(p.z[k]);
            Y.push(p.y?.[k] ?? heightAt(p.x[k], p.z[k]));
          }
        }
      }
      walkLanes = { X: Float32Array.from(X), Z: Float32Array.from(Z), Y: Float32Array.from(Y) };
      walkLanesFrom = crowds.length;
    }
    return { lanes: walkLanes };
  }
  // the close passers-by become rigged models once walk mode has loaded
  function attachCrowdModels() {
    if (!crowdModels) return;
    for (const c of streetCrowds()) if (!c.models) c.attachModels(crowdModels, (x, z, y) => walk.surfaceAt(x, z, y), (x, z) => walk.free(x, z), () => walk.obstacles);
  }
  // The quay terraces (quays.js) and the street crowds come with the
  // deferred layers: a walk asked for at load (/play, #walk) waits for them,
  // or the Ribeira quay would read as open river. 20 s at most.
  function afterStreet() {
    const t0 = performance.now();
    return new Promise((done) => {
      const check = () => {
        if (LITE_SCENE || (debug.quays && life?.street?.porto) || performance.now() - t0 > 20000) done();
        else setTimeout(check, 250);
      };
      check();
    });
  }
  // The walk profile (porto-034, walk-lod.js): what walk mode changes for
  // speed, applied in onEnter and reverted in onExit. Every way out of the
  // walk (Go up, Esc, a place card, Back or a hash edit, another mode) runs
  // walk.stop(), which calls onExit; revert() is idempotent. ?walklod=0
  // keeps the old behaviour.
  //   - the ring, the MS buildings and the core: a 1.5 km radius, far boxes
  //     from 1 km, roof-only houses from 1.5 km (instead of 3 / 4 / 6 km);
  //   - the camera far plane at 5 km (from 64 km), everything fading into
  //     the fog colour from 0.6 to 0.95 of it (scene.js fogFarFade, which
  //     the atmosphere's apply() never rewrites); the sky sphere inside it;
  //   - shadows only from meshes within 400 m of the walker (walkCasts);
  //   - the governor ignores the 2 s after the switch (the tile refetch).
  const WALK_LOD_OFF = new URLSearchParams(location.search).get('walklod') === '0';
  const walkProfile = {
    saved: null,
    apply() {
      if (WALK_LOD_OFF || LITE_SCENE || this.saved) return;
      this.saved = { far: camera.far, sky: atmosphere.sky.scale.x };
      const p = walkCamFollow();
      Object.assign(WALK_LOD, { on: true, x: p.x, z: p.z });
      camera.far = WALK_FAR_U;
      camera.updateProjectionMatrix();
      Object.assign(FOG_UNIFORMS.fogFarFade.value, { x: 0.6 * WALK_FAR_U, y: 0.95 * WALK_FAR_U, z: 1 });
      atmosphere.sky.scale.setScalar(0.9 * WALK_FAR_U);
      const tiers = walkTiersU();
      tiles?.setWalkProfile(tiers);
      ms?.setWalkProfile?.(tiers);
      cityRef?.group.userData.setFarTier?.(tiers);
      perf.holdGovernor?.(2000);
      debug.walkLod = true;
    },
    revert() {
      if (!this.saved) return;
      const s = this.saved;
      this.saved = null;
      WALK_LOD.on = false;
      camera.far = s.far;
      camera.updateProjectionMatrix();
      Object.assign(FOG_UNIFORMS.fogFarFade.value, { x: 0, y: 0, z: 0 });
      atmosphere.sky.scale.setScalar(s.sky);
      tiles?.setWalkProfile(null);
      ms?.setWalkProfile?.(null);
      cityRef?.group.userData.setFarTier?.(null);
      perf.holdGovernor?.(2000);
      debug.walkLod = false;
    },
  };
  // the walker's position for walkCasts (the camera before the walk has one)
  const walkCamFollow = () => (walk?.active ? walk.position : camera.position);
  debug.walkProfile = walkProfile;
  // tests: the settings the walk profile touches, to compare before and after
  debug.lodSnapshot = () => ({
    far: camera.far,
    fogDensity: scene.fog?.density ?? null,
    farFade: { ...FOG_UNIFORMS.fogFarFade.value },
    sky: atmosphere.sky.scale.x,
    walkLod: WALK_LOD.on,
    tiles: tiles?.lodSettings ?? null,
    ms: ms?.lodSettings ?? null,
    core: cityRef?.group.userData.farTier?.() ?? null,
  });
  function ensureWalk() {
    if (walk) return Promise.resolve(walk);
    walkLoad ??= Promise.all([import('./walk.js'), import('./crowd-models.js')])
      .then(([{ createWalk }, { createCrowdModels }]) => {
        crowdModels = createCrowdModels;
        // a model drawn over its fitted plan, larger than the OSM outline (the
        // Ribeira house row): the plan's rectangle blocks too
        const planRect = (p) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [p.cx + p.ux * p.hu * a - p.uz * p.hv * b, p.cz + p.uz * p.hu * a + p.ux * p.hv * b]);
        const walkPolys = landmarks.flatMap((l, i) => {
          if (WALK_OPEN.has(l.id)) return [];
          const plan = WALK_PLAN.has(l.id) && fits[i] && !fits[i].fallback ? [planRect(fits[i].plan)] : [];
          return outlines[i] ? [outlines[i], ...plan] : plan;
        });
        walk = createWalk({
          camera,
          rig,
          heightAt,
          dom: canvas,
          scene,
          polys: [...city.footprints, ...walkPolys],
          places: () => marks.items.map((it, i) => ({ i, name: it.labelEl.textContent, x: it.center.x, z: it.center.z, outline: outlines[i] })),
          street: streetForWalk,
          solidModels: (CITY.walk_model_landmarks || []).map((id) => `landmark-${id}`),
          // the card belongs to the map view: the walk ends, then the place opens
          onPlace: (i) => select(i),
          reducedMotion,
          night: () => atmosphere.night,
          bounds: terrain.bounds,
          // the river, the ponds and the docks (nature.json water areas)
          water: () => (walkWater ??= natureBase?.areas.filter((a) => a.k === 'water').map((a) => a.rings[0]) ?? null),
          // HUD: the place chip opens a sheet with the landmark's own line and photo
          hud,
          placeInfo: hud ? (i) => {
            const l = landmarks[i];
            return l ? { name: l.name, short: l.short || '', image: l.image ? thumbUrl(l.image) : null } : null;
          } : null,
          onEnter: () => {
            document.body.classList.add('is-walk');
            hud?.setMode('walk');
            if (hud) ui.setToastSink((msg, o) => hud.say(msg, o));
            mapLines(false);
            attachCrowdModels();
            // at a walk's pace a shadow map every other frame is not seen
            atmosphere.setShadowEvery?.(2);
            walkProfile.apply();
            hud?.action.set({ id: 'bike-ride', label: t('На велосипед'), kbd: 'E', onPress: getOnBike });
          },
          onExit: () => {
            walkProfile.revert();
            document.body.classList.remove('is-walk');
            if (hud) ui.setToastSink(null);
            hud?.setMode('map');
            mapLines(true);
            atmosphere.setShadowEvery?.(1);
            modeCtx.onExit();
          },
        });
        // an open sheet covers an edge: the view shifts so the walker stays in the free part
        hud?.onInset((r) => walk?.setViewInset(r));
        debug.walk = walk;
        return walk;
      })
      .catch((error) => {
        walkLoad = null;
        throw error;
      });
    return walkLoad;
  }
  function ensureBike() {
    if (bike) return Promise.resolve(bike);
    bikeLoad ??= Promise.all([ensureWalk(), import('./bike.js')])
      .then(([, { createBike }]) => {
        bike = createBike({
          walk,
          scene,
          net: buildNetwork(roads, project, heightAt),
          hud,
          starts: CITY.bike_starts || [],
          project,
          reducedMotion,
          onChange: () => setHash(currentHash()),
        });
        debug.bike = bike;
        return bike;
      })
      .catch((error) => {
        bikeLoad = null;
        throw error;
      });
    return bikeLoad;
  }
  function getOnBike() {
    return ensureBike().then((b) => b.ride()).catch(() => ui.toast(t('Не удалось загрузить велосипед'), 4000));
  }
  function startRide(walker, rider, arg) {
    const overview = camera.position.distanceTo(rig.controls.target) > 250;
    const first = !arg?.at && overview ? CITY.bike_starts?.[0] : null;
    const at = arg?.at ?? (first ? project(first.lat, first.lon) : rig.controls.target);
    const heading = first?.headingDeg == null ? (arg?.heading ?? null) : (first.headingDeg * Math.PI) / 180;
    if (!walker.start(at, heading, true, false)) return false;
    if (first) return rider.ride(heading) && rider.rideFrom(first);
    const lane = rider.laneFor(at, heading);
    if (lane) walker.teleport(lane.x, lane.z);
    return rider.ride(lane?.heading ?? heading);
  }
  // The glowing road lines and the gold outlines of the places belong to the
  // map view; from the street they hang in the air
  function mapLines(on) {
    marks.outlineMaterial.visible = on;
    for (const o of roadsRef?.group?.children || []) {
      if (o.isLineSegments2 && o.name !== 'road-water' && o.name !== 'road-tunnel-hint') o.visible = on;
    }
  }
  const walkBtn = document.createElement('button');
  walkBtn.type = 'button';
  walkBtn.className = 'tool mode-btn';
  walkBtn.id = 'walk-toggle';
  walkBtn.title = t('Прогулка по улицам на уровне глаз');
  walkBtn.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8.6" cy="2.9" r="1.4" /><path d="M8.2 5.2 6.4 9l1.9 1.6.6 3.4M6.4 9l-1.5 4.9M8.2 5.2l2.4 1.9 1.6.3M7.6 6.3 5.4 7.2l-.6 1.9" /></svg><span class="mode-label">${t('Пешком')}</span>`;
  mountTool(walkBtn, 'modes', { closes: true });
  walkBtn.addEventListener('click', () => (walk?.active ? walk.stop() : startMode('walk')));
  const bikeBtn = document.createElement('button');
  bikeBtn.type = 'button';
  bikeBtn.className = 'tool mode-btn';
  bikeBtn.id = 'bike-toggle';
  bikeBtn.title = t('По городу на велосипеде');
  bikeBtn.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="3.8" cy="10.6" r="2.7" /><circle cx="12.2" cy="10.6" r="2.7" /><path d="M3.8 10.6 6.4 5.4h3.4l2.4 5.2M6.4 5.4l2 5.2H3.8M9.2 3.4h1.9" /></svg><span class="mode-label">${t('Велосипед')}</span>`;
  mountTool(bikeBtn, 'modes', { closes: true });
  bikeBtn.addEventListener('click', () => startMode('bike'));
  // The discovery game (game.js, from braga-3d): a drone's-eye hunt for six
  // shards, one over each landmark listed in data/game.json, in fog of war.
  // A lazy chunk, made on the first click or #game.
  async function ensureGame() {
    if (game) return game;
    if (!gameLoad) {
      gameLoad = import('./game.js').then(({ createGame }) => {
        game = createGame({
          scene,
          camera,
          rig,
          heightAt,
          items: marks.items,
          terrain,
          sky,
          project,
          atmosphere,
          ui,
          home,
          reducedMotion,
          debug,
          city: CITY.id || 'porto',
          onTouchFlight: (input) => flyKeys?.setPadInput(input),
          setTime: (name) => modeTime(name),
          // the game HUD mounts into the shell's slots
          shell: hud,
          onEnter: () => {
            document.body.classList.add('is-game');
            // before the game HUD's show(), which sets the objective
            hud?.setMode('game');
          },
          onExit: () => {
            document.body.classList.remove('is-game');
            hud?.setMode('map');
            modeCtx.onExit();
          },
        });
        debug.game = game;
        return game;
      }).catch((error) => {
        gameLoad = null;
        throw error;
      });
    }
    return gameLoad;
  }
  const gameBtn = document.createElement('button');
  gameBtn.type = 'button';
  gameBtn.className = 'tool mode-btn';
  gameBtn.id = 'game-toggle';
  gameBtn.setAttribute('aria-controls', 'game');
  gameBtn.title = t('Азулежу: охота за осколками по городу');
  gameBtn.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 3.5h11v9h-11z" /><path d="M5.2 6.3h1.4M5.2 9.4h3.6M11.6 5.4v3.4" /></svg><span class="mode-label">${t('Игра')}</span>`;
  mountTool(gameBtn, 'modes', { closes: true });
  gameBtn.addEventListener('click', () => (game?.active ? game.stop() : startMode('game')));
  // "Walk here" on a place card: walk mode at the nearest free lane to the
  // place, facing it (walk.start snaps to a lane)
  function walkHere(place) {
    const req = walkRequest(place, project);
    if (!req) return false;
    startMode('walk', { at: req.at });
    return true;
  }
  debug.walkHere = walkHere;
  // arg: the history route's id (#quest=<id>); for walk, { at, heading }
  function startMode(name, arg) {
    const request = ++modeRequest;
    questLoading = false;
    if (intro?.active) intro.skip();
    if (tour) stopTour();
    if (active >= 0) close();
    if (route) exitRoute();
    ui.setLegend(false);
    ui.tools.set(false, { focus: false });
    ui.atmo.close();
    search.close();
    flyKeys.reset();
    if (name !== 'quest') quest?.stop();
    if (name !== 'walk' && name !== 'bike') walk?.stop();
    if (name !== 'game') game?.stop();
    if (name === 'game') {
      cinema.stop();
      story.stop();
      setHash(name);
      ensureGame()
        .then((instance) => {
          if (request !== modeRequest) return;
          instance.start();
          setHash(currentHash()); // #game, and the time and weather the link carries
        })
        .catch(() => {
          if (request !== modeRequest) return;
          ui.toast(t('Не удалось загрузить игру'), 4000);
          setHash(currentHash());
        });
      return;
    }
    if (name === 'bike') {
      cinema.stop();
      story.stop();
      Promise.all([ensureWalk(), ensureBike(), afterStreet()])
        .then(([walker, rider]) => {
          if (request !== modeRequest) return;
          if (!startRide(walker, rider, arg)) ui.toast(t('Здесь нет улицы рядом. Выберите другое место.'), 4000);
          setHash(currentHash());
        })
        .catch(() => {
          if (request !== modeRequest) return;
          ui.toast(t('Не удалось загрузить велосипед'), 4000);
          setHash(currentHash());
        });
      return;
    }
    if (name === 'walk') {
      cinema.stop();
      story.stop();
      Promise.all([ensureWalk(), afterStreet()])
        .then(([instance]) => {
          if (request !== modeRequest) return;
          // From the city overview (a link straight to #walk, or the button
          // before any zoom) the view target is no chosen place: the walk
          // starts on the Ribeira quay (cities/porto.json walk_start), as
          // the /play page does. From a close view it starts where the
          // camera looks.
          const overview = camera.position.distanceTo(rig.controls.target) > 250;
          const ws = !arg?.at && overview ? CITY.walk_start : null;
          const at = arg?.at ?? (ws ? project(ws.lat, ws.lon) : null);
          if (!instance.start(at, ws ? (ws.headingDeg ?? 90) * (Math.PI / 180) : (arg?.heading ?? null), !!ws)) ui.toast(t('Здесь нет улицы рядом. Выберите другое место.'), 4000);
          setHash(currentHash());
        })
        .catch(() => {
          if (request !== modeRequest) return;
          ui.toast(t('Не удалось загрузить прогулку'), 4000);
          setHash(currentHash());
        });
      return;
    }
    if (name === 'cinema') {
      story.stop();
      cinema.start();
    } else if (name === 'quest') {
      cinema.stop();
      story.stop();
      questLoading = true;
      setHash(arg ? `quest=${arg}` : 'quest');
      ensureQuest()
        .then((instance) => {
          if (request !== modeRequest) return;
          // questLoading stays set until quest.json is in: Esc still cancels
          return instance.start(() => request === modeRequest, arg).then(() => {
            if (request !== modeRequest) return;
            questLoading = false;
            if (instance.active) setHash(currentHash());
          });
        })
        .catch(() => {
          if (request !== modeRequest) return;
          questLoading = false;
          ui.toast(t('Не удалось загрузить маршрут'), 4000);
          setHash(currentHash());
        });
      return;
    } else {
      cinema.stop();
      story.start();
    }
    setHash(name);
  }
  document.getElementById('cinema-toggle')?.addEventListener('click', () => startMode('cinema'));
  document.getElementById('story-toggle')?.addEventListener('click', () => startMode('story'));
  debug.cinema = cinema;
  debug.story = story;
  debug.sky = sky;

  // ------------------------------------------------------------ keys
  // One dispatcher. Open dialogs (panorama, lightbox) own their keys. Then
  // Esc peels one layer: fly-along, detail (back to the route), route.
  // Then the fly keys (fly.js): WASD, Q/E, arrows. While a place is open and
  // no other fly key is held, ← / → still step through the places.
  const flyKeys = createFlyKeys({
    rig,
    debug,
    // the intro, the route fly-along and the guided modes own the camera
    isBlocked: () => !!(intro?.active || tour || cinema?.active || story?.active || quest?.active || walk?.active),
    placeOpen: () => active >= 0,
  });
  window.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) return;
    const t = e.target;
    if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t?.isContentEditable) return;
    // cinema and story own every key while they play
    if (cinema?.active) return void cinema.onKey(e);
    if (story?.active) return void story.onKey(e);
    if (game?.active && game.onKey(e)) return; // the game takes its keys; the fly keys fall through
    if (walk?.active) return void walk.onKey(e); // walk owns the keys; Esc goes up
    // the history route: Esc leaves; Tab, Enter and Space stay with its buttons
    if (quest?.active) return void quest.onKey(e);
    if (e.key === 'Escape') {
      if (cancelQuestLoad()) return; // a route still loading: stay on the map
      if (ui.tools.open) ui.tools.set(false); // the phone's tools sheet first
      else if (tour) stopTour();
      else if (active >= 0) close();
      else if (route) exitRoute();
      else ui.setLegend(false);
      return;
    }
    if (flyKeys.down(e)) return;
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    if (t instanceof Element && t.closest('[role="tablist"]')) return; // tabs use arrows
    if (tour) return;
    e.preventDefault();
    step(e.key === 'ArrowRight' ? 1 : -1);
  });

  // Click picking: ignore drags.
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let down = null;
  const toNdc = (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  };
  canvas.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
    if (game?.active || walk?.active) return; // the game and the walk own the map: a drag looks around
    toNdc(e);
    raycaster.setFromCamera(ndc, camera);
    // the history route owns the map: only a find-on-map task's candidates pick
    if (quest?.active) return void quest.mapPick(marks.pick(raycaster, quest.pickable));
    const hit = marks.pick(raycaster);
    if (hit != null) select(hit);
  });
  let hoverQueued = false;
  canvas.addEventListener('pointermove', (e) => {
    if (walk?.active || (quest?.active && !quest.pickable.size)) return void setHover(-1);
    if (hoverQueued || e.buttons || game?.active) return;
    hoverQueued = true;
    requestAnimationFrame(() => {
      hoverQueued = false;
      toNdc(e);
      raycaster.setFromCamera(ndc, camera);
      setHover(marks.pick(raycaster, quest?.active ? quest.pickable : null) ?? -1);
    });
  });
  canvas.addEventListener('pointerleave', () => setHover(-1));
  canvas.addEventListener('pointerdown', () => canvas.classList.add('is-dragging'));
  window.addEventListener('pointerup', () => canvas.classList.remove('is-dragging'));

  // Hover: pointer cursor, the pin pulses, its label lifts.
  let hover = -1;
  let hoverT = 0;
  function setHover(i) {
    if (i === hover) return;
    marks.items[hover]?.labelEl.classList.remove('is-hover');
    hover = i;
    hoverT = 0;
    marks.items[hover]?.labelEl.classList.add('is-hover');
    canvas.style.cursor = hover >= 0 ? 'pointer' : '';
  }
  // labels double as hover targets
  for (const it of marks.items) {
    it.labelEl.addEventListener('pointerenter', () => setHover(it.index));
    it.labelEl.addEventListener('pointerleave', () => setHover(-1));
  }
  const _hm = new THREE.Matrix4();
  const _hs = new THREE.Matrix4();
  function pulseHoverPin(dt) {
    if (hover < 0 || !marks.pins?.getMatrixAt) return;
    hoverT += dt;
    // one soft swell, then a slow breathing pulse
    const k = 1 + 0.28 * Math.min(1, hoverT * 6) + (reducedMotion ? 0 : 0.08 * Math.sin(hoverT * 6.5));
    marks.pins.getMatrixAt(hover, _hm);
    const e = _hm.elements;
    _hs.makeScale(k, k, k);
    // scale about the pin's own position
    const px = e[12];
    const py = e[13];
    const pz = e[14];
    _hm.setPosition(0, 0, 0).premultiply(_hs).setPosition(px, py, pz);
    marks.pins.setMatrixAt(hover, _hm);
    marks.pins.instanceMatrix.needsUpdate = true;
  }

  // Resize: CSS owns the size; renderer, labels and line widths follow.
  const container = document.getElementById('app');
  let size = { w: 0, h: 0, dpr: 0, draw: 0 };
  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    // capped by the tier and scaled by the governor (scene.js DPR). With the
    // effects on, the governor's scale goes to the effect targets and the
    // canvas keeps the full ratio: a canvas resize waits for the GPU to
    // finish the frames in flight, a long frame on every governor step.
    const draw = deviceDpr();
    const dpr = fx.enabled ? deviceDpr(1) : draw;
    if (!w || !h || (w === size.w && h === size.h && dpr === size.dpr && draw === size.draw)) return;
    const canvasChanged = w !== size.w || h !== size.h || dpr !== size.dpr;
    size = { w, h, dpr, draw };
    if (canvasChanged) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      labelRenderer.setSize(w, h);
    }
    roadLayer.setResolution(w, h, draw);
    routeLayer.setResolution(w, h);
    fx.setSize(w, h, dpr, draw / dpr); // also sets DPR.draw (effects.js)
    // after fx: the 2x quality mode may have raised the buffer ratio (far LOD)
    marks.setResolution(w, h, fx.drawRatio);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();
  sized = true;

  // ------------------------------------------------------------ labels
  // Labels without clutter (every 120 ms):
  //  - priority: the active place, then route stops, then importance
  //    (search.js IMPORTANCE, 3 for a place not in it) over distance;
  //  - collision: a label that overlaps a higher-priority one hides;
  //  - far zoom (orbit distance over CLUSTER_FROM): labels closer than
  //    CLUSTER_PX on screen merge into one bubble «Центр · 18 мест»; a click
  //    flies in, and the bubble splits as the zoom spreads its places;
  //    never with a route shown or in story mode (their labels must stay);
  //  - close up: a label shows a small photo of the place (THUMB_MAX at once).
  const _v = new THREE.Vector3();
  const CLUSTER_FROM = 1100; // world units (4.4 km)
  const CLUSTER_PX = 70;
  const THUMB_UNDER = 380; // camera to label, world units (1.5 km)
  const THUMB_MAX = 6;
  const clusterLayer = document.getElementById('clusters');
  const centreItem = marks.items.find((it) => it.data.id === (CITY.start_view?.narrow_landmark || CITY.start_view?.landmark));
  for (const it of marks.items) {
    it.rank = IMPORTANCE[it.data.id] ?? 3;
    const el = it.labelEl;
    const name = el.textContent;
    const thumb = document.createElement('span');
    thumb.className = 'map-label-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.className = 'map-label-text';
    text.textContent = name;
    el.replaceChildren(thumb, text);
    el.dataset.rank = String(it.rank);
  }
  let clusters = []; // [{ members: [it], el }]
  const clusterPool = [];
  function clusterEl(k) {
    let b = clusterPool[k];
    if (!b) {
      b = document.createElement('button');
      b.type = 'button';
      b.className = 'cluster';
      b.tabIndex = -1;
      b.addEventListener('click', () => {
        const c = clusters.find((cl) => cl.el === b);
        if (!c) return;
        const box = new THREE.Box3();
        for (const it of c.members) box.union(it.box);
        rig.fitBox(box, freeView());
      });
      clusterLayer?.append(b);
      clusterPool[k] = b;
    }
    return b;
  }
  // «Центр» for the first (largest) bubble around the centre landmark; any
  // other bubble takes the name of its most important place
  function clusterName(members, centreFree) {
    const top = members.reduce((a, b) => (b.rank > a.rank ? b : a));
    if (centreItem && centreFree) {
      const cx = members.reduce((s, it) => s + it.center.x, 0) / members.length;
      const cz = members.reduce((s, it) => s + it.center.z, 0) / members.length;
      if (Math.hypot(cx - centreItem.center.x, cz - centreItem.center.z) < 320) return t('Центр');
    }
    return top.data.name;
  }
  let lastDeclutter = 0;
  function declutter(now, camDist) {
    if (now - lastDeclutter < 120) return;
    lastDeclutter = now;
    const placed = [];
    const onRoute = route ? new Set(route.stopIdx) : null;
    // the history route: its own stops win over the labels it hides
    const routeFocus = quest?.active ? (it) => it.labelEl.classList.contains('is-story-focus') : () => false;
    const rank = (it) => (it.index === active ? 2 : onRoute?.has(it.index) || routeFocus(it) ? 1 : 0);
    const order = marks.items
      .filter((it) => it.label.visible)
      .map((it) => {
        _v.copy(it.label.position).project(camera);
        const d = camera.position.distanceTo(it.label.position);
        return { it, sx: (_v.x * 0.5 + 0.5) * size.w, sy: (-_v.y * 0.5 + 0.5) * size.h, d, behind: _v.z > 1, score: it.rank / Math.max(1, d / 400) };
      })
      .sort((a, b) => rank(b.it) - rank(a.it) || b.score - a.score || a.d - b.d);

    // Every layout read first, before this pass writes anything: a read after
    // a write makes the browser lay the page out again on the spot (it was
    // 2-9 ms a pass, at 8 passes a second). The label sizes are kept per
    // thumbnail state (the thumbnail has a fixed size); the bubbles' boxes
    // are the last pass's (they move with the camera every frame anyway).
    blocks = obstacles();
    for (const o of order) labelSize(o.it, true);
    const bubbleBoxes = clusterPool.map((b) => (b.hidden ? null : b.getBoundingClientRect()));

    // far zoom: greedy clusters around the highest-priority labels
    const clustering = camDist > CLUSTER_FROM && !route && !story?.active && !cinema?.active && !quest?.active;
    const seeds = [];
    if (clustering) {
      for (const o of order) {
        if (o.behind || o.it.index === active) continue;
        const s = seeds.find((c) => Math.hypot(c.sx - o.sx, c.sy - o.sy) < CLUSTER_PX);
        if (s) s.members.push(o);
        else seeds.push({ sx: o.sx, sy: o.sy, members: [o] });
      }
      // two bubbles never sit on each other: groups whose centres are
      // closer than two radii merge (bubbles are wider than a label)
      const mid = (s) => [s.members.reduce((a, o) => a + o.sx, 0) / s.members.length, s.members.reduce((a, o) => a + o.sy, 0) / s.members.length];
      for (let merged = true; merged; ) {
        merged = false;
        for (let a = 0; a < seeds.length && !merged; a++) {
          for (let b = a + 1; b < seeds.length; b++) {
            if (seeds[a].members.length < 3 || seeds[b].members.length < 3) continue;
            const [ax, ay] = mid(seeds[a]);
            const [bx, by] = mid(seeds[b]);
            if (Math.abs(ax - bx) < CLUSTER_PX * 2.4 && Math.abs(ay - by) < CLUSTER_PX * 0.8) {
              seeds[a].members.push(...seeds[b].members);
              seeds.splice(b, 1);
              merged = true;
              break;
            }
          }
        }
      }
    }
    const inCluster = new Set();
    const next = [];
    for (const s of seeds) {
      if (s.members.length < 3) continue;
      for (const o of s.members) inCluster.add(o.it);
      next.push({ members: s.members.map((o) => o.it) });
    }
    next.sort((a, b) => b.members.length - a.members.length);
    let centreFree = true;
    next.forEach((c, k) => {
      c.el = clusterEl(k);
      const n = c.members.length;
      const label = clusterName(c.members, centreFree);
      if (label === t('Центр')) centreFree = false;
      const title = c.members.map((it) => it.data.name).join(', ');
      // the same bubble as last pass: no DOM write (each one is a new layout)
      if (c.el.dataset.key !== label + '\n' + title) {
        c.el.dataset.key = label + '\n' + title;
        c.el.textContent = '';
        const name = document.createElement('span');
        name.className = 'cluster-name';
        name.textContent = label;
        const count = document.createElement('span');
        count.className = 'cluster-count';
        count.textContent = `${n} ${placesWord(n)}`;
        c.el.append(name, count);
        c.el.title = title;
      }
      if (c.el.hidden) c.el.hidden = false;
    });
    for (let k = next.length; k < clusterPool.length; k++) if (!clusterPool[k].hidden) clusterPool[k].hidden = true;
    clusters = next;
    placeClusters();

    // thumbnails: the nearest shown labels, when close
    let thumbs = 0;
    for (const o of order) {
      const el = o.it.labelEl;
      const want = !o.behind && !inCluster.has(o.it) && o.d < THUMB_UNDER && thumbs < THUMB_MAX && !!o.it.data.image && !route;
      if (want) {
        thumbs++;
        const th = el.firstChild;
        if (th && !th.firstChild) {
          const img = document.createElement('img');
          img.alt = '';
          img.decoding = 'async';
          img.loading = 'lazy';
          img.src = thumbUrl(o.it.data.image);
          th.append(img);
        }
      }
      if (el.classList.contains('has-thumb') !== want) el.classList.toggle('has-thumb', want);
    }

    // the UI is in the way too: a label under the header, the list or a
    // card hides (the callout names the active place itself)
    const hits = (box) => blocks.some((p) => box.l < p.r && box.r > p.l && box.t < p.b && box.b > p.t);
    for (const o of order) {
      const el = o.it.labelEl;
      if (inCluster.has(o.it) || (o.it.index === active && ui.callout.open)) {
        el.classList.add('is-muted');
        continue;
      }
      // (a thumbnail switched on or off this pass and never measured that
      // way: the one read that lays the page out again)
      const [lw, lh] = labelSize(o.it);
      const w = lw || 120;
      const h = (lh || 22) + 10;
      const box = { l: o.sx - w / 2 - 4, r: o.sx + w / 2 + 4, t: o.sy - h - 2, b: o.sy + 2 };
      const clash = placed.some((p) => box.l < p.r && box.r > p.l && box.t < p.b && box.b > p.t);
      const offEdge = box.l < 0 || box.r > size.w || box.t < 0; // a clipped name reads as a typo
      // a find-on-map candidate's small «?» marker shows even where it touches another
      const show = !o.behind && (!clash || o.it.index === active || el.classList.contains('is-quest-candidate')) && !hits(box) && !offEdge;
      el.classList.toggle('is-muted', !show);
      if (show) placed.push(box);
    }
    // a bubble hides the labels it overlaps too
    for (const c of clusters) {
      // last pass's box; a bubble that was hidden then is measured now
      const k = clusterPool.indexOf(c.el);
      const r = bubbleBoxes[k]?.width ? bubbleBoxes[k] : c.el.getBoundingClientRect();
      for (const o of order) {
        if (inCluster.has(o.it) || o.it.index === active || o.it.labelEl.classList.contains('is-muted')) continue;
        if (o.sx > r.left - 50 && o.sx < r.right + 50 && o.sy > r.top - 4 && o.sy < r.bottom + 30) o.it.labelEl.classList.add('is-muted');
      }
    }
  }
  // [offsetWidth, offsetHeight] of a label in its current thumbnail state:
  // read while the layout is clean (the start of declutter), and kept for the
  // other state so a thumbnail switching on does not force a layout
  function labelSize(it, fresh = false) {
    const el = it.labelEl;
    const k = el.classList.contains('has-thumb') ? 1 : 0;
    const s = (it._size ||= [null, null]);
    const text = el.textContent;
    if (fresh || !s[k] || s[k].text !== text) {
      s[k] = [el.offsetWidth, el.offsetHeight];
      s[k].text = text;
    }
    return s[k];
  }
  let blocks = [];
  function obstacles() {
    const out = [];
    const add = (el) => {
      if (!el || el.hidden) return;
      const r = el.getBoundingClientRect();
      if (r.width && r.height && r.bottom > 0 && r.top < size.h) out.push({ l: r.left, r: r.right, t: r.top, b: r.bottom });
    };
    // (the two hint lines at the bottom right too: a label under them read as
    // a name overlapping the hint box)
    for (const el of document.querySelectorAll('.topbar > .brand, .topbar > .search, .topbar > .modes, .topbar > .tools-toggle, .topbar > .life-badge, .hint')) add(el);
    const side = document.querySelector('.side');
    if (side && getComputedStyle(side).opacity !== '0') add(side);
    if (ui.isOpen()) add(document.getElementById('detail'));
    if (ui.routeOpen()) add(document.getElementById('route-panel'));
    if (ui.callout.open) add(document.querySelector('#callout .callout-inner'));
    return out;
  }
  // bubbles sit on the members' mean screen point, every frame
  function placeClusters() {
    for (const c of clusters) {
      let x = 0;
      let y = 0;
      let n = 0;
      for (const it of c.members) {
        _v.copy(it.label.position).project(camera);
        if (_v.z > 1) continue;
        x += (_v.x * 0.5 + 0.5) * size.w;
        y += (-_v.y * 0.5 + 0.5) * size.h;
        n++;
      }
      const cx = x / Math.max(1, n);
      const cy = y / Math.max(1, n) - 16;
      const blocked = blocks.some((p) => cx > p.l - 40 && cx < p.r + 40 && cy > p.t - 10 && cy < p.b + 10);
      c.el.classList.toggle('is-off', !n || blocked);
      if (n) c.el.style.transform = `translate(${(x / n).toFixed(1)}px, ${(y / n).toFixed(1)}px) translate(-50%, -100%)`;
    }
  }

  // The callout follows its pin: projected each frame, kept in the free
  // part of the screen (below the header, right of the list).
  const _pin = new THREE.Vector3();
  function placeCallout() {
    if (!ui.callout.open) return;
    const it = marks.items[active];
    if (!it) return;
    _pin.set(it.center.x, it.pinY ?? it.top, it.center.z).project(camera);
    const x = (_pin.x * 0.5 + 0.5) * size.w;
    const y = (-_pin.y * 0.5 + 0.5) * size.h;
    const on = _pin.z < 1 && x > -20 && x < size.w + 20 && y > -20 && y < size.h + 20;
    const side = sideRect();
    // the subject's half width on screen (its bounding sphere): the card
    // stands beside it, not on it
    const dCam = camera.position.distanceTo(it.center);
    const r = (it.sphere.radius / Math.max(1, dCam * Math.tan((camera.fov * Math.PI) / 360))) * (size.h / 2);
    ui.callout.place({ x, y, on, r }, { left: (side ? side.right : 0) + 16, top: 84, right: size.w - 16, bottom: size.h - 16 });
  }
  let sideBox = null;
  let sideBoxAt = 0;
  function sideRect() {
    const now = performance.now();
    if (!sideBox || now - sideBoxAt > 500) {
      const s = document.querySelector('.side');
      const r = s?.getBoundingClientRect();
      sideBox = r && r.width && getComputedStyle(s).opacity !== '0' ? r : { right: 0 };
      sideBoxAt = now;
    }
    return sideBox;
  }

  // Render loop; paused while the tab is hidden or the panorama is open,
  // time base reset on return.
  let raf = 0;
  let first = true;
  let last = performance.now();
  let clock = 0; // not `t`: that name is the translation function
  let cityCasts = true;
  let landCasts = true;
  let castWalk = false; // walk-lod.js rule in force on the last frame
  let simAcc = 0; // time owed to the simulations (life.js) at a reduced rate
  let lastLabelPass = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    const now = performance.now();
    // a 120 Hz panel below Ultra draws every other frame (perf.js): half the
    // GPU work and heat for the same 60 fps
    if (perf.shouldSkip(now, last)) return;
    const rawDt = Math.max(0, (now - last) / 1000);
    last = now;
    const dt = Math.min(rawDt, 1 / 30);
    clock += dt;
    renderer.info.reset();
    // the intro owns the camera while it plays; then the rig does (walk mode
    // owns it while it is on, and stands lower than the orbit floor)
    if (!intro?.update(rawDt) && !walk?.update(dt)) rig.update(dt, now, rawDt);
    if (walk?.active) attachCrowdModels(); // the street layer may come after the walk
    // never below the ground, whoever moved the camera (parallax included)
    const floorY = heightAt(camera.position.x, camera.position.z) + (walk?.active ? 0.38 : 2);
    if (camera.position.y < floorY) camera.position.y = floorY;
    const camDist = intro?.active ? camera.position.distanceTo(home.target) : camera.position.distanceTo(rig.controls.target);
    // near plane follows the orbit distance: 0.5 units (2 m) in a close-up,
    // up to 6 units over the whole city, for depth precision far away;
    // walk mode: 0.3 m, so a wall beside the walker is not cut open
    const near = walk?.active ? 0.075 : THREE.MathUtils.clamp(camDist * 0.004, 0.5, 6);
    if (Math.abs(near - camera.near) > camera.near * 0.1) {
      camera.near = near;
      camera.updateProjectionMatrix();
    }
    camera.userData.focus = rig.controls.target;
    // the walk profile follows the walker; a walk that ended by any path
    // the onExit hook missed (a failed start) still gets it reverted
    if (WALK_LOD.on) {
      if (walk?.active) {
        const p = walk.position;
        WALK_LOD.x = p.x;
        WALK_LOD.z = p.z;
      } else walkProfile.revert();
    }
    // building shadows only when they can be seen: from far away they are
    // sub-pixel and cost one draw call per tile in the shadow pass
    // (700 units = 2.8 km, the radius tiles.js and buildings-ms.js use too;
    // this also covers the first frames, before the streamed tiles exist).
    // Walk mode: only the meshes near the walker (walkCasts, the same rule
    // tiles.js and buildings-ms.js apply), every 15 frames as it moves.
    const castCity = camDist < CAST_NEAR_U;
    const castTick = WALK_LOD.on !== castWalk || (WALK_LOD.on && debug.frames % 15 === 7);
    castWalk = WALK_LOD.on;
    if (castCity !== cityCasts || castTick) {
      cityCasts = castCity;
      for (const m of city.group.children) m.castShadow = castCity && walkCasts(m);
    }
    if (castCity !== landCasts || castTick) {
      landCasts = castCity;
      marks.group.traverse((m) => {
        if (!m.isMesh) return;
        m.userData.castOrig ??= m.castShadow; // the flag as built (tiles.js reads the same key)
        m.castShadow = castCity && m.userData.castOrig && walkCasts(m);
      });
    }
    applyGeoLod(camDist);
    debug.frames = (debug.frames || 0) + 1;
    // the map: a still view keeps its shadow map while only cars, trams and
    // people could change it, and those shrink to a pixel with distance
    // (scene.js update draws it again at once when the view or the sun moves)
    atmosphere.setShadowIdle?.(walk?.active || camDist < 150 ? 1 : camDist < 400 ? 2 : camDist < CAST_NEAR_U ? 4 : 15);
    atmosphere.update(rawDt, camera);
    stepFades();
    const night = atmosphere.night;
    BUILDING_UNIFORMS.uNight.value = night;
    LAMP_UNIFORM.uLampNight.value = night;
    setBridgeNight(night);
    roadLayer.setNight(night);
    roadLayer.setWaterLine(camDist > 320);
    roadLayer.setViewDistance(camDist);
    lightInfo.color.copy(atmosphere.sun.color).multiplyScalar(atmosphere.sun.intensity);
    lightInfo.ambient.copy(atmosphere.state.mid).multiplyScalar(0.35 * atmosphere.state.env);
    lightInfo.ambient.add(_amb.copy(atmosphere.hemi.color).multiplyScalar(atmosphere.hemi.intensity * 0.5));
    // nature, tiles, life and seasons are null until deferLayers built them
    nature?.update(reducedMotion ? 0 : dt, camera, lightInfo); // no sway or ripples under reduced motion
    // the fade clock the MS buildings read: tiles.js advances it; main.js
    // while the ring layer is off (braga-3d)
    if (tiles) tiles.update(rawDt);
    else BUILDING_UNIFORMS.uClock.value += rawDt;
    ms?.update(rawDt);
    // traffic, birds, funicular, fountains, weather (life.js) at the class's
    // simulation rate: the time of the skipped frames is handed over at once
    simAcc = Math.min(simAcc + dt, 0.25);
    if (rates.simHz >= 58 || simAcc >= 1 / rates.simHz - 0.001) {
      life?.update(simAcc, camDist);
      simAcc = 0;
    }
    seasons?.update(rawDt); // season blend, leaves, snow, quality (seasons.js)
    game?.update(dt); // fog reveal, beacons, scanning, combo (game.js)
    marks.updatePins(clock, !reducedMotion, camera.position);
    pulseHoverPin(rawDt);
    // light mode: the landmarks are the only shadow casters. Several modules
    // turn casting back on by view distance, so this runs every frame.
    if (LITE) {
      if (debug.frames % 60 === 1) liteNoCast = scene.children.filter((c) => LITE_NO_CAST.has(c.name));
      for (const g of liteNoCast) g.traverse(noCast);
      // ... and only those within 1200 units (4.8 km) of the camera
      for (const m of marks.group.children) {
        if (!m.isMesh) continue;
        m.userData.liteCast ??= m.userData.castOrig ?? m.castShadow; // as built, not as the far-view LOD left it
        m.castShadow = m.userData.liteCast && camDist < 4000 && m.position.distanceToSquared(camera.position) < 1200 * 1200 && walkCasts(m);
      }
    }
    cullCells();
    if (fx.enabled) {
      fx.update(rawDt, atmosphere.sunDir, night);
      fx.render();
    } else {
      renderer.render(scene, camera);
    }
    // labels project and write their styles at the class's label rate (30 Hz
    // on High, 10 Hz on Low); the declutter pass keeps its own 120 ms cadence
    // and runs first: its layout reads find the page as the last frame left
    // it, before this frame's style writes
    declutter(now, camDist);
    if (now - lastLabelPass >= 1000 / rates.labelHz - 2) {
      lastLabelPass = now;
      labelRenderer.render(labelRoot, camera);
      placeClusters();
      fadeLabels(camDist);
      instruments.update(camera, rig.controls.target, size.h);
    }
    placeCallout();
    debug.calls = renderer.info.render.calls;
    debug.triangles = renderer.info.render.triangles;
    if (first) {
      // the boot view drew the first frame and hid the loader; this is the
      // first full frame (controls live). __porto.ready follows the deferred
      // layers (deferLayers).
      first = false;
      mark('interactive');
      debug.interactive = true;
    }
    perf.frame(now, rawDt * 1000);
    if (debug.frames % 30 === 0) debug.frameMs = perf.stats().p50;
    if (debug.frames === 3) logStats();
  }

  // light mode: the scene groups that never cast (all but the landmarks)
  const LITE_NO_CAST = new Set(['buildings', 'buildings-ms', 'tiles', 'nature', 'life', 'roads']);
  let liteNoCast = [];
  const noCast = (o) => {
    o.castShadow = false;
  };

  // Labels fade with distance relative to the view: in a close-up, far
  // landmarks give way; over the whole city every label stays.
  const _lp = new THREE.Vector3();
  function fadeLabels(camDist) {
    const lim = Math.max(camDist * 2.4, 900);
    for (const it of marks.items) {
      const d = camera.position.distanceTo(_lp.copy(it.label.position));
      const f = it.index === active ? 1 : 1 - THREE.MathUtils.smoothstep(d, lim, lim * 1.7);
      if (Math.abs((it._fade ?? -1) - f) > 0.02) {
        it._fade = f;
        it.labelEl.style.setProperty('--fade', f.toFixed(2));
        it.labelEl.classList.toggle('is-far', f < 0.05);
      }
    }
  }

  // Once after load: what the first views cost, and what the scene holds.
  function logStats() {
    let sceneTris = 0;
    let meshes = 0;
    scene.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh) return;
      meshes++;
      const g = o.geometry;
      if (!g.attributes.position) return; // a landmark whose model is not built yet
      sceneTris += (g.index ? g.index.count : g.attributes.position.count) / 3;
    });
    const stats = {
      drawCalls: renderer.info.render.calls,
      frameTriangles: renderer.info.render.triangles,
      sceneTriangles: Math.round(sceneTris),
      meshes,
      tier: TIER.tier,
      landmarksLod: marks.lodStats,
      buildings: city.stats,
      landmarks: marks.report,
      tiles: tiles?.stats ?? debug.tilesStats ?? null,
      ms: ms?.stats ?? debug.msStats ?? null,
      nature: nature?.stats ?? null,
      life: life?.stats ?? null,
      streetscape: life?.stats?.streetscape ?? debug.streetscape?.stats ?? null,
      // the street-life caps and furniture totals (porto-streetscape.js /
      // people.js, reported through streetscape.stats.porto)
      people: life?.stats?.streetscape?.porto?.people ?? null,
      furniture: life?.stats?.streetscape?.porto
        ? Object.values(life.stats.streetscape.porto.furniture || {}).reduce((a, n) => a + n, 0)
        : null,
      vehicles: life?.traffic ? { vehicles: life.traffic.stats.vehicles, visible: life.traffic.visible, lanes: life.traffic.stats.lanes } : null,
      transit: {
        air: life?.air ? { status: life.air.status, total: life.air.total, drawn: life.air.drawn, src: life.air.src } : null,
        buses: life?.buses?.stats ?? null,
      },
      weather: life?.weather?.name ?? null,
      seasons: seasons ? debug.seasons ?? null : null,
      routes: routes.length,
      routeLines: routeLayer.group.children.filter((c) => c.isLine2).length,
      pins: marks.items.length,
      lamps: roadLayer.counts.lamps,
      fx: fx.enabled,
      time: atmosphere.time,
      shadowMap: atmosphere.sun.shadow.mapSize.x,
      metresPerUnit: METRES_PER_UNIT,
      terrain: { source: terrain.source, datumM: +terrain.datum.toFixed(1), pads: terrain.pads.length },
    };
    debug.stats = stats;
    console.info(
      `[porto] stats: ${stats.drawCalls} draw calls, ${stats.frameTriangles} triangles this frame; scene ${stats.sceneTriangles} triangles in ${meshes} meshes; buildings ${city.stats.built} in ${city.stats.tiles} tiles (${city.stats.triangles} tris), skipped ${city.stats.skippedOutline + city.stats.skippedPlan} under landmarks`,
    );
    console.info(
      `[porto] layers: tier ${stats.tier}, routes ${stats.routes} (${stats.routeLines} lines), pins ${stats.pins}, weather ${stats.weather ?? '—'}, people ${stats.people?.max ?? 0}, furniture ${stats.furniture ?? 0}, vehicles ${stats.vehicles?.vehicles ?? 0} (${stats.vehicles?.visible ?? 0} shown), streetscape ${stats.streetscape?.status ?? '—'}, nature ${stats.nature ? 'on' : '—'}, seasons ${stats.seasons?.season ?? '—'}`,
    );
    console.table(marks.report);
  }
  function pauseLoop() {
    paused = true;
    debug.loopPaused = true;
    cancelAnimationFrame(raf);
    raf = 0;
  }
  function resumeLoop() {
    paused = false;
    debug.loopPaused = false;
    if (document.hidden || raf) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else if (!raf && !paused) {
      last = performance.now(); // reset the time base after the pause
      raf = requestAnimationFrame(frame);
    }
  });

  // Compass (click: north up) and scale bar.
  const instruments = createInstruments({
    onNorth: () => {
      const tgt = rig.controls.target;
      const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(tgt));
      if (Math.abs(s.theta) < 0.01) return;
      rig.flyTo(tgt.clone().add(new THREE.Vector3().setFromSphericalCoords(s.radius, s.phi, 0)), tgt, 0.9);
    },
  });

  mark('ui');
  setFx(fxWanted);
  // the intro (made with the boot view) hands the camera to the rig
  introDoneHook = () => {
    rig.controls.target.copy(home.target);
    rig.controls.update();
    // the first stats were taken at the intro's first pose: log the overview
    requestAnimationFrame(() => requestAnimationFrame(() => logStats()));
  };

  // Nature, the streamed tiles, the MS ring, life and the seasons: after the
  // full loop runs, when the browser is idle (each one is a long task on a
  // phone, so they wait for the intro to land, 6 s at most). __porto.ready
  // after them, then the counts are re-reported with every layer present.
  async function deferLayers() {
    const idle = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 300 }) : setTimeout(r, 60)));
    const t0 = performance.now();
    // desktops wait 1.5 s at most (a 0.6 s build inside the flight), phones 6 s
    const waitMs = LITE_SCENE ? 0 : LITE ? 6000 : 1500; // (the lite scene has no deferred layer to wait for)
    while (intro?.active && performance.now() - t0 < waitMs) await nextFrame();
    const step = async (name, fn) => {
      if (LITE_SCENE) return; // the lite scene builds none of the deferred layers
      await idle();
      try {
        await fn();
      } catch (e) {
        console.error(`[porto] ${name} failed`, e);
      }
    };
    mark('introWait');
    const quaysP = late.quays ? late.quays.then((m) => m.loadQuays().then((doc) => ({ m, doc }))) : null;
    await step('nature', buildNatureLayer);
    await step('quays', () => {
      quaysP.then(({ m, doc }) => {
        if (!doc) return;
        const q = m.buildQuays({ doc, heightAt, S: 1 / METRES_PER_UNIT, levelAt: (x, z) => terraceLevelAt(terrain.pads, x, z) });
        scene.add(q.group);
        debug.quays = q.stats;
        mark('quays');
      });
    });
    // the real coast and the harbour structures (src/harbour.js, data/coast.json): a shore
    // apron (sand, rock, sea wall), moles with armour, piers, lighthouses. The Felgueiras mole and the
    // Leca lighthouse belong to their landmark models: not drawn here.
    await step('harbour', async () => {
      const [m, qd] = await Promise.all([import('./harbour.js'), quaysP ? quaysP.then((r) => r.doc) : null]);
      const doc = await m.loadCoast();
      if (!doc) return;
      const k = 1 / METRES_PER_UNIT;
      const at = (id, r) => {
        const l = landmarks.find((x) => x.id === id);
        if (!l) return [];
        const p = project(l.lat, l.lon);
        return [{ x: p.x, z: p.z, r: r * k }];
      };
      const sw = project(CITY.core_bbox.s, CITY.core_bbox.w);
      const ne = project(CITY.core_bbox.n, CITY.core_bbox.e);
      const h = m.buildHarbour({
        doc,
        project,
        heightAt,
        S: k,
        detail: perf.cls === 'S' ? 1 : 2, // armour units and the heavy detail from the M class up
        mobile: LITE,
        core: { x0: Math.min(sw.x, ne.x), x1: Math.max(sw.x, ne.x), z0: Math.min(sw.z, ne.z), z1: Math.max(sw.z, ne.z) },
        quayLines: qd?.lines,
        waterRings: (natureBase?.areas || []).filter((a) => a.k === 'water' && a.open && a.area < 1e6).map((a) => a.rings[0]),
        skip: [...at('felgueiras', 90), ...at('farol-leca', 40)],
        skipIds: ['w446589339'],
      });
      if (!h) return;
      scene.add(h.group);
      debug.harbour = h.stats;
      mark('harbour');
    });
    await step('ms', async () => {
      msModule = await late.ms;
      // only when its layer is on: off, buildings-ms.json and tiles-ms/ are
      // never fetched (the Layers panel calls createMs later)
      if (layers.on('ms')) createMs();
      mark('ms');
    });
    await step('life', async () => {
      const [m, tm] = await Promise.all([late.life, late.traffic]);
      m.setLifeData(loaded.life);
      tm.setTrafficAxes(loaded.trafficAxes);
      // the streetscape reads the floors of the big landmarks near the centre
      // from their built models (paved squares are walked on): build and keep them
      if (lazyModels) {
        const sites = m.floorSites({ items: marks.items, outlines, project, lite: LITE });
        debug.floorSites = sites.map((i) => landmarks[i].id);
        await marks.ensureBuilt(sites, { pin: true });
      }
      // footprints, outlines: where the people of streetscape.js may not walk
      life = m.createLife({ renderer, scene, camera, atmosphere, project, heightAt, roads, items: marks.items, nature, fx, reducedMotion, mobile: LITE, lite: LITE, debug, setHash: () => setHash(currentHash()), footprints: city.footprints, outlines, layers: { live: layers.on('live') }, pavedTop: roadsRef?.pavedTop });
      // the status pill follows the first load of the live layer
      if (layers.on('live')) track('live', life.setLive(true));
      quest?.lifeReady();
    });
    await step('seasons', async () => {
      const m = await late.seasons;
      seasons = m.createSeasons({ renderer, scene, camera, atmosphere, nature, fx, weather: life?.weather, terrain, ui, reducedMotion, mobile: LITE, lite: LITE, debug });
    });
    if (LITE_SCENE) {
      // seasons are a colour tint here (lite/seasons.js)
      lite.createSeasonsLite({ atmosphere, debug });
      natureBase = null; // the land-cover canvas and masks are no longer needed
    }
    mark('life');
    await nextFrame();
    // the models around the camera are built (none at the overview; a deep link
    // to a place waits for that one), so "ready" still means the scene is complete
    await marks.whenSettled(5000);
    marks.setIdleGate(() => !rig.flying && (debug.frameMs ?? 0) < 22, performance.now() + 2500);
    mark('ready');
    debug.ready = true;
    // first visit only: a short skippable guide, never before the scene is ready
    import('./first-run.js').then(({ initFirstRun }) => {
      debug.firstRun = initFirstRun({ kiosk: false, play: PLAY || BIKE, isReady: () => !intro?.active });
    }).catch(() => {});
    // optional art-pack textures (roof tiles, calçada), after ready and off on P and S
    import('./art-pack.js').then((m) => m.startArtPack({ cls: perf.cls, renderer })).then((r) => (debug.artPack = r)).catch(() => {});
    // from here the governor judges frames (after a 2.5 s warm-up for the
    // shader compiles and tile bursts the last builds just caused)
    perf.marks = () => debug.timing;
    perf.scene = () => ({ tris: debug.triangles, calls: debug.calls });
    perf.start(applyKnobs);
    perf.warmUntil = performance.now() + 2500;
    // the deferred layers changed what the scene holds: re-report the counts
    // (the first logStats ran before they existed) so logStats always ends
    // with the full picture, including life, streetscape, people and buses.
    requestAnimationFrame(() => requestAnimationFrame(() => logStats()));
    // The road layer's cell order (cell-runs.js), one object per idle slot,
    // inside the governor's warm-up. Before the first full frame it held the
    // controls back (60 ms desktop, 350 ms at 6x CPU); before `ready` it held
    // the trees and life back. Until an object is sorted it draws whole.
    try {
      while (roadLayer.prepareCells?.(1) > 0) await idle();
      mark('roadCells');
    } catch (e) {
      console.error('[porto] road cells failed', e);
    }
    await precompileShaders();
  }

  // A material draws for the first time when its layer first comes into view
  // (a zoom, a flight): its shader compiled on the spot and the frame stopped
  // for 50-700 ms. Here every material in the scene, shown or not, compiles
  // once after ready, one top-level group per idle slot, on the GPU process's
  // own threads (KHR_parallel_shader_compile); without that extension a
  // compile would block here just as it would at first use, so it is left.
  async function precompileShaders() {
    if (LITE_SCENE || !renderer.extensions.has('KHR_parallel_shader_compile')) return;
    const idle = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 300 }) : setTimeout(r, 60)));
    const t0 = performance.now();
    const before = renderer.info.programs.length;
    const waits = [];
    try {
      for (const group of [...scene.children]) {
        await idle();
        if (!group.parent) continue;
        // the variant the frame uses: into the composer's linear target when
        // the effects are on, else straight to the canvas
        const prev = renderer.getRenderTarget();
        renderer.setRenderTarget(fx.enabled ? fx.composer?.renderTarget1 ?? null : null);
        try {
          waits.push(renderer.compileAsync(group, camera, scene));
        } finally {
          renderer.setRenderTarget(prev);
        }
      }
      await Promise.all(waits);
    } catch (e) {
      console.warn('[porto] shader precompile stopped', e);
    }
    debug.precompile = { programs: renderer.info.programs.length - before, ms: Math.round(performance.now() - t0) };
    mark('precompiled');
  }

  // ------------------------------------------------------------ layers
  // From braga-3d (lisboa-3d). The load of a switched-on layer that has one
  // promise (live): { active, error, endedAt } for the status pill and the
  // panel. Porto's layers: the ring (tiles.js), the MS buildings
  // (buildings-ms.js) and the live aircraft, buses and metro (life.js).
  const tasks = {};
  function track(id, promise) {
    const task = (tasks[id] = { active: true, error: false, endedAt: 0 });
    Promise.resolve(promise)
      .then((ok) => {
        task.active = false;
        task.error = ok === false;
        task.endedAt = Date.now();
      })
      .catch(() => {
        task.active = false;
        task.error = true;
        task.endedAt = Date.now();
      });
  }
  const LAYER_LABEL = { live: 'Самолёты, автобусы и метро' };
  function stateOf(id) {
    if (!layers.on(id)) return 'off';
    if (id === 'ring' || id === 'ms') {
      const src = id === 'ring' ? tiles : ms;
      if (!src) return 'waiting';
      // switched on, its index on the way, no tile asked for yet: loading,
      // not "loaded"
      if (!src.begun || src.wave.snapshot().active) return 'loading';
      return src.stats.stuck > 0 ? 'failed' : 'ready';
    }
    const task = tasks[id];
    if (!task) return 'waiting';
    return task.active ? 'loading' : task.error ? 'failed' : 'ready';
  }
  // what the pill reads: one entry for the area (ring and MS tiles of this
  // camera move together), one per layer load
  function sources() {
    const out = [];
    const waves = [layers.on('ring') && tiles, layers.on('ms') && ms].filter(Boolean).map((s) => ({ w: s.wave.snapshot(), stuck: s.stats.stuck || 0 }));
    if (waves.length) {
      out.push({
        id: 'area',
        kind: 'area',
        active: waves.some((x) => x.w.active),
        // a finished wave of one source does not count into the other's
        done: waves.reduce((a, x) => a + (x.w.active ? x.w.done : 0), 0),
        total: waves.reduce((a, x) => a + (x.w.active ? x.w.total : 0), 0),
        stuck: waves.reduce((a, x) => a + x.stuck, 0),
        endedAt: Math.max(0, ...waves.map((x) => x.w.endedAt)),
      });
    }
    const task = tasks.live;
    if (task && layers.on('live')) out.push({ id: 'live', kind: 'layer', label: LAYER_LABEL.live, active: task.active, done: 0, total: 0, error: task.error, endedAt: task.endedAt });
    return out;
  }
  function retryLayer(id) {
    if (id === 'area') {
      tiles?.retry();
      ms?.retry();
    } else if (id === 'live' && life) track('live', life.setLive(true));
  }
  layers.onChange((id, on) => {
    if (id === 'ring') {
      if (!on) tiles?.setEnabled(false);
      else if (tiles) tiles.setEnabled(true);
      else startRing();
    } else if (id === 'ms') {
      // before the deferred step has the module, it reads the switch itself
      if (!on) ms?.setEnabled(false);
      else if (ms) ms.setEnabled(true);
      else createMs();
    } else if (id === 'live') {
      // before life exists, deferLayers reads the switch itself
      if (life && on) track('live', life.setLive(true));
      else if (life) life.setLive(false);
    }
  });
  // the route fly-along has no body class of its own: the UI asks. The lite
  // scene (class P) streams no ring and builds no MS buildings or life: no
  // panel and no pill there (AGENTS.md: keep what the full scene adds out)
  if (!LITE_SCENE) debug.layersUI = createLayersUI({ layers, stateOf, sources, retry: retryLayer, reducedMotion, flying: () => !!tour });
  // the phone map screen (<= 600 px, src/phone-v2.js, from braga-3d): one bottom
  // sheet, a column of round buttons and a tab bar. On by default
  // (cities/porto.json phone_default); ?phone=1 keeps the earlier screen.
  if (CITY.phone_default === true && new URLSearchParams(location.search).get('phone') !== '1') {
    try {
      debug.phone = (await import('./phone-v2.js')).installPhoneV2();
    } catch (error) {
      console.warn('[porto] phone screen off', error);
    }
  }

  loader.set(0.95, t('Первый кадр'));
  await nextFrame();
  mark('preFrame');
  boot.stop();
  stopBoot = null;
  frame();
  deferLayers();

  applyHash();
  window.addEventListener('hashchange', applyHash);

  Object.assign(debug, { select, close, openRoute, exitRoute, startTour, stopTour, ui, panorama, routes, rig, landmarksRealScale: marks.realScale, shrink: marks.shrink, lodStats: () => marks.lodStats, landmarkDraw: () => marks.drawnStats, landmarkModels: () => ({ ...marks.models, client: modelClient?.stats ?? null }), marks });
  Object.defineProperty(debug, 'touring', { get: () => !!tour });
  installShare({ renderer, scene, camera, fx, setFx, atmosphere, roadLayer, routeLayer, marks, landmarks, routes, ui, getSize: () => size, beforeRender: cullCells });
  // the talking guide (guide.js, api/guide.js) is parked until later; ?guide=1 turns it on for testing
  if (new URLSearchParams(location.search).get('guide') === '1') {
    createGuide({ landmarks, select, getActive: () => active, project, rig, reducedMotion, debug });
  }
}

// The city config first (cities/<id>.json), then its model registry, then
// the scene. The static shell is written for Porto; applyCityShell() renames it for other cities.
loadCity()
  .then(async (city) => {
    debug.city = city;
    mark('city');
    applyCityShell();
    mark('models');
    return start();
  })
  .catch((err) => {
    console.error('[porto] start failed', err);
    stopBoot?.();
    const msg = t('Не удалось запустить карту. Нужен браузер с поддержкой WebGL.');
    const text = document.getElementById('loader-text');
    const loaderEl = document.getElementById('loader');
    const link = textRoutes();
    if (text && loaderEl && !loaderEl.classList.contains('is-done')) {
      text.textContent = msg;
      if (link) text.append(' ', Object.assign(document.createElement('a'), link));
      loaderEl.classList.add('is-error');
    } else if (!debug.interactive) {
      // the boot view already removed the loader: say it over the map
      const box = document.createElement('p');
      box.setAttribute('role', 'alert');
      box.textContent = msg;
      box.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:99;max-width:min(90vw,420px);margin:0;padding:14px 18px;border-radius:10px;background:rgba(20,16,12,0.88);color:#e8a35a;font:14px/1.4 system-ui,sans-serif;text-align:center';
      document.body.append(box);
    }
  });

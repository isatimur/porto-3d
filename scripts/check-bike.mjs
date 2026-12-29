#!/usr/bin/env node
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const BASE = arg('base', 'http://localhost:5472/');
const OUT = arg('out', '');
const CORE = process.env.PLAYWRIGHT_CORE;
if (!CORE || !existsSync(CORE)) {
  console.log('skip: set PLAYWRIGHT_CORE to playwright-core/index.mjs');
  process.exit(77);
}
if (OUT) mkdirSync(OUT, { recursive: true });
const { chromium, devices } = await import(pathToFileURL(CORE).href);

const HASH = '#bike&time=day&weather=clear&live=0';
const LOAD_MS = 90000;
const GAIA_BANK_Z = { 'ponte-cima': 309, 'ponte-baixo': 290 };
const DECK_Y = { 'ponte-cima': -7.6, 'ponte-baixo': -19.7 };
const DECK_TOLERANCE = 0.4;

const fails = [];
const ok = (pass, message) => {
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${message}`);
  if (!pass) fails.push(message);
};

const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });

async function openBike(name, options) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
  page.on('response', (r) => r.status() >= 400 && errors.push(`HTTP ${r.status()} ${r.url()}`));
  await page.goto(`${BASE}bike?lang=en${HASH}`);
  await page.waitForFunction(() => window.__porto?.bike?.active && window.__porto.ready, null, { timeout: LOAD_MS });
  return { page, context, finish: async () => {
    if (OUT) await page.screenshot({ path: join(OUT, `${name}.jpg`), type: 'jpeg', quality: 85 });
    ok(errors.length === 0, `${name}: no page or shader errors ${errors.join(' | ')}`);
    await context.close();
  } };
}

const read = (page) => page.evaluate(() => {
  const P = window.__porto;
  return { ...P.bike.state, ...P.walk.position, active: P.bike.active, walking: P.walk.active, hash: location.hash };
});

async function rideDeck(id) {
  const { page, finish } = await openBike(id, { viewport: { width: 1000, height: 600 } });
  await page.keyboard.press('KeyM');
  await page.locator(`[data-start="${id}"]`).click();
  await page.waitForTimeout(500);
  await page.keyboard.down('Shift');
  await page.keyboard.down('KeyW');
  const heights = [];
  const until = Date.now() + 60000;
  let s = await read(page);
  while (s.z < GAIA_BANK_Z[id] && Date.now() < until) {
    await page.waitForTimeout(400);
    s = await read(page);
    if (/Ponte/.test(s.name || '') && s.z > 250 && s.z < 285) heights.push(s.y);
  }
  ok(s.z >= GAIA_BANK_Z[id], `${id}: rides across the Douro to Gaia (z ${s.z.toFixed(0)}, ${s.kmh.toFixed(0)} km/h)`);
  ok(heights.length > 0 && heights.every((y) => Math.abs(y - DECK_Y[id]) < DECK_TOLERANCE), `${id}: stays on its deck (${Math.min(...heights).toFixed(1)} to ${Math.max(...heights).toFixed(1)})`);
  await finish();
}

async function desktopControls() {
  const { page, finish } = await openBike('desktop', { viewport: { width: 1280, height: 720 } });
  const parked = await read(page);
  ok(parked.kmh === 0 && /bike/.test(parked.hash), `desktop: /bike opens on a parked bike (${parked.hash})`);
  await page.evaluate(() => window.__porto.bike.rideFrom({ lat: 41.159, lon: -8.633, headingDeg: 280, street: 'Avenida da Boavista' }));
  const from = await read(page);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(3000);
  const moving = await read(page);
  ok(moving.kmh > 10 && moving.name === 'Avenida da Boavista', `desktop: W pedals (${moving.kmh.toFixed(0)} km/h on ${moving.name})`);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(700);
  const turned = await read(page);
  await page.keyboard.up('KeyD');
  ok(turned.yaw > from.yaw + 0.1 && turned.lean > 0, `desktop: D turns and leans right (${from.yaw.toFixed(2)} to ${turned.yaw.toFixed(2)})`);
  await page.keyboard.down('Space');
  await page.waitForFunction(() => window.__porto.bike.state.kmh === 0, null, { timeout: 5000 });
  await page.keyboard.up('Space');
  ok(true, 'desktop: Space brakes to a stop');
  await page.keyboard.press('KeyE');
  const off = await read(page);
  ok(!off.active && off.walking && /walk/.test(off.hash), 'desktop: E gets off, the walk goes on');
  await page.keyboard.press('KeyE');
  ok((await read(page)).active, 'desktop: E gets back on');
  const farJump = await page.evaluate(() => {
    const { walk, bike, project } = window.__porto;
    const sea = project(41.15, -8.69);
    return { boavista: bike.rideFrom({ lat: 41.159, lon: -8.633, headingDeg: 280, street: 'Avenida da Boavista' }), bridge: bike.rideFrom({ lat: 41.141949, lon: -8.610069, headingDeg: 166.8, exact: true }), sea: walk.teleport(sea.x, sea.z), seaIs: walk.what(sea.x, sea.z) };
  });
  ok(farJump.boavista && farJump.bridge, 'desktop: the bridge start works from the far side of the city');
  ok(!farJump.sea && farJump.seaIs === 'water', 'desktop: the sea is water');
  await page.keyboard.press('Escape');
  const map = await read(page);
  ok(!map.active && !map.walking && await page.evaluate(() => !document.body.classList.contains('is-bike')), 'desktop: Esc returns to the map');
  await finish();
}

async function phoneControls() {
  const { page, finish } = await openBike('phone', { ...devices['Pixel 7'] });
  const box = await page.locator('.walk-stick').boundingBox();
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.down();
  await page.mouse.move(centre.x, centre.y - box.height * 0.33);
  await page.waitForTimeout(2500);
  const s = await read(page);
  await page.mouse.up();
  ok(s.kmh > 5, `phone: the stick pedals (${s.kmh.toFixed(0)} km/h)`);
  for (const q of ['.bike-where', '.bike-speed', '.bike-bell', '.walk-stick']) ok(await page.locator(q).isVisible(), `phone: ${q} is on screen`);
  const hits = await page.evaluate(() => {
    const boxes = ['.bike-where', '.hud-toast', '.walk-place', '.bike-speed', '.bike-bell', '.hud-act', '.walk-stick'].map((q) => [q, document.querySelector(q)]).filter(([, e]) => e?.offsetParent !== null && e?.getClientRects().length).map(([q, e]) => [q, e.getBoundingClientRect()]);
    return boxes.flatMap(([a, r], i) => boxes.slice(i + 1).filter(([, o]) => r.left < o.right && o.left < r.right && r.top < o.bottom && o.top < r.bottom).map(([b]) => `${a} over ${b}`));
  });
  ok(hits.length === 0, `phone: no control covers another ${hits.join(', ')}`);
  await finish();
}

const runs = await Promise.allSettled([rideDeck('ponte-cima'), rideDeck('ponte-baixo'), desktopControls(), phoneControls()]);
for (const r of runs) if (r.status === 'rejected') ok(false, String(r.reason).slice(0, 400));
await browser.close();
console.log(fails.length ? `check-bike: ${fails.length} failed` : 'check-bike: all passed');
process.exit(fails.length ? 1 : 0);

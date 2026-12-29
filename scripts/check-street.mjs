import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const option = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const BASE = option('base', 'http://localhost:5481/').replace(/\/?$/, '/');
const PAGE = option('page', 'ribeira.html');
const SHOTS = option('shots', null);
const DRAWN_PICTURE_BYTES = 40000;
const core = process.env.PLAYWRIGHT_CORE;
if (!core || !existsSync(core)) {
  console.log('SKIP  check-street: set PLAYWRIGHT_CORE');
  process.exit(77);
}
const { chromium, devices } = await import(pathToFileURL(core).href);

let failures = 0;
const check = (ok, text) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`);
  if (!ok) failures += 1;
};
const state = (page) => page.evaluate(() => {
  const { ride, times, renderer, readyMs, webgpu, pacer } = window.__street;
  const t = times.slice(-240).sort((a, b) => a - b);
  return { x: ride.x, z: ride.z, heading: ride.heading, speed: ride.bike.speed, p50: t[t.length >> 1], p95: t[Math.floor(t.length * 0.95)], calls: renderer.info.render.drawCalls, tris: renderer.info.render.triangles, readyMs, webgpu, ratio: pacer.ratio };
});

async function open(browser, name, context, search = '') {
  const page = await (await browser.newContext(context)).newPage();
  const errors = [];
  let bytes = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
  await page.goto(`${BASE}${PAGE}${search}`);
  await page.waitForFunction(() => document.body.matches('.ready, .failed'), null, { timeout: 60000 });
  check(await page.evaluate(() => document.body.classList.contains('ready')), `${name}: the street opens`);
  return { page, errors, megabytes: () => bytes / 1048576 };
}

async function desktop(browser) {
  const { page, errors, megabytes } = await open(browser, 'desktop', { viewport: { width: 1440, height: 810 } });
  const a = await state(page);
  check(a.webgpu, 'desktop: draws with WebGPU');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(6000);
  const b = await state(page);
  check(b.x - a.x > 12 && b.speed > 3, `desktop: W rides along the quay (${(b.x - a.x).toFixed(0)} m, ${(b.speed * 3.6).toFixed(0)} km/h)`);
  check(b.p50 < 18 && b.p95 < 26, `desktop: smooth ride (p50 ${b.p50.toFixed(1)} ms, p95 ${b.p95.toFixed(1)} ms, ${b.calls} calls, ${(b.tris / 1e6).toFixed(1)} M triangles, ratio ${b.ratio})`);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'street-ride.jpg'), type: 'jpeg', quality: 88 });
  await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(500);
  const c = await state(page);
  check(c.heading > b.heading + 0.02, 'desktop: D turns right');
  await page.keyboard.up('KeyD');
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(2500);
  await page.keyboard.up('KeyS');
  await page.waitForTimeout(400);
  check(Math.abs((await state(page)).speed) < 1.2, 'desktop: S brakes');

  const kept = await page.evaluate(() => {
    const { world, places } = window.__street;
    return { starts: places.every((p) => !world.blocked(p.x, p.z, 0.42)), river: world.blocked(-20, 16), wall: world.blocked(-40, -3), ends: world.blocked(200, 0) };
  });
  check(kept.starts, 'every start point is on free ground');
  check(kept.river && kept.wall && kept.ends, 'the river, the wall and the end of the quay stop the bike');
  for (const [name, heading] of [['river', 175], ['wall', 355]]) {
    await page.evaluate((h) => window.__street.go({ x: -36, z: 5.5, heading: h }), heading);
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(3000);
    await page.keyboard.up('KeyW');
    const at = await state(page);
    check(!(await page.evaluate(({ x, z }) => window.__street.world.blocked(x, z, 0.4), at)), `riding at the ${name} stops on the quay (z ${at.z.toFixed(1)})`);
  }
  await page.locator('#places-button').click();
  await page.locator('#places button').nth(3).click();
  check((await state(page)).x > 80, 'the places menu moves the bike');
  check(errors.length === 0, `desktop: no errors ${errors.slice(0, 2).join(' | ')}`);
  check(megabytes() < 30, `desktop: download ${megabytes().toFixed(1)} MB (limit 30)`);
  check(a.readyMs < 12000, `desktop: ready in ${(a.readyMs / 1000).toFixed(1)} s`);
  await page.close();
}

async function phone(browser) {
  const { page, errors } = await open(browser, 'phone', { ...devices['Pixel 7'], defaultBrowserType: undefined });
  const a = await state(page);
  const go = await page.locator('[data-hold=go]').boundingBox();
  check(go.width >= 44 && go.height >= 44, 'phone: the pedal button is large enough');
  const finger = await page.context().newCDPSession(page);
  await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: go.x + go.width / 2, y: go.y + go.height / 2 }] });
  await page.waitForTimeout(4000);
  const b = await state(page);
  await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  check(b.speed > 1 || Math.hypot(b.x - a.x, b.z - a.z) > 3, `phone: the pedal button rides (${Math.hypot(b.x - a.x, b.z - a.z).toFixed(0)} m)`);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'street-phone.jpg'), type: 'jpeg', quality: 88 });
  console.log(`info phone view on this computer: p50 ${b.p50.toFixed(1)} ms, p95 ${b.p95.toFixed(1)} ms, ratio ${b.ratio.toFixed(2)}, ${b.calls} calls, ${(b.tris / 1e6).toFixed(1)} M triangles`);
  check(errors.length === 0, `phone: no errors ${errors.slice(0, 2).join(' | ')}`);
}

async function withoutWebGpu() {
  const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-features=WebGPU', '--disable-webgpu'] });
  const context = { viewport: { width: 960, height: 540 } };
  const page = await (await browser.newContext(context)).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined }));
  await page.goto(`${BASE}${PAGE}`);
  await page.waitForFunction(() => document.body.matches('.ready, .failed'), null, { timeout: 60000 });
  const s = await page.evaluate(() => ({ ready: document.body.classList.contains('ready'), webgpu: window.__street?.webgpu }));
  check(s.ready && s.webgpu === false, 'an older browser gets the WebGL version');
  await page.waitForTimeout(2500);
  const picture = await page.locator('#view').screenshot({ type: 'jpeg', quality: 85 });
  check(picture.length > DRAWN_PICTURE_BYTES, `the WebGL version draws the street (${(picture.length / 1024).toFixed(0)} KB picture)`);
  check(errors.length === 0, `WebGL version: no errors ${errors.slice(0, 2).join(' | ')}`);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'street-webgl.jpg'), type: 'jpeg', quality: 85 });
  await browser.close();
}

const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu'] });
await desktop(browser);
await phone(browser);
await browser.close();
await withoutWebGpu();
console.log(failures ? `check-street: ${failures} FAILED` : 'check-street: all passed');
process.exit(failures ? 1 : 0);

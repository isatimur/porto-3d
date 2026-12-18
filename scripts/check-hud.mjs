// HUD check for Porto 3D, adapted from braga-3d scripts/check-hud.mjs.
// It drives the built app in a real browser at four sizes and measures the HUD:
//   [1] touch targets are 44x44 or more      [2] no two targets overlap
//   [3] text is 12 px or more (sheet body 14 px) and no nested dialog
//   [4] every target sits inside the viewport minus the safe-area insets
//   [5] HUD coverage in walk mode stays under a limit
//   [6] the walker is under no panel         [8] no key letter on touch
//   [9] no opaque HUD element in the centre third
// States: map, map-place, walk, walk-place, game. Braga-only states (talk,
// mission, ride, chat, learn, calendar) do not exist in Porto.
//
//   npm run build && npx vite preview --port 5650 &
//   PLAYWRIGHT_CORE=<...>/playwright-core/index.mjs node scripts/check-hud.mjs --base http://localhost:5650/
//
// Options: --states a,b  --sizes phone-p,desktop  --langs pt,en  --shots <dir>
// Exit 77 when playwright-core is missing, 1 on any fault.
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  const v = i > 0 ? process.argv[i + 1] : undefined;
  return v && !v.startsWith('--') ? v : d;
};
const BASE = arg('base', 'http://localhost:5650/').replace(/\/?$/, '/');
const SHOTS = arg('shots', '/tmp/check-hud-porto');
const STATES = arg('states', 'map,map-place,walk,walk-place,game').split(',').filter(Boolean);
const LANGS = arg('langs', 'pt').split(',').filter(Boolean);

const SIZES = {
  'phone-p': { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  'phone-l': { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  tablet: { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};
// Playwright cannot emulate a notch, so the test sets iPhone insets
const INSETS = {
  'phone-p': { t: 59, r: 0, b: 34, l: 0 },
  'phone-l': { t: 0, r: 59, b: 21, l: 59 },
  tablet: { t: 0, r: 0, b: 0, l: 0 },
  desktop: { t: 0, r: 0, b: 0, l: 0 },
};
const SIZE_IDS = arg('sizes', Object.keys(SIZES).join(',')).split(',').filter(Boolean);
const LIMIT = { 'phone-p': 21, 'phone-l': 20, tablet: 10, desktop: 5 };
const MAP = { en: 'Map', pt: 'Mapa' };

const CORE = process.env.PLAYWRIGHT_CORE;
if (!CORE || !existsSync(CORE)) {
  console.log('skip: set PLAYWRIGHT_CORE to playwright-core/index.mjs');
  process.exit(77);
}
const { chromium } = await import(pathToFileURL(CORE).href);
mkdirSync(SHOTS, { recursive: true });

const HASH = 'time=day&weather=clear&live=0';
const urlFor = (state, lang) => {
  const q = `?intro=0&lang=${lang}`;
  if (state === 'map') return `${BASE}${q}#${HASH}`;
  if (state === 'map-place') return `${BASE}${q}#place=clerigos&${HASH}`;
  if (state === 'game') return `${BASE}${q}#game&${HASH}`;
  return `${BASE}${q}#walk&${HASH}`;
};

// runs in the page: what the assertions read
const probe = ({ touch, ins, page = false }) => {
  const vw = innerWidth, vh = innerHeight;
  const vis = (el) => {
    if (!el.isConnected) return false;
    for (let p = el; p && p !== document; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false;
    }
    const r = el.getBoundingClientRect();
    return r.width >= 1 && r.height >= 1;
  };
  const box = (r) => ({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) });
  const name = (el) => (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/)[0] : el.tagName.toLowerCase()) + (el.getAttribute('aria-label') ? `[${el.getAttribute('aria-label').slice(0, 20)}]` : '') + (el.textContent?.trim() ? ` "${el.textContent.trim().replace(/\s+/g, ' ').slice(0, 20)}"` : '');
  // map mode: the page's own targets count too
  const roots = (page ? [document.body] : ['#hud', '#hud-sheets', '#hud-menu'].map((s) => document.querySelector(s))).filter(Boolean);
  const SEL = 'button, a[href], [role=button], [role=menuitem], [role=menuitemcheckbox], [role=tab], input, select, textarea';
  const onScreen = (el) => { const r = el.getBoundingClientRect(); return r.right > 0 && r.bottom > 0 && r.left < vw && r.top < vh; };
  const targets = [...new Set(roots.flatMap((r) => [...r.querySelectorAll(SEL)]))].filter((el) => vis(el) && (!page || onScreen(el)) && getComputedStyle(el).pointerEvents !== 'none' && !el.closest('.attribution, #labels') && (el.tagName !== 'INPUT' || el.type !== 'hidden'));
  const scrollers = (el) => {
    const out = [];
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/(auto|scroll|hidden)/.test(s.overflowX + s.overflowY)) out.push(p);
    }
    return out;
  };
  const clip = (el) => {
    const r = el.getBoundingClientRect();
    let x = r.left, y = r.top, rr = r.right, bb = r.bottom;
    for (const p of scrollers(el)) {
      const q = p.getBoundingClientRect();
      x = Math.max(x, q.left); y = Math.max(y, q.top); rr = Math.min(rr, q.right); bb = Math.min(bb, q.bottom);
    }
    return rr - x >= 1 && bb - y >= 1 ? { x: Math.round(x), y: Math.round(y), r: Math.round(rr), b: Math.round(bb) } : null;
  };
  const tb = targets.map((el) => ({ el: name(el), ...box(el.getBoundingClientRect()), shown: clip(el) }));
  const small = touch ? tb.filter((b) => b.w < 44 || b.h < 44) : [];
  const over = [];
  const inMenu = (el) => !!el.closest('#hud-menu:popover-open');
  for (let i = 0; i < targets.length; i++) for (let j = i + 1; j < targets.length; j++) {
    if (targets[i].contains(targets[j]) || targets[j].contains(targets[i])) continue;
    if (inMenu(targets[i]) !== inMenu(targets[j])) continue;
    const a = tb[i].shown, b = tb[j].shown;
    if (!a || !b) continue;
    const ix = Math.min(a.r, b.r) - Math.max(a.x, b.x), iy = Math.min(a.b, b.b) - Math.max(a.y, b.y);
    if (ix > 4 && iy > 4) over.push(`${tb[i].el} x ${tb[j].el}`);
  }
  // a target in a scrolling container is scrolled into view first; positions are put back after
  const saved = new Map();
  const off = [];
  targets.forEach((el, i) => {
    const sc = scrollers(el).filter((p) => p.scrollHeight > p.clientHeight + 1 || p.scrollWidth > p.clientWidth + 1);
    let b = tb[i];
    if (sc.length) {
      for (const p of sc) if (!saved.has(p)) saved.set(p, [p.scrollLeft, p.scrollTop]);
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      b = { el: tb[i].el, ...box(el.getBoundingClientRect()) };
      if (page && !onScreen(el)) return;
    }
    if (b.x < ins.l - 1 || b.y < ins.t - 1 || b.r > vw - ins.r + 1 || b.b > vh - ins.b + 1) off.push(`${b.el} ${b.x},${b.y},${b.w}x${b.h}`);
  });
  for (const [p, [l, t]] of saved) { p.scrollLeft = l; p.scrollTop = t; }
  const tiny = [];
  const smallBody = [];
  const textRoots = [...roots, document.querySelector('.hud-banner')].filter(Boolean);
  for (const r of textRoots) {
    const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const el = n.parentElement;
      if (!n.textContent.trim() || !el || el.closest('#labels, .attribution, script, style, noscript, template') || !vis(el) || (page && (!onScreen(el) || !clip(el)))) continue;
      if (el.closest('svg[aria-hidden="true"]')) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 12) tiny.push(`${name(el)} ${fs}px`);
      if (el.closest('.hud-sheet-body') && fs < 14) smallBody.push(`${name(el)} ${fs}px`);
    }
  }
  const nested = [...document.querySelectorAll('[role=dialog] [role=dialog]')].length;
  const hudText = roots.filter((r) => r.id === 'hud').map((r) => [...r.querySelectorAll('*')].filter((el) => vis(el) && [...el.childNodes].some((c) => c.nodeType === 3 && /^\s*[A-Z] · /.test(c.textContent))).map(name)).flat();
  const kbd = roots.flatMap((r) => [...r.querySelectorAll('kbd')]).filter(vis).length;
  // opaque boxes of #hud: alpha >= 0.5, plus the stick
  const alpha = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return 0; const p = m[1].split(',').map(Number); return p.length > 3 ? p[3] : 1; };
  const hud = document.querySelector('#hud');
  const opaque = [...hud.querySelectorAll('*')].filter((el) => vis(el) && (alpha(getComputedStyle(el).backgroundColor) >= 0.5 || el.classList.contains('walk-stick'))).map((el) => ({ el: name(el), ...box(el.getBoundingClientRect()) }));
  const sheet = document.querySelector('.hud-sheet');
  const sheetBox = sheet && vis(sheet) ? box(sheet.getBoundingClientRect()) : null;
  const cols = Math.ceil(vw), rows = Math.ceil(vh);
  const cover = (boxes) => {
    const g = new Uint8Array(cols * rows);
    for (const r of boxes) for (let y = Math.max(0, Math.floor(r.y)); y < Math.min(rows, Math.ceil(r.b)); y++) for (let x = Math.max(0, Math.floor(r.x)); x < Math.min(cols, Math.ceil(r.r)); x++) g[y * cols + x] = 1;
    return Math.round((g.reduce((a, b) => a + b, 0) / g.length) * 1000) / 10;
  };
  const covered = cover(sheetBox ? [...opaque, sheetBox] : opaque);
  const cx0 = vw * 0.33, cx1 = vw * 0.67, cy0 = vh * 0.33, cy1 = vh * 0.67;
  const centre = opaque.filter((b) => b.x < cx1 && b.r > cx0 && b.y < cy1 && b.b > cy0).map((b) => b.el);
  // the walker
  const walking = !!window.__porto.walk?.active;
  const p = walking ? window.__porto.walk.screenPoint() : null;
  const under = !walking ? [] : p ? [...opaque, ...(sheetBox ? [{ el: 'sheet', ...sheetBox }] : [])].filter((b) => p.x >= b.x && p.x <= b.r && p.y >= b.y && p.y <= b.b).map((b) => b.el) : ['no screen point'];
  return { tb, small, over, off, tiny, smallBody, nested, hudText, kbd, covered, centre, under, point: p };
};

let passed = 0;
const fails = [];
function ok(cond, msg) {
  if (cond) passed++;
  else fails.push(msg);
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`);
  return !!cond;
}
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}.png`) });

async function common(page, tag, sizeId, touch, opts = {}) {
  const r = await page.evaluate(probe, { touch, ins: INSETS[sizeId], page: !!opts.page });
  ok(r.small.length === 0, `${tag}: [1] targets 44x44 or more${r.small.length ? ' - ' + r.small.map((b) => `${b.el} ${b.w}x${b.h}`).join('; ') : ''}`);
  ok(r.over.length === 0, `${tag}: [2] no overlapping targets${r.over.length ? ' - ' + r.over.join('; ') : ''}`);
  ok(r.tiny.length === 0 && r.smallBody.length === 0 && r.nested === 0, `${tag}: [3] text 12 px+, sheet body 14 px+, no nested dialog${r.tiny.length + r.smallBody.length ? ' - ' + [...r.tiny, ...r.smallBody].join('; ') : ''}`);
  ok(r.off.length === 0, `${tag}: [4] targets inside the viewport minus insets${r.off.length ? ' - ' + r.off.join('; ') : ''}`);
  if (touch && !opts.page) ok(r.hudText.length === 0 && r.kbd === 0, `${tag}: [8] no key letter on touch${r.hudText.length ? ' - ' + r.hudText.join('; ') : ''}`);
  return r;
}

async function newCtx(browser, sizeId) {
  const v = SIZES[sizeId];
  const ctx = await browser.newContext({
    viewport: v.viewport, isMobile: !!v.isMobile, hasTouch: !!v.hasTouch, deviceScaleFactor: v.deviceScaleFactor,
    userAgent: v.isMobile ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' : undefined,
    timezoneId: 'Europe/Lisbon',
  });
  const ins = INSETS[sizeId];
  await ctx.addInitScript((i) => {
    const css = `html[data-hud]:root{--sa-t:${i.t}px;--sa-r:${i.r}px;--sa-b:${i.b}px;--sa-l:${i.l}px}`;
    const add = () => { const s = document.createElement('style'); s.dataset.checkHud = 'insets'; s.textContent = css; document.head.appendChild(s); };
    if (document.head) add(); else document.addEventListener('DOMContentLoaded', add);
  }, ins);
  return ctx;
}

// stand beside the Clerigos tower so the walk place chip shows
const nearClerigos = (page) => page.evaluate(() => {
  const P = window.__porto;
  const c = P.project(41.14563 - 12 / 111320, -8.61456);
  P.walk.teleport(c.x, c.z);
});

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const pageErrors = [];
try {
  for (const sizeId of SIZE_IDS) {
    const touch = !!SIZES[sizeId].hasTouch;
    for (const lang of LANGS) {
      for (const state of STATES) {
        const tag = `${sizeId}.${lang}.${state}`;
        const ctx = await newCtx(browser, sizeId);
        const page = await ctx.newPage();
        page.on('pageerror', (e) => pageErrors.push(`${tag}: ${e.message}`));
        try {
          await page.goto(urlFor(state, lang), { waitUntil: 'load' });
          await page.waitForFunction(() => window.__porto?.ready === true, null, { timeout: 180000 });
          await page.waitForFunction(() => window.__porto?.hud, null, { timeout: 30000 });
          if (state.startsWith('walk')) {
            await page.waitForFunction(() => window.__porto?.walk?.active, null, { timeout: 120000 });
            await page.waitForTimeout(2000);
          }
          if (state === 'game') {
            await page.waitForFunction(() => window.__porto?.game?.active, null, { timeout: 60000 });
            await page.waitForTimeout(3000);
          }
          if (state === 'map' || state === 'map-place') await page.waitForTimeout(2500);
          if (state === 'walk-place') {
            await nearClerigos(page);
            await page.waitForTimeout(1500);
            const clicked = await page.evaluate(() => { const b = document.querySelector('#hud .walk-place'); if (b) b.click(); return !!b; });
            ok(clicked, `${tag}: the place chip shows beside Clerigos`);
            await page.waitForTimeout(1000);
          }
          const mode = await page.evaluate(() => window.__porto.hud.state.mode);
          const want = state.startsWith('walk') ? 'walk' : state === 'game' ? 'game' : 'map';
          ok(mode === want, `${tag}: hud mode is ${want} (${mode})`);
          const r = await common(page, tag, sizeId, touch, { page: state.startsWith('map') });
          if (state.startsWith('walk')) {
            // an open place sheet is meant to cover the view, so [5] counts the plain walk only
            if (state === 'walk') ok(r.covered <= LIMIT[sizeId], `${tag}: [5] coverage ${r.covered} % <= ${LIMIT[sizeId]} %`);
            ok(r.under.length === 0, `${tag}: [6] the walker (${r.point?.x},${r.point?.y}) is under no panel${r.under.length ? ' - ' + r.under.join('; ') : ''}`);
            ok(r.centre.length === 0, `${tag}: [9] no opaque HUD element in the centre third${r.centre.length ? ' - ' + r.centre.join('; ') : ''}`);
            const exit = await page.evaluate(() => document.querySelector('#hud .walk-exit')?.textContent.trim() ?? null);
            ok(exit === MAP[lang], `${tag}: the walk exit reads "${MAP[lang]}" (${exit})`);
          }
          await shot(page, tag);
        } catch (e) {
          ok(false, `${tag}: threw ${String(e.message).split('\n')[0]}`);
        }
        await ctx.close();
      }
    }
  }
} finally {
  await browser.close();
}
ok(pageErrors.length === 0, `no page errors${pageErrors.length ? ' - ' + pageErrors.slice(0, 5).join('; ') : ''}`);
console.log(`\n${passed} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log('  FAIL ' + f);
  process.exit(1);
}

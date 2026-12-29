import { archPoints, Frame, openWall, randomFrom, reveal, rgb, shade } from './batch.js';

const GRANITE = rgb('#d8d2c8');
const WHITE_PAINT = rgb('#eceae4');
const FRAME_WIDTH = 0.17;
const FLOOR_HEIGHT = 3.05;
const PROBE = 0.6;
const WINDOW_GAP = 2.6;
const TERRACE = 5;

const PLASTER = ['#e3d6bd', '#d9a441', '#e8e2d6', '#c98a6b', '#d7c6a0', '#b9c0b4', '#e0b765', '#cfa59a', '#efe9dc'];
const TRIMS = ['#eceae4', '#eceae4', '#eceae4', '#6b1f2a', '#1f4a38', '#5b3a22'];
const RAILS = ['#20262a', '#20262a', '#7b2430', '#2b3f36'];
const SHEETS = ['#7a2f2b', '#b9782a', '#59606a', '#6d3b52', '#8a8f91'];

const FROM_PHOTOS = {
  9633: { skin: 'azulRust', bands: '#e5dccb', trim: '#eceae4', rail: '#8a2f35', sheet: '#e0d4bd', laundry: 0.3 },
  3916: { skin: 'plaster', wall: '#e2d8c2', trim: '#eceae4', rail: '#3a3f41', laundry: 0.3 },
  9632: { skin: 'azulLilac', trim: '#e8e4de', rail: '#8a3a44', sheet: '#5d3a4c', laundry: 0.3 },
  3915: { skin: 'plaster', wall: '#8d9290', trim: '#e6e4dd', rail: '#24282b', laundry: 0.8 },
  9631: { skin: 'azulRust', trim: '#eceae4', rail: '#2b2f31', laundry: 0.7 },
  6065: { skin: 'azulGrey', trim: '#eceae4', rail: '#59606a', laundry: 0.7 },
  6063: { skin: 'azulGreen', trim: '#eceae4', rail: '#2b3f36', laundry: 0.4 },
  6071: { skin: 'azulYellow', trim: '#eceae4', rail: '#a14a4a', sheet: '#7a2f2b', laundry: 0.2 },
  4948: { skin: 'plaster', wall: '#d9a441', attic: 'slate', atticTrim: '#8c3426', trim: '#eceae4', rail: '#8c3426', sheet: '#7a2f2b', laundry: 0.3 },
  4952: { skin: 'azulYellow', trim: '#eceae4', rail: '#20262a', awning: true, laundry: 0.4 },
  4939: { skin: 'azulYellow', attic: 'slate', trim: '#e6e4dd', rail: '#20262a', sheet: '#8a8f91', laundry: 0.5 },
  4947: { skin: 'plaster', wall: '#c9b98f', attic: 'slate', trim: '#eceae4', rail: '#20262a', sheet: '#454b52', laundry: 0.9 },
  4949: { skin: 'plaster', wall: '#efece6', bands: '#8a2145', trim: '#7d1f3c', rail: '#7d1f3c', sheet: '#c57f1f', laundry: 0.1 },
  9628: { skin: 'azulBlue', trim: '#eceae4', rail: '#6d2a33', laundry: 0.8 },
  4063: { skin: 'plaster', wall: '#d08c2e', trim: '#1f4a38', rail: '#20262a', sheet: '#b9782a', laundry: 0.2 },
};

function styleOf(b, random) {
  const pick = (list) => list[Math.floor(random() * list.length)];
  const skins = ['plaster', 'plaster', 'plaster', 'azulBlue', 'azulYellow', 'azulGreen', 'azulGrey', 'azulRust'];
  const base = { skin: pick(skins), wall: pick(PLASTER), trim: pick(TRIMS), rail: pick(RAILS), sheet: random() < 0.5 ? pick(SHEETS) : null, attic: random() < 0.22 ? 'slate' : null, laundry: random() * 0.5 };
  return { ...base, ...FROM_PHOTOS[b.id] };
}

export function inside(p, x, z) {
  let hit = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i];
    const [xj, zj] = p[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

const area = (p) => p.reduce((sum, [x, z], i) => {
  const [nx, nz] = p[(i + 1) % p.length];
  return sum + x * nz - nx * z;
}, 0) / 2;

export function outline(p) {
  const ring = p.length > 3 && p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1] ? p.slice(0, -1) : p.slice();
  return area(ring) > 0 ? ring.reverse() : ring;
}

function edgesOf(ring) {
  return ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { a, b, length, ux: (b[0] - a[0]) / length, uz: (b[1] - a[1]) / length };
  }).filter((e) => e.length > 0.3);
}

export function pane(batch, f, o, d, random) {
  const seed = [random(), random(), random()];
  const w = o.u1 - o.u0;
  const h = o.v1 - o.v0;
  const at = ([u, v]) => [(u - o.u0) / w, (v - o.v0) / h];
  if (!o.arch) {
    const c = [[o.u0, o.v0], [o.u1, o.v0], [o.u1, o.v1], [o.u0, o.v1]];
    batch.quad('glass', c.map(([u, v]) => f.at(u, v, d)), f.dir(0, 0, 1), c.map(at), seed);
    return;
  }
  const pts = archPoints(o, 10);
  for (let i = 0; i < pts.length - 1; i++) {
    const c = [[pts[i][0], o.v0], [pts[i + 1][0], o.v0], pts[i + 1], pts[i]];
    batch.quad('glass', c.map(([u, v]) => f.at(u, v, d)), f.dir(0, 0, 1), c.map(at), seed);
  }
}

export function sash(batch, f, o, d, color, { bars = [3, 4], panel = 0, fine = true } = {}) {
  const w = 0.055;
  const box = (u0, u1, v0, v1, out = 0.05) => batch.box('paint', f, u0, u1, v0, v1, d, d + out, color, 'b');
  const top = o.arch ? o.v1 - o.arch : o.v1;
  box(o.u0, o.u0 + w, o.v0, top);
  box(o.u1 - w, o.u1, o.v0, top);
  box(o.u0 + w, o.u1 - w, o.v0, o.v0 + w);
  if (o.arch) {
    const pts = archPoints(o, 10);
    for (let i = 0; i < pts.length - 1; i++) batch.rod('paint', f.at(pts[i][0], pts[i][1] - 0.03, d + 0.02), f.at(pts[i + 1][0], pts[i + 1][1] - 0.03, d + 0.02), 0.035, color, 4);
  } else box(o.u0 + w, o.u1 - w, top - w, top);
  const low = o.v0 + panel;
  if (panel) box(o.u0 + w, o.u1 - w, o.v0 + w, low, 0.035);
  const mid = (o.v0 + o.v1) / 2;
  if (panel) box((o.u0 + o.u1) / 2 - 0.045, (o.u0 + o.u1) / 2 + 0.045, o.v0, o.v1 - 0.02, 0.055);
  else box(o.u0 + w, o.u1 - w, mid - 0.03, mid + 0.03, 0.065);
  if (!fine) return;
  const [nu, nv] = bars;
  for (let i = 1; i < nu; i++) {
    const u = o.u0 + ((o.u1 - o.u0) * i) / nu;
    box(u - 0.012, u + 0.012, low, o.arch ? o.v1 - (o.arch * Math.abs(i / nu - 0.5)) : top, 0.03);
  }
  for (let i = 1; i < nv; i++) {
    const v = low + ((top - low) * i) / nv;
    box(o.u0 + w, o.u1 - w, v - 0.012, v + 0.012, 0.03);
  }
}

export function surround(batch, f, o, color = GRANITE, sill = true) {
  const w = FRAME_WIDTH;
  const out = 0.045;
  const top = o.arch ? o.v1 - o.arch : o.v1;
  batch.box('granite', f, o.u0 - w, o.u0, o.v0, top, 0, out, color, 'bd');
  batch.box('granite', f, o.u1, o.u1 + w, o.v0, top, 0, out, color, 'bd');
  if (o.arch) {
    const inner = archPoints(o, 10);
    const outer = archPoints({ ...o, u0: o.u0 - w, u1: o.u1 + w, v1: o.v1 + w, arch: o.arch + w }, 10);
    for (let i = 0; i < 10; i++) {
      const c = [inner[i], inner[i + 1], outer[i + 1], outer[i]];
      batch.quad('granite', c.map(([u, v]) => f.at(u, v, out)), f.dir(0, 0, 1), c, color);
    }
  } else batch.box('granite', f, o.u0 - w, o.u1 + w, o.v1, o.v1 + w, 0, out, color, 'b');
  if (sill) batch.box('granite', f, o.u0 - w - 0.04, o.u1 + w + 0.04, o.v0 - 0.11, o.v0, 0, 0.11, color, 'b');
}

export function railing(batch, f, u0, u1, v, d, color, { height = 0.98, returns = true, dense = true } = {}) {
  const bar = (a, b, r) => batch.rod('iron', a, b, r, color, 3);
  const run = (p, q) => {
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const n = Math.max(1, Math.round(length / (dense ? 0.125 : 0.2)));
    const at = (t, h) => f.at(p[0] + (q[0] - p[0]) * t, v + h, p[1] + (q[1] - p[1]) * t);
    bar(at(0, height), at(1, height), 0.022);
    bar(at(0, height - 0.13), at(1, height - 0.13), 0.01);
    bar(at(0, 0.08), at(1, 0.08), 0.013);
    for (let i = 0; i <= n; i++) bar(at(i / n, 0.08), at(i / n, height), i % 8 === 0 ? 0.013 : 0.0075);
    for (let i = 0; dense && i + 2 <= n; i += 2) {
      const [a, b, c] = [at(i / n, 0.3), at((i + 1) / n, 0.5), at((i + 2) / n, 0.3)];
      const top = at((i + 1) / n, 0.12);
      bar(a, b, 0.006); bar(b, c, 0.006); bar(a, top, 0.006); bar(top, c, 0.006);
    }
  };
  run([u0, d], [u1, d]);
  if (returns) {
    run([u0, 0], [u0, d]);
    run([u1, 0], [u1, d]);
  }
}

const CLOTH = ['#f2f0ea', '#f2f0ea', '#e9e4da', '#4a6fa5', '#c8463c', '#2d3440', '#d9b44a', '#6f9a86', '#d48aa6', '#7a5da0'];

export function laundry(batch, f, u0, u1, v, d, random) {
  batch.rod('iron', f.at(u0, v, d), f.at(u1, v, d), 0.006, [0.4, 0.4, 0.42], 4);
  let u = u0 + 0.08;
  while (u < u1 - 0.3) {
    const w = 0.28 + random() * 0.5;
    const h = 0.45 + random() * 0.6;
    const color = rgb(CLOTH[Math.floor(random() * CLOTH.length)]);
    const swing = random() * 6;
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = u + (w * i) / n;
      const b = u + (w * (i + 1)) / n;
      if (b > u1) break;
      const fold = (x, low) => d + Math.sin(x * 17 + swing) * (low ? 0.045 : 0.012);
      const drop = (x) => v - h + Math.sin(x * 9 + swing) * 0.03;
      const c = [[a, drop(a), fold(a, true)], [b, drop(b), fold(b, true)], [b, v, fold(b, false)], [a, v, fold(a, false)]];
      batch.quad('linen', c.map((q) => f.at(...q)), f.dir(Math.cos(a * 17 + swing) * -0.5, 0, 0.86), c.map((q) => [q[0], q[1]]), color, color);
    }
    u += w + 0.04 + random() * 0.18;
  }
}

function facade(batch, f, width, height, style, random, { fine, ground, dense }) {
  const floors = Math.max(1, Math.round(height / FLOOR_HEIGHT));
  const fh = height / floors;
  const count = Math.max(1, Math.round((width - 0.5) / 2.25));
  const pitch = width / count;
  const wallColor = style.skin === 'plaster' ? rgb(style.wall) : [1, 1, 1];
  const trim = rgb(style.trim);
  const rail = rgb(style.rail);
  const pier = Math.min(0.32, width * 0.07);
  for (let k = 0; k < floors; k++) {
    const v0 = k * fh;
    const attic = style.attic && k === floors - 1 && floors > 2;
    const french = k > 0 && !attic && k < floors - (floors > 3 ? 1 : 0) && fine;
    const half = Math.min(0.52, pitch * 0.32);
    const arch = style.skin === 'azulBlue' && k > 0 ? half * 0.9 : 0;
    const openings = Array.from({ length: count }, (_, i) => {
      const mid = pitch * (i + 0.5);
      const door = k === 0 && ground;
      const low = door || french ? v0 + 0.05 : v0 + 0.95;
      return { u0: mid - half, u1: mid + half, v0: low, v1: v0 + (door || french ? 2.42 : 2.5), arch, door };
    });
    const skin = attic ? 'slate' : style.skin;
    const banded = style.bands && k % 2 === 1;
    openWall(batch, skin, f, 0, width, v0, v0 + fh, 0, openings, attic ? [1, 1, 1] : banded && skin === 'plaster' ? rgb(style.bands) : wallColor);
    for (const o of openings) {
      reveal(batch, 'granite', f, o, 0, -0.2, GRANITE);
      if (attic) batch.box('paint', f, o.u0 - 0.1, o.u1 + 0.1, o.v1, o.v1 + 0.12, 0, 0.05, rgb(style.atticTrim ?? style.trim), 'b');
      else surround(batch, f, o, shade(GRANITE, 0.92 + random() * 0.12), !(o.door || french));
      if (o.door && random() < 0.6) {
        const leaf = rgb(['#1f4a38', '#6b1f2a', '#4a2c1a', '#274060'][Math.floor(random() * 4)]);
        batch.face('wood', f, o.u0, o.u1, o.v0, o.v1 - 0.45, -0.16, leaf);
        batch.box('paint', f, (o.u0 + o.u1) / 2 - 0.02, (o.u0 + o.u1) / 2 + 0.02, o.v0, o.v1 - 0.45, -0.16, -0.12, shade(leaf, 0.7), 'b');
        pane(batch, f, { ...o, v0: o.v1 - 0.45, arch: 0 }, -0.18, random);
        batch.box('paint', f, o.u0, o.u1, o.v1 - 0.5, o.v1 - 0.44, -0.18, -0.11, leaf, 'b');
      } else {
        pane(batch, f, o, -0.18, random);
        sash(batch, f, o, -0.18, trim, french || o.door ? { bars: [4, 4], panel: 0.55, fine } : { bars: [3, 6], fine });
      }
    }
    if (k > 0) batch.box('granite', f, 0, width, v0 - 0.12, v0 + 0.05, 0, 0.07, GRANITE, 'b');
    if (french) {
      const deep = 0.62;
      const whole = random() < 0.65;
      const spans = whole ? [[0.12, width - 0.12]] : openings.map((o) => [o.u0 - 0.3, o.u1 + 0.3]);
      for (const [a, b] of spans) {
        batch.box('granite', f, a - 0.05, b + 0.05, v0 - 0.14, v0 + 0.03, 0, deep + 0.05, GRANITE, 'b');
        for (let u = a + 0.25; u < b; u += pitch) batch.box('granite', f, u, u + 0.16, v0 - 0.38, v0 - 0.14, 0, deep * 0.6, GRANITE, 'b');
        railing(batch, f, a, b, v0 + 0.03, deep, rail, { dense });
        if (random() < style.laundry) laundry(batch, f, a + 0.1, Math.min(b - 0.1, a + 1.6 + random() * 2), v0 + 0.96, deep + 0.09, random);
      }
    } else if (fine && k > 0 && random() < style.laundry * 0.7) {
      const o = openings[Math.floor(random() * openings.length)];
      laundry(batch, f, o.u0 - 0.35, o.u1 + 0.35, o.v0 - 0.1, 0.35, random);
    }
  }
  if (style.skin !== 'plaster' || random() < 0.6) for (const [a, b] of [[0, pier], [width - pier, width]]) batch.box('granite', f, a, b, 0, height, 0, 0.035, GRANITE, 'bd');
  batch.box('granite', f, -0.05, width + 0.05, height - 0.32, height - 0.12, 0, 0.16, GRANITE, 'b');
  batch.box('granite', f, -0.08, width + 0.08, height - 0.12, height + 0.02, 0, 0.3, GRANITE, 'b');
  if (fine) batch.rod('paint', f.at(width - 0.12, 0, 0.09), f.at(width - 0.12, height, 0.09), 0.045, rgb(random() < 0.5 ? '#6d3a30' : '#7c8184'), 6);
  if (style.awning) awning(batch, f, 1.6, width - 0.3, 2.75, 1.9, rgb('#eee6d2'));
}

export function awning(batch, f, u0, u1, v, deep, color, drop = 0.7) {
  const slope = Math.hypot(deep, drop);
  const n = [0, deep / slope, drop / slope];
  const c = [[u0, v - drop, deep], [u1, v - drop, deep], [u1, v, 0.03], [u0, v, 0.03]];
  batch.quad('canvas', c.map((q) => f.at(...q)), f.dir(...n), c.map((q) => [q[0], q[2]]), color);
  const waves = Math.max(4, Math.round((u1 - u0) / 0.3));
  for (let i = 0; i < waves; i++) {
    const a = u0 + ((u1 - u0) * i) / waves;
    const b = u0 + ((u1 - u0) * (i + 1)) / waves;
    batch.quad('canvas', [f.at(a, v - drop - 0.2, deep), f.at(b, v - drop - 0.2, deep), f.at(b, v - drop, deep), f.at(a, v - drop, deep)], f.dir(0, 0, 1), [[a, 0], [b, 0], [b, 0.2], [a, 0.2]], shade(color, i % 2 ? 0.93 : 1));
  }
  batch.rod('steel', f.at(u0, v - drop, deep), f.at(u1, v - drop, deep), 0.02, [0.7, 0.7, 0.7], 5);
  for (const u of [u0 + 0.1, u1 - 0.1]) batch.rod('steel', f.at(u, v - drop - 0.1, 0.05), f.at(u, v - drop, deep), 0.014, [0.7, 0.7, 0.7], 5);
}

export function roof(batch, ring, y, { over = 0.4, slope = 0.42, material = 'roof', color = [1, 1, 1], ridge = true } = {}) {
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const long = edgesOf(ring).reduce((best, e) => (e.length > best.length ? e : best), { length: 0 });
  const spread = (ux, uz) => Math.max(...ring.map((p) => Math.abs((p[0] - cx) * ux + (p[1] - cz) * uz)));
  const L = spread(long.ux, long.uz);
  const W = spread(-long.uz, long.ux);
  const reach = ridge ? Math.max(0, L - W) : 0;
  const top = y + Math.min(3.4, W * slope);
  const edge = ring.map(([x, z]) => {
    const d = Math.hypot(x - cx, z - cz) || 1;
    return [x + ((x - cx) / d) * over, y, z + ((z - cz) / d) * over];
  });
  const peak = (p) => {
    const t = Math.max(-reach, Math.min(reach, (p[0] - cx) * long.ux + (p[2] - cz) * long.uz));
    return [cx + long.ux * t, top, cz + long.uz * t];
  };
  edge.forEach((a, i) => {
    const b = edge[(i + 1) % edge.length];
    const [pa, pb] = [peak(a), peak(b)];
    const ex = b[0] - a[0];
    const ez = b[2] - a[2];
    const len = Math.hypot(ex, ez);
    if (len < 0.2) return;
    const [ux, uz] = [ex / len, ez / len];
    const run = Math.abs((pa[0] - a[0]) * -uz + (pa[2] - a[2]) * ux) || 1;
    const rise = top - y;
    const s = Math.hypot(run, rise);
    const n = [-uz * (rise / s), run / s, ux * (rise / s)];
    const at = (p) => [(p[0] - a[0]) * ux + (p[2] - a[2]) * uz, p === a || p === b ? 0 : s];
    batch.tri(material, [a, b, pb], n, [at(a), at(b), at(pb)], color);
    if (Math.hypot(pa[0] - pb[0], pa[2] - pb[2]) > 0.05) batch.tri(material, [a, pb, pa], n, [at(a), at(pb), at(pa)], color);
    const low = (p) => [p[0], p[1] - 0.1, p[2]];
    batch.quad('paint', [low(a), low(b), b, a], [-uz, 0, ux], [[0, 0], [len, 0], [len, 0.1], [0, 0.1]], rgb('#7b5a48'));
    batch.quad('paint', [low(b), low(a), [cx, y - 0.1, cz], [cx, y - 0.1, cz]], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], rgb('#8d8578'));
  });
}

function eaveTiles(batch, f, width, height) {
  for (let u = 0.1; u < width; u += 0.21) batch.rod('roof', f.at(u, height + 0.12, 0.1), f.at(u, height + 0.02, 0.56), 0.085, [1.05, 0.95, 0.9], 6);
}

const exposure = (e, others) => {
  const nx = -e.uz;
  const nz = e.ux;
  const top = (t, reach) => others.reduce((h, o) => (inside(o.ring, e.a[0] + (e.b[0] - e.a[0]) * t + nx * reach, e.a[1] + (e.b[1] - e.a[1]) * t + nz * reach) ? Math.max(h, o.top) : h), -Infinity);
  const samples = [0.15, 0.5, 0.85];
  return { covered: Math.min(...samples.map((t) => top(t, PROBE))), crowded: samples.some((t) => top(t, WINDOW_GAP) > -Infinity) };
};

const FOOTING = 4;

export function buildHouses(batch, near, { onTerrace, distance }) {
  const all = near.map((b) => ({ ...b, ring: outline(b.p), top: b.t ?? (onTerrace(b) || b.y < 1.5 ? 0 : b.y) + b.h }));
  for (const b of all) {
    const random = randomFrom(b.id * 7919 + 13);
    const style = styleOf(b, random);
    const base = onTerrace(b) ? TERRACE : Math.max(0, b.y - 0.6);
    const xs = b.ring.map((p) => p[0]);
    const zs = b.ring.map((p) => p[1]);
    const near2 = all.filter((o) => o !== b && o.ring.some((p) => p[0] > Math.min(...xs) - 30 && p[0] < Math.max(...xs) + 30 && p[1] > Math.min(...zs) - 30 && p[1] < Math.max(...zs) + 30));
    const far = distance(b) > 32;
    for (const e of edgesOf(b.ring)) {
      const { covered, crowded } = exposure(e, near2);
      const f = new Frame(e.a[0], base, e.a[1], e.ux, e.uz);
      const height = b.top - base;
      if (covered >= b.top - 0.3) continue;
      const free = covered === -Infinity;
      if (free && !onTerrace(b)) batch.face('granite', f, 0, e.length, -FOOTING, 0.02, 0, GRANITE);
      if (free && !crowded && e.length > 2.1 && height > 2.4) {
        facade(batch, f, e.length, height, style, random, { fine: !far, ground: true, dense: onTerrace(b) });
        if (!far) eaveTiles(batch, f, e.length, height);
        continue;
      }
      const from = free ? 0 : Math.max(0, covered - base - 0.3);
      const material = style.sheet ? 'metal' : 'plaster';
      batch.face(material, f, 0, e.length, from, height, 0, rgb(style.sheet ?? (style.skin === 'plaster' ? style.wall : '#cfc6b4')));
    }
    const rng = random();
    roof(batch, b.ring, b.top + 0.03, { color: [0.85 + rng * 0.25, 0.8 + rng * 0.2, 0.78 + rng * 0.2] });
    if (!far && random() < 0.7) {
      const cx = xs.reduce((s, v) => s + v, 0) / xs.length;
      const cz = zs.reduce((s, v) => s + v, 0) / zs.length;
      const f = new Frame(cx + random() * 2 - 1, b.top + 0.6, cz + random() * 4, 1, 0);
      batch.box('plaster', f, -0.35, 0.35, 0, 2.4, -0.3, 0.3, rgb('#cfc6b6'), 'bd');
      batch.box('granite', f, -0.42, 0.42, 2.4, 2.5, -0.37, 0.37, GRANITE);
    }
  }
  return all;
}

const FAR_WALLS = ['#e8dfcd', '#d8c08a', '#efece4', '#cf9f7e', '#d9cdb6', '#c4c2ba', '#e0b56a', '#b9a99a', '#f1ede2'];

export function buildSkyline(batch, far) {
  for (const b of far) {
    const random = randomFrom(b.id * 31 + 5);
    const ring = outline(b.p);
    const color = shade(rgb(FAR_WALLS[Math.floor(random() * FAR_WALLS.length)]), 0.8 + random() * 0.2);
    const base = b.y - 1.5;
    const height = b.h + 1.5;
    for (const e of edgesOf(ring)) batch.face('far', new Frame(e.a[0], base, e.a[1], e.ux, e.uz), 0, e.length, 0, height, 0, color);
    const r = random();
    const tile = random() < 0.86 ? [0.36 + r * 0.14, 0.13 + r * 0.05, 0.06 + r * 0.03] : [0.3, 0.3, 0.3];
    farRoof(batch, ring, b.y + b.h, tile);
  }
}

function farRoof(batch, ring, y, color) {
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const size = Math.sqrt(Math.abs(area(ring)));
  const top = y + Math.min(3, size * 0.16);
  for (const e of edgesOf(ring)) {
    const run = Math.abs((cx - e.a[0]) * -e.uz + (cz - e.a[1]) * e.ux) || 1;
    const s = Math.hypot(run, top - y);
    batch.tri('far', [[e.a[0], y, e.a[1]], [e.b[0], y, e.b[1]], [cx, top, cz]], [(-e.uz * (top - y)) / s, run / s, (e.ux * (top - y)) / s], [[0, 0], [e.length, 0], [0, s]], color);
  }
}

export { TERRACE, GRANITE, WHITE_PAINT };

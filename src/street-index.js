const CELL_M = 64;
const CROSS_REACH_M = 90;
const WRONG_WAY_PENALTY_M = 30;
const SAME_LEVEL_M = 12;

const keyOf = (i, j) => i * 65536 + j;

function nearestOnSegment(s, x, z) {
  const dx = s.bx - s.ax, dz = s.bz - s.az;
  const len2 = dx * dx + dz * dz;
  const k = len2 > 0 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / len2)) : 0;
  const px = s.ax + dx * k, pz = s.az + dz * k;
  return { px, pz, d: Math.hypot(x - px, z - pz) };
}

export function createStreetIndex(net) {
  const unitsPerMetre = net.S;
  const cell = CELL_M * unitsPerMetre;
  const grid = new Map();
  for (const w of net.ways) {
    if (!w.t?.hw || w.t.tu) continue;
    for (let i = w.start; i < w.start + w.n - 1; i++) {
      const s = { ax: net.X[i], az: net.Z[i], bx: net.X[i + 1], bz: net.Z[i + 1], y: (net.Y[i] + net.Y[i + 1]) / 2, name: w.t.name || '', widthM: w.widthM || 5, oneWay: !!w.t.ow, hw: w.t.hw };
      for (let gi = Math.floor(Math.min(s.ax, s.bx) / cell); gi <= Math.floor(Math.max(s.ax, s.bx) / cell); gi++) {
        for (let gj = Math.floor(Math.min(s.az, s.bz) / cell); gj <= Math.floor(Math.max(s.az, s.bz) / cell); gj++) {
          const key = keyOf(gi, gj);
          if (!grid.has(key)) grid.set(key, []);
          grid.get(key).push(s);
        }
      }
    }
  }

  function around(x, z, radiusM) {
    const r = radiusM * unitsPerMetre;
    const found = new Set();
    for (let i = Math.floor((x - r) / cell); i <= Math.floor((x + r) / cell); i++) {
      for (let j = Math.floor((z - r) / cell); j <= Math.floor((z + r) / cell); j++) {
        for (const s of grid.get(keyOf(i, j)) || []) found.add(s);
      }
    }
    return [...found];
  }

  function streetAt(x, y, z) {
    let on = null, onD = Infinity;
    const reach = CROSS_REACH_M * unitsPerMetre;
    const byName = new Map();
    for (const s of around(x, z, CROSS_REACH_M)) {
      if (!s.name || Math.abs(s.y - y) > SAME_LEVEL_M * unitsPerMetre) continue;
      const { d } = nearestOnSegment(s, x, z);
      if (d > reach) continue;
      if (d < onD) { onD = d; on = s.name; }
      if (d < (byName.get(s.name) ?? Infinity)) byName.set(s.name, d);
    }
    if (!on) return null;
    byName.delete(on);
    const cross = [...byName].sort((a, b) => a[1] - b[1])[0]?.[0] ?? null;
    return { name: on, cross };
  }

  function laneStart(x, z, { heading = null, street = null, accept = () => true, radiusM = 250 } = {}) {
    let best = null, bestScore = Infinity;
    for (const s of around(x, z, radiusM)) {
      if (/^(motorway|trunk)/.test(s.hw) || s.hw === 'steps' || (street && s.name !== street)) continue;
      const p = nearestOnSegment(s, x, z);
      let along = Math.atan2(s.bx - s.ax, -(s.bz - s.az));
      if (heading != null && !s.oneWay && Math.cos(along - heading) < 0) along += Math.PI;
      const turned = heading == null ? 0 : (1 - Math.cos(along - heading)) * WRONG_WAY_PENALTY_M * unitsPerMetre;
      if (p.d + turned >= bestScore) continue;
      const offset = s.oneWay || s.widthM < 5.5 ? 0 : (s.widthM / 4) * unitsPerMetre;
      const at = { x: p.px + Math.cos(along) * offset, z: p.pz + Math.sin(along) * offset };
      if (!accept(at.x, at.z)) continue;
      best = { ...at, heading: Math.atan2(Math.sin(along), Math.cos(along)), name: s.name };
      bestScore = p.d + turned;
    }
    return best;
  }

  return { around, streetAt, laneStart };
}

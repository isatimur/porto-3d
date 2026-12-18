// DOM-free helpers for "walk here" (src/main.js, src/walk.js).

// The camera yaw (radians, 0 = north = -z) that looks from (fx, fz) toward
// (tx, tz); `fallback` when the two points are closer than minDist.
export function yawToward(fx, fz, tx, tz, fallback, minDist = 1e-6) {
  const dx = tx - fx;
  const dz = tz - fz;
  return Math.hypot(dx, dz) > minDist ? Math.atan2(dx, -dz) : fallback;
}

// The walk request for a place: its map point, or null when the place has no
// usable coordinates. `project` maps (lat, lon) to world {x, z}.
export function walkRequest(place, project) {
  const lat = Number(place?.lat);
  const lon = Number(place?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { at: project(lat, lon), faceTarget: true };
}

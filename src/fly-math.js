// Pure helpers for the keyboard and touch flight (camera.js updateFly).
// No three.js and no DOM, so scripts/fly-math.test.mjs runs them in node.

// Speed in world units per second: `perHeight` x the height over the ground,
// held between `min` and `max`; the multiplier (Shift, Alt) comes after.
export function flySpeed(height, mult, { perHeight, min, max }) {
  const base = Math.min(max, Math.max(min, perHeight * Math.max(0, height)));
  return base * mult;
}

// Lowest y the camera may reach at (x, z) while it moves with (vx, vz): the
// highest roof under the camera and under the point `ahead` seconds away,
// plus `clearance`. The look-ahead lifts the camera before a wall, so a fast
// drone does not clip the corner of a house.
export function roofFloor(roofAt, x, z, vx, vz, ahead, clearance) {
  const here = roofAt(x, z);
  if (!(ahead > 0) || (vx === 0 && vz === 0)) return here + clearance;
  const mid = roofAt(x + vx * ahead * 0.5, z + vz * ahead * 0.5);
  const far = roofAt(x + vx * ahead, z + vz * ahead);
  return Math.max(here, mid, far) + clearance;
}

// Raise `y` toward `floor` with a time constant `tau` (seconds). Never lowers
// it, and never leaves it more than `slack` under the floor, so the camera
// does not sit inside a roof while it glides up.
export function liftToFloor(y, floor, dt, tau, slack = 0.5) {
  if (y >= floor) return y;
  const next = y + (floor - y) * (1 - Math.exp(-dt / tau));
  return Math.max(next, floor - slack);
}

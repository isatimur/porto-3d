const GRAVITY = 9.81;
const MASS_KG = 100;
const RIDER_W = 190;
const SPRINT_W = 480;
const MOTOR_W = 250;
const MOTOR_FADE_FROM = 6.2;
const MOTOR_CUTOFF = 7.2;
const MAX_PUSH = 2.2;
const ROLLING = 0.06;
const AIR = 0.003;
const BRAKE = 5.5;
const REVERSE_MAX = 1.1;
const FOOT_DOWN_BELOW = 0.5;
export const TOP_SPEED = 13.9;

const WHEELBASE = 1.1;
const SIDE_GRIP = 4.5;
const STEER_MAX = 0.6;
const STEER_MIN = 0.03;
const STEER_RATE = 6;
const PIVOT_RATE = 0.9;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const createBikeState = () => ({ speed: 0, steer: 0, lean: 0, yawRate: 0 });

function pushAcceleration(speed, throttle, sprint) {
  const motor = MOTOR_W * clamp((MOTOR_CUTOFF - speed) / (MOTOR_CUTOFF - MOTOR_FADE_FROM), 0, 1);
  const watts = ((sprint ? SPRINT_W : RIDER_W) + motor) * throttle;
  return Math.min(MAX_PUSH, watts / (MASS_KG * Math.max(speed, 1)));
}

function nextSpeed(speed, { throttle, sprint, brake, grade }, dt) {
  const pull = -GRAVITY * Math.sin(Math.atan(grade));
  const braking = brake || (throttle < -0.1 && speed > 0);
  if (braking) return Math.max(0, speed - BRAKE * (brake ? 1 : -throttle) * dt);
  if (throttle < -0.1) return Math.max(-REVERSE_MAX, speed - 1.5 * dt);
  const parked = speed === 0 || (Math.abs(speed) < FOOT_DOWN_BELOW && pull < 0.35);
  if (throttle <= 0.1 && parked) return 0;
  if (speed < 0) return Math.min(0, speed + 3 * dt);
  const push = throttle > 0.1 ? pushAcceleration(speed, throttle, sprint) : 0;
  const minimum = throttle > 0.1 ? Math.min(speed + push * dt, 1.2) : 0;
  const next = speed + (push + pull - ROLLING - AIR * speed * speed) * dt;
  return clamp(next, minimum, TOP_SPEED);
}

export function stepBike(state, input, dt) {
  const speed = nextSpeed(state.speed, input, dt);
  const v = Math.abs(speed);
  const steerLimit = clamp(Math.atan((WHEELBASE * SIDE_GRIP) / Math.max(v * v, 0.01)), STEER_MIN, STEER_MAX);
  const steer = state.steer + (input.turn * steerLimit - state.steer) * Math.min(1, STEER_RATE * dt);
  const rolling = (speed * Math.tan(steer)) / WHEELBASE;
  const pivot = v < 0.6 ? input.turn * PIVOT_RATE * (1 - v / 0.6) : 0;
  const yawRate = rolling + pivot;
  const lean = Math.atan((speed * rolling) / GRAVITY);
  return { speed, steer, lean, yawRate };
}

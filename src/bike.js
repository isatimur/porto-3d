import { t } from './i18n.js';
import { METRES_PER_UNIT } from './geo.js';
import { createBikeState, stepBike } from './bike-physics.js';
import { createBikeModel } from './bike-model.js';
import { createBikeHud } from './bike-hud.js';
import { createStreetIndex } from './street-index.js';

const M = 1 / METRES_PER_UNIT;
const FULL_CHARGE_KM = 40;
const BIKE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="6" cy="16" r="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="18" cy="16" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6 16l4-8h5l3 8M10 8l3 8H6M14 5h3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function createBell() {
  let audio = null;
  return function ring() {
    audio ??= new AudioContext();
    audio.resume();
    for (const [delay, strength] of [[0, 1], [0.13, 0.7]]) {
      for (const [hz, level, seconds] of [[2093, 0.16, 1.1], [4310, 0.07, 0.6], [6480, 0.03, 0.3]]) {
        const at = audio.currentTime + delay;
        const tone = audio.createOscillator();
        const gain = audio.createGain();
        tone.frequency.value = hz;
        gain.gain.setValueAtTime(level * strength, at);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
        tone.connect(gain).connect(audio.destination);
        tone.start(at);
        tone.stop(at + seconds);
      }
    }
  };
}

export function createBike({ walk, scene, net, hud, starts = [], project, reducedMotion = false, onChange }) {
  const streets = createStreetIndex(net);
  const ring = createBell();
  let model = null;
  let state = createBikeState();
  let gradeShown = 0;
  let rolledM = 0;
  let riding = false;
  let removeMenu = [];

  const panel = createBikeHud({ streets, starts, hud, onStart: (s) => rideFrom(s), onBell: ring });

  const vehicle = {
    get speedM() {
      return state.speed;
    },
    step(dt, input) {
      state = stepBike(state, input, dt);
      gradeShown += (input.grade - gradeShown) * Math.min(1, dt * 3);
      return state;
    },
    travelled(metres, dt) {
      rolledM += metres * Math.sign(state.speed || 1);
      const actual = dt > 0 ? metres / dt : 0;
      if (actual < Math.abs(state.speed) * 0.92) state = { ...state, speed: Math.sign(state.speed) * actual };
    },
    slow(share) {
      state = { ...state, speed: state.speed * share };
    },
    cameraRoll: () => (reducedMotion ? 0 : -state.lean * 0.45),
    place(dt, { x, y, z, heading, slope }) {
      model.root.position.set(x, y, z);
      model.pose({ heading, slope, steer: state.steer, lean: state.lean, rolledM });
      const kmh = Math.round(Math.abs(state.speed) * 3.6);
      const gradePct = Math.round(gradeShown * 100);
      model.show(kmh, gradePct, Math.max(0.1, 1 - rolledM / 1000 / FULL_CHARGE_KM));
      panel.update(dt, { x, y, z, heading }, kmh, gradePct);
    },
    onEnd: () => finish(),
  };

  function offerBike() {
    hud?.action.set({ id: 'bike-ride', label: t('На велосипед'), kbd: 'E', onPress: () => ride() });
  }

  function ride(heading = null) {
    if (riding || !walk.active) return false;
    model ??= createBikeModel();
    state = createBikeState();
    if (!walk.mount(null, vehicle, heading)) return false;
    riding = true;
    scene.add(model.root);
    document.body.classList.add('is-bike');
    panel.setVisible(true);
    if (hud) {
      hud.action.clear('bike-ride');
      hud.action.set({ id: 'bike-off', label: t('Сойти'), kbd: 'E', onPress: () => walk.dismount() });
      removeMenu = [
        hud.menu.add({ id: 'bike-starts', label: t('Точки старта'), icon: BIKE_ICON, group: 'city', kbd: 'M', onPress: () => panel.openStarts() }),
        hud.menu.add({ id: 'bike-bell', label: t('Звонок'), group: 'play', kbd: 'B', onPress: ring }),
      ];
      const coarse = window.matchMedia('(pointer: coarse)').matches;
      hud.say(coarse ? t('Стик — ехать и рулить, проведите по экрану — смотреть') : t('W — педали, A и D — руль, S — тормоз, Shift — спринт, M — точки старта'), { ms: 8000 });
    }
    onChange?.();
    return true;
  }

  function finish() {
    if (!riding) return;
    riding = false;
    scene.remove(model.root);
    document.body.classList.remove('is-bike');
    panel.setVisible(false);
    for (const remove of removeMenu.splice(0)) remove();
    hud?.action.clear('bike-off');
    if (walk.active) offerBike();
    onChange?.();
  }

  function rideFrom(start) {
    const at = project(start.lat, start.lon);
    const wanted = start.headingDeg == null ? null : (start.headingDeg * Math.PI) / 180;
    const lane = start.exact ? { ...at, heading: wanted } : laneFor(at, wanted, start.street);
    if (!lane || !walk.teleport(lane.x, lane.z)) return false;
    panel.closeStarts();
    state = createBikeState();
    walk.face(lane.heading);
    return true;
  }

  function laneFor(at, heading = null, street = null) {
    return streets.laneStart(at.x, at.z, { heading, street, accept: (x, z) => walk.clear(x, z, 0.9 * M) });
  }

  return {
    ride,
    rideFrom,
    laneFor,
    offerBike,
    get active() {
      return riding;
    },
    get state() {
      const { x, y, z } = walk.position;
      return { ...state, kmh: state.speed * 3.6, grade: gradeShown, rolledM, ...streets.streetAt(x, y, z) };
    },
  };
}

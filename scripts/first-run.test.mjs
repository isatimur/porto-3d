import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldShowGuide, markGuideSeen, flagKey, moveStep, STEPS } from '../src/first-run-core.js';
import { yawToward, walkRequest } from '../src/walk-aim.js';
import { nightLift, NIGHT_LIFT_MAX } from '../src/walk-night.js';
import { messages } from '../src/locales/ui.js';

const store = (seed = {}) => {
  const m = new Map(Object.entries(seed));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};

test('guide shows on a plain first visit', () => {
  assert.equal(shouldShowGuide({ storage: store(), cityId: 'porto' }), true);
});

test('guide never shows again after it is marked seen', () => {
  const s = store();
  assert.equal(markGuideSeen(s, 'porto', 5), true);
  assert.equal(s.m.get(flagKey('porto')), '5');
  assert.ok(flagKey('porto').includes('porto'));
  assert.equal(shouldShowGuide({ storage: s, cityId: 'porto' }), false);
  assert.equal(shouldShowGuide({ storage: s, cityId: 'braga' }), true); // per city
});

test('guide skips deep links, kiosks, play pages, scripted browsers and blocked storage', () => {
  const base = { storage: store(), cityId: 'porto' };
  assert.equal(shouldShowGuide({ ...base, hash: '#place=x' }), false);
  assert.equal(shouldShowGuide({ ...base, kiosk: true }), false);
  assert.equal(shouldShowGuide({ ...base, play: true }), false);
  assert.equal(shouldShowGuide({ ...base, automated: true }), false);
  assert.equal(shouldShowGuide({ storage: null, cityId: 'porto' }), false);
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.equal(shouldShowGuide({ storage: broken, cityId: 'porto' }), false);
  assert.equal(markGuideSeen(broken, 'porto'), false);
});

test('steps move and clamp', () => {
  assert.equal(STEPS.length, 3);
  assert.equal(moveStep(0, -1), 0);
  assert.equal(moveStep(0, 1), 1);
  assert.equal(moveStep(2, 1), 2);
});

test('every guide string has pt and en', () => {
  const keys = ['Добро пожаловать в Порту', 'Шаг {n} из {total}', 'Дальше', 'Назад', 'Пропустить', 'Начать', 'Как добраться ↗', 'Войти в прогулку у этого места'];
  for (const s of STEPS) keys.push(s.title, s.body.desktop, s.body.phone);
  for (const k of keys) {
    assert.ok(messages[k]?.[0] && messages[k]?.[1], `missing translation: ${k}`);
  }
});

test('yawToward: north is 0, east is +90 degrees, near points use the fallback', () => {
  assert.equal(yawToward(0, 0, 0, -10, 9), 0);
  assert.ok(Math.abs(yawToward(0, 0, 10, 0, 9) - Math.PI / 2) < 1e-9);
  assert.equal(yawToward(0, 0, 0.1, 0.1, 9, 1), 9);
});

test('walkRequest projects a place and rejects one without coordinates', () => {
  const project = (lat, lon) => ({ x: lon * 2, z: -lat });
  assert.deepEqual(walkRequest({ lat: 41.14, lon: -8.61 }, project), { at: { x: -17.22, z: -41.14 }, faceTarget: true });
  assert.equal(walkRequest({ lat: 'x', lon: 1 }, project), null);
  assert.equal(walkRequest(null, project), null);
});

test('nightLift is 0 by day, max at night, monotonic and safe on bad input', () => {
  assert.equal(nightLift(0), 0);
  assert.equal(nightLift(1), NIGHT_LIFT_MAX);
  assert.ok(nightLift(0.3) < nightLift(0.6));
  assert.equal(nightLift(NaN), 0);
  assert.equal(nightLift(7), NIGHT_LIFT_MAX);
});

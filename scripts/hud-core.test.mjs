import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAYOUTS, layoutFor, createToastQueue, pickAction, pickObjective, objectiveMore, readHudSave, sheetInset, chipFor, keyClashes, menuModel, menuKeyTarget } from '../src/hud-core.js';

const m = (coarse, w, h, anyCoarse = coarse) => ({ coarse, anyCoarse, portrait: h >= w, w, h });

test('layoutFor: every row of spec 3.1', () => {
  assert.deepEqual(LAYOUTS, ['phone-p', 'phone-l', 'tablet', 'desktop']);
  assert.equal(layoutFor(m(true, 390, 844)), 'phone-p');
  assert.equal(layoutFor(m(true, 844, 390)), 'phone-l');
  assert.equal(layoutFor(m(true, 820, 1180)), 'tablet');
  assert.equal(layoutFor(m(true, 1180, 820)), 'tablet');
  assert.equal(layoutFor(m(false, 1440, 900)), 'desktop');
});

test('layoutFor: edge rows', () => {
  // a fine pointer at 500 px wide is desktop, not a phone
  assert.equal(layoutFor(m(false, 500, 900)), 'desktop');
  // a landscape phone 520 px tall is a tablet
  assert.equal(layoutFor(m(true, 1000, 520)), 'tablet');
  // a touch laptop with a fine primary pointer stays desktop
  assert.equal(layoutFor(m(false, 1280, 800, true)), 'desktop');
  // a coarse portrait screen over 600 px wide is a tablet
  assert.equal(layoutFor(m(true, 700, 1000)), 'tablet');
});

test('toast queue: shows, queues, and the next one follows expiry', () => {
  const q = createToastQueue();
  assert.equal(q.push({ text: 'a', ms: 1000 }, 0), 'shown');
  assert.equal(q.push({ text: 'b', ms: 1000 }, 10), 'queued');
  assert.equal(q.current().text, 'a');
  assert.equal(q.current().until, 1000);
  assert.equal(q.tick(500).text, 'a');
  // tick drops the expired toast and shows the next
  const next = q.tick(1000);
  assert.equal(next.text, 'b');
  assert.equal(next.until, 2000);
  assert.equal(q.tick(2000), null);
});

test('toast queue: a higher priority replaces at once, and the replaced toast is dropped', () => {
  const q = createToastQueue();
  q.push({ text: 'low', ms: 5000, priority: 0 }, 0);
  assert.equal(q.push({ text: 'high', ms: 1000, priority: 1 }, 100), 'shown');
  assert.equal(q.current().text, 'high');
  assert.equal(q.tick(1100), null, 'the replaced toast does not come back');
});

test('toast queue: waiting order is priority, then the oldest', () => {
  const q = createToastQueue();
  q.push({ text: 'now', ms: 100, priority: 2 }, 0);
  q.push({ text: 'w0', ms: 100, priority: 0 }, 1);
  q.push({ text: 'w1', ms: 100, priority: 1 }, 2);
  q.push({ text: 'w1b', ms: 100, priority: 1 }, 3);
  assert.equal(q.tick(100).text, 'w1');
  assert.equal(q.tick(200).text, 'w1b');
  assert.equal(q.tick(300).text, 'w0');
});

test('toast queue: drop rule at the cap of 3', () => {
  const q = createToastQueue({ cap: 3 });
  q.push({ text: 'now', ms: 1000, priority: 5 }, 0);
  q.push({ text: 'a', ms: 1000, priority: 1 }, 1);
  q.push({ text: 'b', ms: 1000, priority: 0 }, 2);
  q.push({ text: 'c', ms: 1000, priority: 0 }, 3);
  // a fourth: drops the lowest waiting one, the oldest first (b)
  assert.equal(q.push({ text: 'd', ms: 1000, priority: 1 }, 4), 'queued');
  // lower than all waiting ones (a 1, c 0, d 1): dropped itself
  assert.equal(q.push({ text: 'e', ms: 1000, priority: -1 }, 5), 'dropped');
  const order = [];
  for (let t = 1000; q.tick(t); t += 1000) order.push(q.current().text);
  assert.deepEqual(order, ['a', 'd', 'c']);
  q.clear();
  assert.equal(q.current(), null);
});

test('pickAction: priority, then dist, then the newest', () => {
  const talk = { id: 'mission-talk', priority: 40, dist: 3, seq: 1 };
  const coder = { id: 'coder-chat', priority: 30, dist: 1, seq: 2 };
  const ride = { id: 'mission-ride', priority: 20, dist: 1, seq: 3 };
  assert.equal(pickAction([coder, talk, ride]).id, 'mission-talk');
  assert.equal(pickAction([coder, ride]).id, 'coder-chat');
  const a = { id: 'a', priority: 10, dist: 2, seq: 1 };
  const b = { id: 'b', priority: 10, dist: 1, seq: 0 };
  assert.equal(pickAction([a, b]).id, 'b', 'smaller dist wins a priority tie');
  const c = { id: 'c', priority: 10, dist: 1, seq: 5 };
  assert.equal(pickAction([b, c]).id, 'c', 'newest wins a full tie');
  // same-id set keeps its place: the caller keeps seq, so the tie order holds
  const b2 = { ...b, dist: 1 };
  assert.equal(pickAction([b2, c]).id, 'c');
  assert.equal(pickAction([]), null);
});

test('pickAction: an action tied to a sheet drops out while that sheet is open (F12)', () => {
  const look = { id: 'learn-look', priority: 10, dist: 0, seq: 1, sheet: 'learn' };
  const other = { id: 'x', priority: 5, dist: 0, seq: 2 };
  assert.equal(pickAction([look, other]).id, 'learn-look');
  assert.equal(pickAction([look, other], 'learn').id, 'x', 'Look drops out with sheet learn open');
  assert.equal(pickAction([look], 'learn'), null);
  assert.equal(pickAction([look, other], null).id, 'learn-look', 'it comes back on close');
  assert.equal(pickAction([look, other], 'festa-card').id, 'learn-look', 'another sheet does not hide it');
  // the mission-sheet rule is unchanged
  assert.equal(pickAction([look, { id: 'mission-talk', priority: 1, seq: 3 }], 'mission').id, 'mission-talk');
});

test('pickAction: with the mission sheet open only mission-* ids count', () => {
  const coder = { id: 'coder-chat', priority: 30, dist: 0, seq: 1 };
  const look = { id: 'learn-look', priority: 10, dist: 0, seq: 2 };
  const off = { id: 'mission-off', priority: 50, dist: 0, seq: 0 };
  assert.equal(pickAction([coder, look], 'mission'), null);
  assert.equal(pickAction([coder, look, off], 'mission').id, 'mission-off');
  assert.equal(pickAction([coder, look], 'place').id, 'coder-chat');
});

test('pickObjective: mode filter, kind order, then order', () => {
  const items = [
    { id: 'g', kind: 'game', order: 0 },
    { id: 'm2', kind: 'mission', order: 2 },
    { id: 'm1', kind: 'mission', order: 1 },
  ];
  assert.equal(pickObjective(items, 'walk').id, 'm1');
  assert.equal(pickObjective(items, 'game').id, 'g');
  assert.equal(pickObjective(items, 'map'), null);
  assert.equal(pickObjective([], 'walk'), null);
});

test('pickObjective: walk order mission, daily, set (play-mobile-v2 3.8)', () => {
  const set = { id: 'festa-set', kind: 'set' }, daily = { id: 'festa-daily', kind: 'daily' }, mission = { id: 'm', kind: 'mission' };
  assert.equal(pickObjective([set, daily, mission], 'walk').id, 'm');
  assert.equal(pickObjective([set, daily], 'walk').id, 'festa-daily');
  assert.equal(pickObjective([set], 'walk').id, 'festa-set');
  assert.equal(pickObjective([set, daily], 'map'), null);
});

test('objectiveMore: other live kinds of the mode', () => {
  const set = { id: 's', kind: 'set' }, daily = { id: 'd', kind: 'daily' }, mission = { id: 'm', kind: 'mission' };
  assert.equal(objectiveMore([mission, daily], 'walk'), 1);
  assert.equal(objectiveMore([mission, daily, set], 'walk'), 2);
  assert.equal(objectiveMore([daily], 'walk'), 0);
  assert.equal(objectiveMore([set, { id: 's2', kind: 'set' }], 'walk'), 0);
  assert.equal(objectiveMore([mission, daily], 'map'), 0);
  assert.equal(objectiveMore([], 'walk'), 0);
});

test('readHudSave: defaults on bad input', () => {
  const d = { v: 1, hand: 'right', hintSeen: false };
  assert.deepEqual(readHudSave('{oops'), d);
  assert.deepEqual(readHudSave(null), d);
  assert.deepEqual(readHudSave(JSON.stringify({ v: 2, hand: 'left' })), d);
  assert.deepEqual(readHudSave(JSON.stringify({ v: 1, hand: 'up', hintSeen: 'yes' })), d);
  assert.deepEqual(readHudSave(JSON.stringify({ v: 1, hand: 'left', hintSeen: true })), { v: 1, hand: 'left', hintSeen: true });
});

test('sheetInset: phone-p peek and full, a phone-l panel, no sheet', () => {
  assert.deepEqual(sheetInset('phone-p', 'peek', { top: 442, left: 0, vw: 390, vh: 844 }), { right: 0, bottom: 402 });
  assert.deepEqual(sheetInset('phone-p', 'full', { top: 127, left: 0, vw: 390, vh: 844 }), { right: 0, bottom: 0 });
  // 288 px panel plus the 59 px inset
  assert.deepEqual(sheetInset('phone-l', 'peek', { top: 0, left: 497, vw: 844, vh: 390 }), { right: 347, bottom: 0 });
  assert.deepEqual(sheetInset('desktop', 'full', { top: 0, left: 1100, vw: 1440, vh: 900 }), { right: 340, bottom: 0 });
  assert.deepEqual(sheetInset('phone-p', null, { top: 0, left: 0, vw: 390, vh: 844 }), { right: 0, bottom: 0 });
});

test('chipFor: with a key, without a key, no action (hud-one-v1 F2)', () => {
  assert.deepEqual(chipFor({ id: 'festa-pick', label: 'Pick up', kbd: 'G' }), { hidden: false, text: 'G · Pick up' });
  assert.deepEqual(chipFor({ id: 'x', label: 'Look', kbd: null }), { hidden: false, text: 'Look' });
  assert.deepEqual(chipFor({ id: 'x', label: 'Look' }), { hidden: false, text: 'Look' });
  assert.deepEqual(chipFor(null), { hidden: true, text: '' });
});

// the Keys table of docs/specs/hud-one-v1.md (walk mode under hud): test
// data, not shell code. HUD rows are action.set({ kbd }) pairs.
const KEYS_HUD = [
  { id: 'mission-talk', kbd: 'E' },
  { id: 'mission-ride', kbd: 'F' },
  { id: 'mission-off', kbd: 'F' },
  { id: 'festa-pick', kbd: 'G' },
  { id: 'festa-stamp', kbd: 'G' },
  { id: 'learn-look', kbd: 'L' },
  { id: 'coder-chat', kbd: 'T' },
  { id: 'mochila', kbd: 'B' },
];
// keys other listeners own (walk view, movement, social mic)
const NON_HUD = ['V', 'M', 'W', 'A', 'S', 'D'];

test('keyClashes: the Keys table has no clash', () => {
  assert.deepEqual(keyClashes(KEYS_HUD), []);
});

test('keyClashes: festa-pick and guide-x on G clash', () => {
  assert.deepEqual(keyClashes([...KEYS_HUD, { id: 'guide-x', kbd: 'G' }]), [{ kbd: 'G', owners: ['festa', 'guide'] }]);
});

test('keyClashes: mission-off and mission-ride on F are one owner', () => {
  assert.deepEqual(keyClashes([{ id: 'mission-off', kbd: 'F' }, { id: 'mission-ride', kbd: 'F' }]), []);
  assert.deepEqual(keyClashes([{ id: 'a-1', kbd: null }, { id: 'b-1', kbd: null }]), [], 'no key, no clash');
});

test('Keys table: no HUD row uses a non-HUD key', () => {
  assert.deepEqual(KEYS_HUD.filter((r) => NON_HUD.includes(r.kbd)), []);
});

test('menuKeyTarget: the sheet key rule', () => {
  const bag = { id: 'mochila', kbd: 'B', modes: ['walk'] };
  const other = { id: 'other', kbd: 'B', modes: ['walk'] };
  const mapOnly = { id: 'mapx', kbd: 'N', modes: ['map'] };
  assert.equal(menuKeyTarget([bag], 'walk', 'KeyX', null), null, 'no match');
  assert.equal(menuKeyTarget([bag], 'walk', 'KeyB', null), bag, 'walk match');
  assert.equal(menuKeyTarget([mapOnly], 'walk', 'KeyN', null), null, 'a map-only item in walk');
  assert.equal(menuKeyTarget([bag], 'walk', 'KeyB', 'mission'), null, 'another sheet open');
  assert.equal(menuKeyTarget([bag], 'walk', 'KeyB', 'mochila'), bag, 'its own sheet open');
  assert.equal(menuKeyTarget([bag, other], 'walk', 'KeyB', null), bag, 'first wins');
  assert.equal(menuKeyTarget([{ id: 'nokey', modes: ['walk'] }], 'walk', 'KeyB', null), null, 'no kbd');
});

// the callers table of docs/specs/hud-one-v1.md (Phase 3), in the order the
// page adds them: the shell's Left-handed first
const MENU_CALLERS = [
  { id: 'Left-handed', group: 'settings', order: 10, modes: ['walk', 'game'] },
  { id: 'Sound', group: 'settings', order: 20, modes: ['game'] },
  { id: 'Controls', group: 'settings', order: 30, modes: ['game'] },
  { id: 'Fix the map', group: 'settings', order: 30, modes: ['walk'] },
  { id: 'Stamp book', group: 'play', order: 10, modes: ['walk'] },
  { id: 'In the city', group: 'city', order: 10, modes: ['walk'] },
  { id: 'Ask the guide', group: 'city', order: 20, modes: ['walk'] },
  { id: 'Phrase book', group: 'play', order: 20, modes: ['walk'] },
];
const ids = (model) => model.map(({ group, items }) => [group, items.map((i) => i.id)]);

test('menuModel: the callers table in walk mode', () => {
  assert.deepEqual(ids(menuModel(MENU_CALLERS, 'walk')), [
    ['play', ['Stamp book', 'Phrase book']],
    ['city', ['In the city', 'Ask the guide']],
    ['settings', ['Left-handed', 'Fix the map']],
  ]);
});

test('menuModel: the callers table in game mode (mode filter)', () => {
  assert.deepEqual(ids(menuModel(MENU_CALLERS, 'game')), [['settings', ['Left-handed', 'Sound', 'Controls']]]);
  assert.deepEqual(menuModel(MENU_CALLERS, 'map'), []);
});

test('menuModel: group order, then order, then insertion on a tie', () => {
  const m = menuModel([
    { id: 's', group: 'settings', order: 0 },
    { id: 'c2', group: 'city', order: 5 },
    { id: 'p', group: 'play', order: 9 },
    { id: 'c1', group: 'city', order: 1 },
    { id: 'c3', group: 'city', order: 5 },
  ], 'walk');
  assert.deepEqual(ids(m), [['play', ['p']], ['city', ['c1', 'c2', 'c3']], ['settings', ['s']]]);
});

test('menuModel: empty groups hidden; no group means settings; no modes means walk', () => {
  assert.deepEqual(ids(menuModel([{ id: 'a' }, { id: 'b', group: 'nope', order: -1 }], 'walk')), [['settings', ['b', 'a']]]);
  assert.deepEqual(ids(menuModel([{ id: 'p', group: 'play', modes: ['walk'] }], 'walk')), [['play', ['p']]]);
  assert.deepEqual(menuModel([], 'walk'), []);
});

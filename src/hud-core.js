// HUD v2 core (docs/specs/play-mobile-v1.md 4.1): pure rules with no DOM, so
// node --test covers them (scripts/hud-core.test.mjs). src/hud.js is the
// shell that uses them.

export const LAYOUTS = ['phone-p', 'phone-l', 'tablet', 'desktop'];

// the layout class (spec 3.1), first match wins
export function layoutFor({ coarse, portrait, w, h }) {
  if (coarse && portrait && w <= 600) return 'phone-p';
  if (coarse && !portrait && h <= 500) return 'phone-l';
  if (coarse) return 'tablet';
  return 'desktop';
}

// One toast line (spec 3.6). A higher priority replaces the toast on screen
// at once (the replaced one is dropped); otherwise a toast waits. At most
// `cap` wait: a new one drops the waiting toast with the lowest priority,
// the oldest first, or itself when it is lower than all of them.
export function createToastQueue({ cap = 3 } = {}) {
  let cur = null;
  let waiting = [];
  let seq = 0;
  const show = (t, now) => {
    cur = { text: t.text, ms: t.ms, priority: t.priority, until: now + t.ms };
  };
  return {
    push({ text, ms = 2600, priority = 0 }, nowMs) {
      const t = { text, ms, priority, seq: seq++ };
      if (cur && cur.until <= nowMs) this.tick(nowMs);
      if (!cur) {
        show(t, nowMs);
        return 'shown';
      }
      if (priority > cur.priority) {
        show(t, nowMs);
        return 'shown';
      }
      if (waiting.length >= cap) {
        let low = 0;
        for (let i = 1; i < waiting.length; i++) {
          const a = waiting[i], b = waiting[low];
          if (a.priority < b.priority || (a.priority === b.priority && a.seq < b.seq)) low = i;
        }
        if (priority < waiting[low].priority) return 'dropped';
        waiting.splice(low, 1);
      }
      waiting.push(t);
      return 'queued';
    },
    current() {
      return cur;
    },
    // after expiry: the next waiting toast, highest priority first, then the oldest
    tick(nowMs) {
      while (cur && cur.until <= nowMs) {
        cur = null;
        if (!waiting.length) break;
        let best = 0;
        for (let i = 1; i < waiting.length; i++) {
          const a = waiting[i], b = waiting[best];
          if (a.priority > b.priority || (a.priority === b.priority && a.seq < b.seq)) best = i;
        }
        const [t] = waiting.splice(best, 1);
        show(t, nowMs);
      }
      return cur;
    },
    clear() {
      cur = null;
      waiting = [];
    },
  };
}

// The context button (spec 3.5): the highest priority, then the smallest
// dist, then the newest (seq). With the mission sheet open only mission-*
// actions count.
export function pickAction(actions, openId = null) {
  let best = null;
  for (const a of actions) {
    if (openId === 'mission' && !String(a.id).startsWith('mission-')) continue;
    // an action tied to a sheet drops out while that sheet is open (hud-one-v1, F12)
    if (a.sheet && a.sheet === openId) continue;
    if (!best || a.priority > best.priority
      || (a.priority === best.priority && ((a.dist ?? 0) < (best.dist ?? 0)
        || ((a.dist ?? 0) === (best.dist ?? 0) && (a.seq ?? 0) > (best.seq ?? 0))))) best = a;
  }
  return best;
}

// The key chip in bc (hud-one-v1, Changes to the shell 1): every top action
// shows on a fine pointer; with a key it reads "G · Pick up".
export const chipFor = (a) => ({ hidden: !a, text: a ? (a.kbd ? `${a.kbd} · ${a.label}` : a.label) : '' });

// Keys with two or more owners (hud-one-v1, Changes to the shell 2). pairs:
// [{ id, kbd }]; the owner is the id prefix before the first '-'
// (mission-talk -> mission). An entry with no kbd holds no key.
export function keyClashes(pairs) {
  const byKey = new Map();
  for (const { id, kbd } of pairs) {
    if (!kbd) continue;
    const owner = String(id).split('-')[0];
    if (!byKey.has(kbd)) byKey.set(kbd, []);
    const owners = byKey.get(kbd);
    if (!owners.includes(owner)) owners.push(owner);
  }
  return [...byKey].filter(([, owners]) => owners.length > 1).map(([kbd, owners]) => ({ kbd, owners }));
}

// The HUD menu (hud-one-v1, Changes to the shell 3): the items of the mode,
// sorted by group (play, city, settings), then order, then insertion. An item
// with no group (or an unknown one) is in settings. Empty groups are left out.
export const MENU_GROUPS = ['play', 'city', 'settings'];
export function menuModel(items, mode) {
  const byGroup = new Map(MENU_GROUPS.map((g) => [g, []]));
  items.forEach((it, i) => {
    if (!(it.modes ?? ['walk']).includes(mode)) return;
    const g = MENU_GROUPS.includes(it.group) ? it.group : 'settings';
    byGroup.get(g).push({ it, i });
  });
  const out = [];
  for (const [group, list] of byGroup) {
    if (!list.length) continue;
    list.sort((a, b) => (a.it.order ?? 0) - (b.it.order ?? 0) || a.i - b.i);
    out.push({ group, items: list.map((x) => x.it) });
  }
  return out;
}

// The sheet key of a menu item (play-mobile-v3 Phase 3): the first item whose kbd
// matches the key code and whose modes hold the mode, only when no sheet is open
// or the open sheet is the item's own (then the caller closes it).
export function menuKeyTarget(items, mode, code, openId = null) {
  return items.find((it) => it.kbd && code === 'Key' + it.kbd && (it.modes ?? ['walk']).includes(mode) && (openId == null || openId === it.id)) || null;
}

// objective kinds per mode, in order (spec 3.7; festas daily and set,
// play-mobile-v2 3.8)
const KINDS = { walk: ['mission', 'daily', 'set'], game: ['game'], map: [] };
export function pickObjective(items, mode) {
  const kinds = KINDS[mode] || [];
  let best = null;
  for (const it of items) {
    const k = kinds.indexOf(it.kind);
    if (k < 0) continue;
    const bk = best ? kinds.indexOf(best.kind) : Infinity;
    if (!best || k < bk || (k === bk && (it.order ?? 0) < (best.order ?? 0))) best = it;
  }
  return best;
}

// The "+n" mark (hud-one-v1, Changes to the shell 6): how many other kinds of
// the mode have a live item, besides the picked one.
export function objectiveMore(items, mode) {
  const kinds = KINDS[mode] || [];
  const live = new Set();
  for (const it of items) if (kinds.includes(it.kind)) live.add(it.kind);
  return Math.max(0, live.size - 1);
}

// the save porto-hud-v1 (spec 3.14)
export function readHudSave(raw) {
  const out = { v: 1, hand: 'right', hintSeen: false };
  let o;
  try {
    o = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!o || typeof o !== 'object' || o.v !== 1) return out;
  if (o.hand === 'left') out.hand = 'left';
  out.hintSeen = o.hintSeen === true;
  return out;
}

// the edge an open sheet covers (spec 3.6), CSS px. layout: a LAYOUTS
// class; height: 'peek' | 'full' | null (no sheet); top, left: the sheet's
// getBoundingClientRect(); vw, vh: the viewport
export function sheetInset(layout, height, { top = 0, left = 0, vw = 0, vh = 0 } = {}) {
  if (!height) return { right: 0, bottom: 0 };
  if (layout === 'phone-p') return height === 'peek' ? { right: 0, bottom: Math.max(0, vh - top) } : { right: 0, bottom: 0 };
  return { right: Math.max(0, vw - left), bottom: 0 };
}

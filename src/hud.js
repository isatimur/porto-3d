// HUD v2 shell, from braga-3d (docs/port-game-hud.md); off with ?hud=1.
// Seven slots in one CSS grid (#hud), a banner layer, one sheet at a time
// (#hud-sheets), one toast line and one status line in `bc`, the context
// button in `br`, the objective in `tc` and the HUD menu ("⋯") in `tr`.
// Modules mount their own nodes into the slots and keep their logic; the
// rules (layout class, toast queue, action and objective picks, the save,
// the sheet inset) live in hud-core.js. All module text goes in with
// textContent. Save: localStorage porto-hud-v1.
import './hud.css';
import './hud-map.css';
import { t } from './i18n.js';
import { layoutFor, createToastQueue, pickAction, pickObjective, objectiveMore, readHudSave, sheetInset, chipFor, keyClashes, menuModel, menuKeyTarget } from './hud-core.js';

const SAVE_KEY = 'porto-hud-v1';
const SLOTS = ['tl', 'tr', 'tc', 'rc', 'bl', 'br', 'bc'];
// the mode each sheet opens in (spec 3.6); setMode closes the others
const SHEET_MODES = { mission: 'walk', chat: 'walk', people: 'walk', place: 'walk', 'bike-starts': 'walk', coder: 'walk', learn: 'walk', 'festa-card': 'walk', 'game-help': 'game', 'game-finale': 'game', 'game-clue': 'game' };
const svg = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
export const ICONS = {
  'mission-off': svg('<path d="M5 4h7v6h5l-5 6-5-6h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M4 20h16" stroke="currentColor" stroke-width="2"/>'),
  'mission-talk': svg('<path d="M4 5h16v10H10l-4 4v-4H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'),
  'coder-chat': svg('<path d="M4 5h16v10H10l-4 4v-4H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'),
  'mission-ride': svg('<circle cx="6" cy="18" r="2.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="18" cy="18" r="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6 18h9l2-12h3M15 6h-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  'bike-ride': svg('<circle cx="6" cy="16" r="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="18" cy="16" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6 16l4-8h5l3 8M10 8l3 8H6M14 5h3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'),
  'bike-off': svg('<circle cx="12" cy="4.5" r="2.2" fill="currentColor"/><path d="M12 8l-2 6 3 2 1 5M10 14l-2 7M12 8l4 3 2 .5M11.5 9L8 11l-1 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'),
  'learn-look': svg('<circle cx="10" cy="10" r="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="m15 15 5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  // festas (play-mobile-v2 6.7): a medal on a ribbon, and a round stamp
  'festa-pick': svg('<path d="M8 3h8l-2 6h-4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="15" r="5.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m12 12.5.8 1.7 1.8.2-1.3 1.2.4 1.8-1.7-.9-1.7.9.4-1.8-1.3-1.2 1.8-.2z" fill="currentColor"/>'),
  'festa-stamp': svg('<path d="M9 3h6v5l-1 3h-4l-1-3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M4 14h16v3H4zM6 20h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>'),
  eye: svg('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="currentColor"/>'),
  more: svg('<circle cx="5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="19" cy="12" r="2" fill="currentColor"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'),
};

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';
const isField = (el) => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || !!el?.isContentEditable;

export function createHud({ reducedMotion = false, storage = globalThis.localStorage, root = document.body } = {}) {
  let mode = 'map';
  let openId = null;
  let open_ = null; // { id, el, anchor, onClose, opener, roles }
  let height = null;
  // ------------------------------------------------------------ save
  let save;
  let memory = null; // blocked storage: memory for the page
  try {
    save = readHudSave(storage?.getItem(SAVE_KEY));
  } catch {
    save = readHudSave(null);
  }
  const writeSave = () => {
    memory = JSON.stringify(save);
    try {
      storage?.setItem(SAVE_KEY, memory);
    } catch {
      // blocked: the page keeps it in memory
    }
  };

  // ------------------------------------------------------------ DOM
  const hud = document.createElement('div');
  hud.id = 'hud';
  hud.dataset.mode = 'map';
  hud.dataset.hand = save.hand;
  const slots = {};
  for (const name of SLOTS) {
    const s = document.createElement('div');
    s.className = 'hud-slot';
    s.dataset.slot = name;
    hud.appendChild(s);
    slots[name] = s;
  }
  // bc: the toast, the status line, the key chip (fine pointer)
  const toastEl = document.createElement('p');
  toastEl.className = 'hud-toast';
  toastEl.hidden = true;
  const statusEl = document.createElement('div');
  statusEl.className = 'hud-status';
  statusEl.hidden = true;
  const keyChip = document.createElement('button');
  keyChip.type = 'button';
  keyChip.className = 'hud-key';
  keyChip.hidden = true;
  slots.bc.append(toastEl, statusEl, keyChip);
  // br: the context button
  const actBtn = document.createElement('button');
  actBtn.type = 'button';
  actBtn.className = 'hud-act';
  actBtn.hidden = true;
  actBtn.innerHTML = '<span class="hud-act-icon"></span><span class="hud-act-label"></span>';
  slots.br.appendChild(actBtn);
  // tr: the menu button
  const menuBtn = document.createElement('button');
  menuBtn.type = 'button';
  menuBtn.className = 'hud-menu-btn';
  menuBtn.setAttribute('aria-haspopup', 'menu');
  menuBtn.setAttribute('aria-expanded', 'false');
  menuBtn.setAttribute('aria-label', t('Другие действия'));
  menuBtn.innerHTML = ICONS.more;
  slots.tr.appendChild(menuBtn);

  const banner = document.createElement('div');
  banner.className = 'hud-banner';
  banner.hidden = true;
  banner.setAttribute('aria-hidden', 'true');
  banner.innerHTML = '<p class="hud-banner-big"></p><p class="hud-banner-small"></p>';

  const sheets = document.createElement('div');
  sheets.id = 'hud-sheets';
  const sheet = document.createElement('section');
  sheet.className = 'hud-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'false');
  sheet.setAttribute('aria-labelledby', 'hud-sheet-title');
  sheet.hidden = true;
  sheet.innerHTML = `<div class="hud-sheet-handle" aria-hidden="true"></div>
    <header class="hud-sheet-head"><h2 class="hud-sheet-title" id="hud-sheet-title"></h2>
    <button type="button" class="hud-sheet-close">${ICONS.close}</button></header>
    <div class="hud-sheet-body"></div>`;
  sheets.appendChild(sheet);
  const sheetTitle = sheet.querySelector('.hud-sheet-title');
  const sheetClose = sheet.querySelector('.hud-sheet-close');
  sheetClose.setAttribute('aria-label', t('Закрыть'));
  const sheetBody = sheet.querySelector('.hud-sheet-body');
  const handle = sheet.querySelector('.hud-sheet-handle');

  const live = document.createElement('div');
  live.id = 'hud-live';
  live.className = 'hud-live';
  live.setAttribute('aria-live', 'polite');

  const menuEl = document.createElement('div');
  menuEl.id = 'hud-menu';
  menuEl.className = 'hud-menu';
  menuEl.setAttribute('popover', 'manual');
  menuEl.setAttribute('role', 'menu');
  menuEl.setAttribute('aria-label', t('Другие действия'));

  root.append(hud, banner, sheets, live, menuEl);

  // ------------------------------------------------------------ layout
  const mq = {
    coarse: matchMedia('(pointer: coarse)'),
    anyCoarse: matchMedia('(any-pointer: coarse)'),
    portrait: matchMedia('(orientation: portrait)'),
  };
  let layout = null;
  const layoutCbs = new Set();
  const insetCbs = new Set();
  const sheetCbs = new Set(); // onSheet: cb(id) after open, cb(null) after close
  function readLayout() {
    const next = layoutFor({ coarse: mq.coarse.matches, anyCoarse: mq.anyCoarse.matches, portrait: innerHeight >= innerWidth, w: innerWidth, h: innerHeight });
    document.documentElement.dataset.hudAny = mq.anyCoarse.matches ? 'coarse' : 'fine';
    if (next === layout) return;
    layout = next;
    document.documentElement.dataset.hud = layout;
    for (const cb of layoutCbs) cb(layout);
    if (openId) placeSheet();
  }
  const onVv = () => document.documentElement.style.setProperty('--vvh', `${Math.round(window.visualViewport.height)}px`);
  const onResize = () => {
    readLayout();
    if (openId) placeSheet();
  };
  window.addEventListener('resize', onResize);
  for (const m of Object.values(mq)) m.addEventListener('change', onResize);
  window.visualViewport?.addEventListener('resize', onVv);
  if (window.visualViewport) onVv();
  readLayout();

  // ------------------------------------------------------------ live region
  let liveText = '';
  const announce = (text) => {
    if (!text || text === liveText) return;
    liveText = text;
    live.textContent = text;
  };

  // ------------------------------------------------------------ bc
  const queue = createToastQueue({ cap: 3 });
  let toastTimer = 0;
  const statuses = []; // [{ key, value, anchor }] newest last
  function renderBc() {
    const cur = queue.current();
    const toast = !!cur;
    toastEl.hidden = !toast;
    if (toast && toastEl.textContent !== cur.text) toastEl.textContent = cur.text;
    const st = statuses[statuses.length - 1] || null;
    statusEl.hidden = toast || !st;
    // the status line holds one value: text, or a mounted node
    const want = st ? st.value : null;
    if (statusEl.firstChild !== want && !(typeof want === 'string' && statusEl.dataset.text === want)) {
      for (const s of statuses) if (s.value instanceof Node && s.value.parentNode === statusEl) statusEl.removeChild(s.value);
      statusEl.textContent = '';
      delete statusEl.dataset.text;
      if (typeof want === 'string') {
        statusEl.textContent = want;
        statusEl.dataset.text = want;
      } else if (want instanceof Node) statusEl.appendChild(want);
    }
    slots.bc.dataset.busy = toast ? 'toast' : st ? 'status' : '';
  }
  function armToast() {
    clearTimeout(toastTimer);
    const cur = queue.current();
    if (!cur) return;
    toastTimer = setTimeout(() => {
      queue.tick(performance.now());
      const next = queue.current();
      if (next) announce(next.text);
      renderBc();
      armToast();
    }, Math.max(0, cur.until - performance.now()) + 5);
  }
  function say(text, { ms = 2600, priority = 0 } = {}) {
    if (!text) return;
    const r = queue.push({ text: String(text), ms, priority }, performance.now());
    if (r === 'shown') announce(String(text));
    renderBc();
    armToast();
  }
  function status(key, value) {
    const i = statuses.findIndex((s) => s.key === key);
    if (i >= 0) {
      const old = statuses[i];
      if (old.value === value) return;
      unmountStatus(old);
      statuses.splice(i, 1);
    }
    if (value != null && value !== '') {
      const entry = { key, value: value instanceof Node ? value : String(value), anchor: null };
      if (entry.value instanceof Node && entry.value.parentNode) {
        entry.anchor = document.createComment(`hud-status ${key}`);
        entry.value.parentNode.insertBefore(entry.anchor, entry.value);
      }
      statuses.push(entry);
    }
    renderBc();
  }
  function unmountStatus(s) {
    if (s.value instanceof Node) {
      if (s.anchor?.parentNode) s.anchor.parentNode.replaceChild(s.value, s.anchor);
      else s.value.remove();
    }
  }

  // ------------------------------------------------------------ actions
  const actions = new Map();
  let actSeq = 0;
  let shown = null;
  const fineQ = matchMedia('(pointer: fine)');
  function renderAction() {
    const a = mode === 'walk' || mode === 'game' ? pickAction([...actions.values()], openId) : null;
    const key = a ? `${a.id}|${a.label}|${a.name}|${a.kbd}` : '';
    if (key === shown) return;
    shown = key;
    const chip = chipFor(a);
    actBtn.hidden = !a;
    keyChip.hidden = chip.hidden;
    if (!a) return;
    actBtn.dataset.id = a.id;
    actBtn.querySelector('.hud-act-icon').innerHTML = ICONS[a.id] || ICONS['mission-talk'];
    actBtn.querySelector('.hud-act-label').textContent = a.label;
    const aria = a.name ? `${a.label}: ${a.name}` : a.label;
    actBtn.setAttribute('aria-label', aria);
    keyChip.textContent = chip.text;
    keyChip.setAttribute('aria-label', aria);
    announce(aria);
  }
  const fire = () => {
    const a = pickAction([...actions.values()], openId);
    a?.onPress?.();
  };
  actBtn.addEventListener('click', fire);
  keyChip.addEventListener('click', fire);
  // every { id, kbd } an action ever set, for the key clash smoke check
  const kbdSeen = new Map();
  const action = {
    set({ id, label, name = '', kbd, priority = 0, dist = 0, sheet = null, onPress }) {
      kbdSeen.set(id, { id, kbd });
      const old = actions.get(id);
      if (old && old.label === label && old.name === name && old.kbd === kbd && old.priority === priority && old.dist === dist && old.sheet === sheet) {
        old.onPress = onPress;
        return;
      }
      actions.set(id, { id, label, name, kbd, priority, dist, sheet, onPress, seq: old ? old.seq : ++actSeq });
      renderAction();
    },
    clear(id) {
      if (!actions.delete(id)) return;
      renderAction();
    },
  };

  // ------------------------------------------------------------ objective
  const objectives = new Map();
  let objShown = null; // { item, anchor }
  const objText = document.createElement('span');
  objText.className = 'hud-objective-text';
  const moreEl = document.createElement('span');
  moreEl.className = 'hud-objective-more';
  moreEl.setAttribute('aria-hidden', 'true');
  let onMore = null;
  function renderObjective() {
    const list = [...objectives.values()];
    const it = pickObjective(list, mode);
    const n = it ? objectiveMore(list, mode) : 0;
    if (objShown?.item === it && it && objShown.text === it.text && objShown.more === n) return;
    const prev = objShown;
    const same = !!it && prev?.item === it && prev.text === it.text;
    // put the last node back
    if (objShown?.item?.el && objShown.anchor?.parentNode) objShown.anchor.parentNode.replaceChild(objShown.item.el, objShown.anchor);
    else if (objShown?.item?.el && objShown.item.el.parentNode === slots.tc) objShown.item.el.remove();
    objText.remove();
    moreEl.remove();
    const tc = slots.tc;
    tc.onclick = null;
    tc.onkeydown = null;
    tc.removeAttribute('role');
    tc.removeAttribute('tabindex');
    objShown = null;
    tc.hidden = !it;
    hud.dataset.objective = it ? 'on' : '';
    if (!it) return;
    let anchor = null;
    if (it.el) {
      if (it.el.parentNode) {
        anchor = document.createComment(`hud-objective ${it.id}`);
        it.el.parentNode.insertBefore(anchor, it.el);
      }
      tc.appendChild(it.el);
    } else {
      objText.textContent = it.text;
      tc.appendChild(objText);
    }
    if (n > 0) {
      moreEl.textContent = `+${n}`;
      tc.appendChild(moreEl);
    }
    const tap = it.onTap ? () => it.onTap() : n > 0 && onMore ? () => onMore() : null;
    if (tap) {
      tc.setAttribute('role', 'button');
      tc.tabIndex = 0;
      tc.onclick = tap;
      tc.onkeydown = (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        tap();
      };
    }
    objShown = { item: it, anchor, text: it.text, more: n };
    const more = t('Ещё целей: {n}').replace('{n}', String(n));
    if (!same) announce((it.el ? it.el.textContent.trim() : it.text) + (n > 0 ? `. ${more}` : ''));
    else if (n > 0) announce(more);
  }
  const objective = {
    set({ id, kind, text = '', el = null, order = 0, onTap = null }) {
      const old = objectives.get(id);
      if (old && old.kind === kind && old.text === text && old.el === el && old.order === order && old.onTap === onTap) return;
      objectives.set(id, { id, kind, text, el, order, onTap });
      if (old && objShown?.item === old) objShown.item = objectives.get(id);
      renderObjective();
    },
    clear(id) {
      if (!objectives.delete(id)) return;
      renderObjective();
    },
    onMore(cb) {
      onMore = typeof cb === 'function' ? cb : null;
    },
  };
  slots.tc.hidden = true;

  // ------------------------------------------------------------ banner
  let bannerTimer = 0;
  let bannerText = '';
  function endBanner() {
    clearTimeout(bannerTimer);
    banner.hidden = true;
    banner.classList.remove('is-on');
    const text = bannerText;
    bannerText = '';
    return text;
  }
  function showBanner(big, small = '', { s = 2.2, kind = '' } = {}) {
    const text = small ? `${big} · ${small}` : String(big);
    if (openId) {
      say(text, { priority: 1 });
      return;
    }
    endBanner();
    bannerText = text;
    banner.querySelector('.hud-banner-big').textContent = big;
    const sm = banner.querySelector('.hud-banner-small');
    sm.textContent = small || '';
    sm.hidden = !small;
    banner.dataset.kind = kind;
    // at most as wide as the tc column (spec 3.2)
    const r = slots.tc.getBoundingClientRect();
    const g = hud.getBoundingClientRect();
    const wide = r.width > 0 ? r : { left: g.left + 12, width: g.width - 24 };
    const side = layout === 'phone-p' ? 60 : 0; // phone-p: tc is full width; keep clear of rc
    banner.style.left = `${Math.round(wide.left + side)}px`;
    banner.style.width = `${Math.round(wide.width - 2 * side)}px`;
    banner.hidden = false;
    banner.classList.toggle('is-still', reducedMotion);
    requestAnimationFrame(() => banner.classList.add('is-on'));
    announce(text);
    bannerTimer = setTimeout(endBanner, s * 1000);
  }

  // ------------------------------------------------------------ sheets
  function placeSheet() {
    if (!open_) return;
    sheet.dataset.height = height;
    hud.dataset.sheet = height;
    if (layout === 'phone-p' && height === 'peek') {
      // the bottom edge 8 px above the control row (spec 3.6: the top of br,
      // y 662 at 390×844); with no context action br is short, so the row
      // top is the higher of bl and br
      const tops = [slots.br, slots.bl].map((s) => s.getBoundingClientRect()).filter((r) => r.height > 0).map((r) => r.top);
      const top = tops.length ? Math.min(...tops) : innerHeight - 140;
      sheet.style.bottom = `${Math.round(innerHeight - top + 8)}px`;
    } else sheet.style.bottom = '';
    emitInset();
  }
  function emitInset() {
    const r = sheet.getBoundingClientRect();
    const inset = open_ ? sheetInset(layout, height, { top: r.top, left: r.left, vw: innerWidth, vh: innerHeight }) : { right: 0, bottom: 0 };
    for (const cb of insetCbs) cb(inset);
  }
  function open(id, el, { height: h = 'peek', title = '', onClose = null, focus } = {}) {
    if (!el) return;
    if (openId === id && open_?.el === el) {
      sheetTitle.textContent = title;
      return;
    }
    // a different sheet starts at the top of the shared body (a same-id redraw keeps its place)
    const resetScroll = openId !== id;
    // a live banner ends at once; its text goes to the toast
    const was = endBanner();
    if (openId) close(openId);
    if (was) say(was, { priority: 1 });
    const anchor = document.createComment(`hud-sheet ${id}`);
    el.parentNode?.insertBefore(anchor, el);
    // the sheet is the one dialog: strip the roles of the panel it holds
    const roles = [];
    for (const n of [el, ...el.querySelectorAll('[role=dialog]')]) {
      if (n.getAttribute('role') === 'dialog' || n.hasAttribute('aria-modal')) {
        roles.push([n, n.getAttribute('role'), n.getAttribute('aria-modal')]);
        n.removeAttribute('role');
        n.removeAttribute('aria-modal');
      }
    }
    const opener = document.activeElement;
    open_ = { id, el, anchor, onClose, opener, roles };
    openId = id;
    height = h === 'full' ? 'full' : 'peek';
    sheetTitle.textContent = title;
    sheetBody.appendChild(el);
    sheet.hidden = false;
    if (resetScroll) sheetBody.scrollTop = 0; // after the sheet shows: a hidden box ignores scrollTop
    sheet.classList.toggle('is-still', reducedMotion);
    hud.dataset.sheetId = id;
    closeMenu(false);
    placeSheet();
    renderAction();
    const f = focus === undefined ? mode === 'walk' : focus;
    if (f === true) sheetBody.querySelector(FOCUSABLE)?.focus({ preventScroll: true });
    else if (f instanceof HTMLElement) f.focus({ preventScroll: true });
    for (const cb of sheetCbs) cb(id);
  }
  function close(id) {
    if (!open_ || openId !== id) return;
    const o = open_;
    open_ = null;
    openId = null;
    height = null;
    sheet.hidden = true;
    delete hud.dataset.sheet;
    delete hud.dataset.sheetId;
    if (o.anchor.parentNode) o.anchor.parentNode.replaceChild(o.el, o.anchor);
    else o.el.remove();
    for (const [n, role, modal] of o.roles) {
      if (role) n.setAttribute('role', role);
      if (modal != null) n.setAttribute('aria-modal', modal);
    }
    emitInset();
    renderAction();
    o.onClose?.();
    const a = document.activeElement;
    if ((!a || a === document.body || sheet.contains(a)) && o.opener instanceof HTMLElement && o.opener.isConnected) o.opener.focus({ preventScroll: true });
    for (const cb of sheetCbs) cb(null);
  }
  sheetClose.addEventListener('click', () => openId && close(openId));
  // the drag handle snaps between the two heights (phone-p)
  let dragY = null;
  handle.addEventListener('pointerdown', (e) => {
    dragY = e.clientY;
    try { handle.setPointerCapture(e.pointerId); } catch { /* scripted pointer */ }
  });
  handle.addEventListener('pointerup', (e) => {
    if (dragY == null || !open_) return;
    const dy = e.clientY - dragY;
    dragY = null;
    if (Math.abs(dy) < 24) return;
    height = dy < 0 ? 'full' : 'peek';
    placeSheet();
  });

  // ------------------------------------------------------------ menu
  const items = [];
  let menuOpen = false;
  function closeMenu(refocus = true) {
    if (!menuOpen) return;
    menuOpen = false;
    try { menuEl.hidePopover(); } catch { /* not shown */ }
    menuBtn.setAttribute('aria-expanded', 'false');
    if (refocus) menuBtn.focus({ preventScroll: true });
  }
  // the menu's own chrome (hud-one-v1 Engine rule): group titles and one note
  const GROUP_TITLES = { play: 'Играть', city: 'Город', settings: 'Настройки' };
  const notes = new Map(); // key -> text
  const para = (cls, text) => {
    const p = document.createElement('p');
    p.className = cls;
    p.setAttribute('role', 'presentation');
    p.textContent = text;
    return p;
  };
  function openMenu() {
    menuEl.textContent = '';
    const groups = menuModel(items, mode);
    if (!groups.length) return;
    const note = [...notes.values()][0];
    if (note) menuEl.appendChild(para('hud-menu-note', note));
    for (const { group, items: list } of groups) {
      if (groups.length > 1) menuEl.appendChild(para('hud-menu-group', t(GROUP_TITLES[group])));
      for (const it of list) menuEl.appendChild(menuItem(it));
    }
    try { menuEl.showPopover(); } catch { return; }
    const r = menuBtn.getBoundingClientRect();
    const top = Math.round(r.bottom + 6);
    menuEl.style.top = `${top}px`;
    menuEl.style.maxHeight = `calc(var(--vvh, 100dvh) - ${top + 8}px - var(--sa-b, 0px))`;
    menuEl.style.right = `${Math.round(innerWidth - r.right)}px`;
    menuOpen = true;
    menuBtn.setAttribute('aria-expanded', 'true');
    menuEl.querySelector('button')?.focus({ preventScroll: true });
  }
  function menuItem(it) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'hud-menu-item';
    b.dataset.menuId = it.id;
    // the icon is an SVG string from code, never user text; an item with no
    // icon keeps an empty box so the labels line up
    const ic = document.createElement('span');
    ic.className = 'hud-menu-icon';
    ic.setAttribute('aria-hidden', 'true');
    if (it.icon) ic.innerHTML = it.icon;
    b.append(ic, document.createTextNode(it.label));
    if (it.kbd) {
      const k = document.createElement('kbd');
      k.className = 'hud-menu-kbd';
      k.textContent = it.kbd;
      k.setAttribute('aria-hidden', 'true');
      b.append(k);
    }
    if (it.checked) {
      b.setAttribute('role', 'menuitemcheckbox');
      b.setAttribute('aria-checked', String(!!it.checked()));
    } else b.setAttribute('role', 'menuitem');
    b.addEventListener('click', () => {
      const before = openId;
      closeMenu(false);
      it.onPress?.();
      if (openId === before) menuBtn.focus({ preventScroll: true });
    });
    return b;
  }
  menuBtn.addEventListener('click', () => (menuOpen ? closeMenu() : openMenu()));
  menuEl.addEventListener('keydown', (e) => {
    const list = [...menuEl.querySelectorAll('button')];
    const i = list.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = list.length;
      list[(i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n]?.focus();
    } else if (e.key === 'Tab') {
      closeMenu();
    }
  });
  const onDocDown = (e) => {
    if (menuOpen && !menuEl.contains(e.target) && !menuBtn.contains(e.target)) closeMenu(false);
  };
  document.addEventListener('pointerdown', onDocDown, true);
  const menu = {
    // group: 'play' | 'city' | 'settings'; within a group, order then insertion
    add({ id, label, icon = null, group = 'settings', order = 0, modes = ['walk'], checked = null, kbd = null, onPress }) {
      const it = { id, label, icon, group, order, modes, checked, kbd, onPress };
      if (kbd) kbdSeen.set(id, { id, kbd });
      items.push(it);
      return () => {
        if (kbd) kbdSeen.delete(id);
        const i = items.indexOf(it);
        if (i >= 0) items.splice(i, 1);
      };
    },
    // one note per key (text null clears it); the menu shows the first set text
    note(key, text) {
      if (text == null) notes.delete(key);
      else notes.set(key, String(text));
    },
    close: () => closeMenu(),
  };
  let hand = save.hand;
  menu.add({
    id: 'hand',
    label: t('Для левши'),
    group: 'settings',
    order: 10,
    modes: ['walk', 'game'],
    checked: () => hand === 'left',
    onPress: () => {
      hand = hand === 'left' ? 'right' : 'left';
      hud.dataset.hand = hand;
      save.hand = hand;
      writeSave();
    },
  });

  // ------------------------------------------------------------ keys (spec 3.9)
  const onKey = (e) => {
    if (document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') {
      if (menuOpen) {
        closeMenu();
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (openId) {
        close(openId);
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }
    if (mode !== 'walk' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || isField(e.target)) return;
    const match = [...actions.values()].filter((a) => a.kbd && e.code === 'Key' + a.kbd);
    const a = pickAction(match, openId);
    if (a) {
      a.onPress?.();
      e.preventDefault();
      return;
    }
    const mi = menuKeyTarget(items, mode, e.code, openId);
    if (!mi) return;
    closeMenu();
    if (openId === mi.id) close(openId);
    else mi.onPress?.();
    e.preventDefault();
  };
  window.addEventListener('keydown', onKey, true);

  // ------------------------------------------------------------ mode
  function setMode(next) {
    closeMenu(false);
    if (openId && SHEET_MODES[openId] !== next) close(openId);
    mode = next;
    hud.dataset.mode = next;
    actions.clear();
    objectives.clear();
    for (const s of statuses.splice(0)) unmountStatus(s);
    shown = null;
    renderAction();
    renderObjective();
    renderBc();
  }

  return {
    get layout() {
      return layout;
    },
    onLayout(cb) {
      layoutCbs.add(cb);
      return () => layoutCbs.delete(cb);
    },
    slot(name) {
      return name === 'banner' ? banner : slots[name];
    },
    menu,
    open,
    close,
    get openId() {
      return openId;
    },
    onInset(cb) {
      insetCbs.add(cb);
      return () => insetCbs.delete(cb);
    },
    // cb(id) after a sheet opens, cb(null) after it closes
    onSheet(cb) {
      sheetCbs.add(cb);
      return () => sheetCbs.delete(cb);
    },
    say,
    status,
    banner: showBanner,
    action,
    objective,
    setMode,
    get mode() {
      return mode;
    },
    get hand() {
      return hand;
    },
    // the first-walk hint (spec 3.5): shown once per device
    get hintSeen() {
      return save.hintSeen;
    },
    set hintSeen(v) {
      save.hintSeen = !!v;
      writeSave();
    },
    get fine() {
      return fineQ.matches;
    },
    get state() {
      const a = pickAction([...actions.values()], openId);
      const o = pickObjective([...objectives.values()], mode);
      const cur = queue.current();
      const st = statuses[statuses.length - 1];
      return {
        layout, mode, openId, height, menuOpen,
        action: a ? a.id : null,
        objective: o ? { id: o.id, kind: o.kind } : null,
        kinds: [...new Set([...objectives.values()].map((x) => x.kind))],
        toast: cur ? cur.text : null,
        status: st ? (typeof st.value === 'string' ? st.value : st.key) : null,
        banner: banner.hidden ? null : bannerText,
        hand,
        saved: memory,
        keyClashes: keyClashes([...kbdSeen.values()]),
      };
    },
    dispose() {
      if (openId) close(openId);
      closeMenu(false);
      clearTimeout(toastTimer);
      clearTimeout(bannerTimer);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onResize);
      for (const m of Object.values(mq)) m.removeEventListener('change', onResize);
      window.visualViewport?.removeEventListener('resize', onVv);
      document.removeEventListener('pointerdown', onDocDown, true);
      hud.remove();
      banner.remove();
      sheets.remove();
      live.remove();
      menuEl.remove();
      delete document.documentElement.dataset.hud;
      delete document.documentElement.dataset.hudAny;
    },
  };
}

// Phone map screen v2, from braga-3d (docs/port-game-hud.md). At 600 px
// and under the map screen has three homes for its controls: a top row (the brand tile, the real
// search field, the weather chip), a slim column of round buttons on the right (cinema, layers,
// compass) and a tab bar at the bottom (Map, Walk, Today, Learn, Offline). Above the tab bar
// floats the "different place every day" card. The Places and Routes lists, the old bottom sheet
// (.side), open as a sheet from the search panel's two chips. The tile opens the Menu.
// This module moves the real elements, so every handler and id keeps working, and puts them
// back above 600 px, where desktop and tablet stay as they were. The look lives in
// src/phone-v2.css, under body.ph2. The Today, Learn and Offline tabs hide when
// their button is missing (Porto has none of the three).
import './phone-v2.css';
import { t } from './i18n.js';

const MQ = '(max-width: 600px)';
const DETENTS = ['closed', 'half', 'full'];
const HALF_MIN = 300; // px: a half sheet never gets shorter than this, plus the home-indicator inset
const DRAG_MIN = 120; // px: a sheet dragged below this closes
const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, cls, attrs = {}) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};
const svg = (cls, d) => {
  const n = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  n.setAttribute('viewBox', '0 0 20 20');
  n.setAttribute('aria-hidden', 'true');
  n.setAttribute('class', `ph-ico ${cls}`);
  n.innerHTML = d;
  return n;
};
const ICONS = {
  sun: '<circle cx="10" cy="10" r="3.6" /><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4" />',
  map: '<path d="M3 5.4 7.2 3.6l5.6 2L17 3.8v10.8l-4.2 1.8-5.6-2L3 16.2z" /><path d="M7.2 3.6v10.8M12.8 5.6v10.8" />',
  walk: '<circle cx="11.2" cy="3.8" r="1.7" /><path d="M10.6 7 8.3 11.6l2.4 2 .8 4.2M8.3 11.6 6.4 17.4M10.6 7l3 2.4 2 .4M9.8 8.4 7 9.5l-.8 2.4" />',
  today: '<rect x="3" y="4.5" width="14" height="12.5" rx="2.2" /><path d="M3 8.6h14M7 2.8v3M13 2.8v3" />',
  game: '<path d="M10 2.8l6.4 7.2-6.4 7.2L3.6 10z" /><path d="M10 6.4v7.2M6.8 10h6.4" />',
  learn: '<path d="M10 5.4C8.6 4.2 6.2 3.8 3 4v10.8c3.2-.2 5.6.2 7 1.4 1.4-1.2 3.8-1.6 7-1.4V4c-3.2-.2-5.6.2-7 1.4zM10 5.4v10.8" />',
  offline: '<path d="M10 3.2v9.2M6.4 9l3.6 3.7L13.6 9M4 16.6h12" />',
  saved: '<path d="M4.2 10.4l4 4 7.6-8.4" />',
  layers: '<path d="M10 3 17 7l-7 4-7-4zM3.6 10.4 10 14l6.4-3.6M3.6 13.6 10 17.2l6.4-3.6" />',
  info: '<circle cx="10" cy="10" r="7.4" /><path d="M10 9v5M10 6.1v.1" />',
  star: '<path d="M10 2.6l2.2 4.6 5 .6-3.7 3.4 1 5L10 13.7 5.5 16.2l1-5L2.8 7.8l5-.6z" />',
};
const setText = (n, text) => { if (n.textContent !== text) n.textContent = text; };

export function installPhoneV2() {
  const mq = window.matchMedia(MQ);
  const body = document.body;
  const side = $('.side');
  const topbar = $('#topbar');
  if (!side || !topbar) return { active: false };
  if (new URLSearchParams(location.search).get('perf') === '1') body.classList.add('ph2-perf');

  const moved = []; // { node, marker } in the order they moved
  const parts = {}; // the elements this module makes
  let active = false;
  let detent = 'closed';
  let tabState = '';
  let offlineState = '';
  let observers = [];

  // the safe-area insets in px, read once from a probe
  let probe = null;
  const insets = () => {
    if (!probe) {
      probe = el('div');
      probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:var(--ph-t,0px) 0 var(--ph-b,0px) 0';
      body.append(probe);
    }
    const cs = getComputedStyle(probe);
    return { top: parseFloat(cs.paddingTop) || 0, bottom: parseFloat(cs.paddingBottom) || 0 };
  };

  // a control that presses a real one (a tool in the Menu, which stays in the page). A toggle that
  // is open closed itself on the pointerdown outside it: do not reopen it.
  function proxy(b, target) {
    let wasOpen = false;
    b.addEventListener('pointerdown', () => { wasOpen = target()?.getAttribute('aria-expanded') === 'true'; }, true);
    b.addEventListener('click', () => {
      const tg = target();
      if (!tg || wasOpen) { wasOpen = false; return; }
      tg.click();
    });
  }

  // ------------------------------------------------------------ elements it makes
  function build() {
    parts.col = el('div', 'ph-col', { role: 'group', 'aria-label': t('Карта') });
    parts.grab = el('div', 'ph-grab', { 'aria-hidden': 'true' });
    parts.sheetX = el('button', 'ph-sheet-x', { type: 'button', 'aria-label': t('Закрыть') });
    parts.sheetX.textContent = '×';
    // the tab bar
    parts.tabs = el('nav', 'ph-tabs', { 'aria-label': t('Навигация') });
    const tab = (key, id, label, icon, targetId) => {
      const b = el('button', 'ph-tab', { type: 'button', id });
      b.append(svg('ph-tab-ico', icon), el('span', 'ph-tab-label'));
      b.lastChild.textContent = label;
      b.dataset.tab = key;
      if (targetId) b.dataset.target = targetId;
      return b;
    };
    parts.tabMap = tab('map', 'ph-tab-map', t('Карта'), ICONS.map);
    parts.walk = tab('walk', 'ph-walk', t('Пешком'), ICONS.walk, 'walk-toggle');
    // Porto has no calendar, so the third tab starts the game ("Azulejo")
    parts.today = tab('today', 'ph-today', t('Игра'), ICONS.game, 'game-toggle');
    parts.learn = tab('learn', 'ph-learn', t('Учить'), ICONS.learn, 'caderneta-toggle');
    parts.offline = tab('offline', 'ph-offline', t('Офлайн'), ICONS.offline, 'offline-open');
    parts.offlineIcon = parts.offline.querySelector('.ph-tab-ico');
    parts.offlineLabel = parts.offline.querySelector('.ph-tab-label');
    parts.tabs.append(parts.tabMap, parts.walk, parts.today, parts.learn, parts.offline);
    // the Menu opens from the brand tile
    parts.tile = $('.brand-tile');
    // the credit, the scrim
    parts.info = el('button', 'ph-info', { type: 'button', id: 'ph-info', 'aria-controls': 'attribution', 'aria-expanded': 'false', 'aria-label': t('Источники данных и лицензии') });
    parts.info.append(svg('ph-info-ico', ICONS.info));
    parts.scrim = el('div', 'ph-scrim', { id: 'ph-scrim', 'aria-hidden': 'true' });
    // the weather chip
    parts.sun = svg('ph-sun', ICONS.sun);
    parts.temp = el('span', 'ph-temp');
    parts.layersIco = svg('ph-layers-ico', ICONS.layers);
    parts.atmoLive = el('p', 'ph-atmo-live');
    parts.atmoLive.hidden = true;
    // the search panel's two chips open the lists
    parts.chipPlaces = el('button', 'search-chip ph-chip', { type: 'button', id: 'ph-chip-places' });
    parts.chipPlaces.textContent = t('Места');
    parts.chipRoutes = el('button', 'search-chip ph-chip', { type: 'button', id: 'ph-chip-routes' });
    parts.chipRoutes.textContent = t('Маршруты');
    parts.questLink = el('button', 'ph-quest-link', { type: 'button', id: 'ph-quest' });
    parts.questLink.append(svg('ph-act-ico', ICONS.star), el('span', 'ph-act-label'));
    parts.questLink.lastChild.textContent = t('Исторические маршруты');
    // the daily place, floating above the tab bar, fed from the Discover card
    parts.daily = el('section', 'ph-daily');
    parts.daily.hidden = true;
    parts.dailyImg = el('img', 'ph-daily-img', { alt: '', decoding: 'async' });
    parts.dailyBody = el('div', 'ph-daily-body');
    parts.dailyEyebrow = el('p', 'ph-daily-eyebrow');
    parts.dailyName = el('button', 'ph-daily-name', { type: 'button' });
    parts.dailyGo = el('a', 'ph-daily-go', { target: '_blank', rel: 'noopener noreferrer' });
    parts.dailyBody.append(parts.dailyEyebrow, parts.dailyName, parts.dailyGo);
    parts.daily.append(parts.dailyImg, parts.dailyBody);

    for (const b of [parts.walk, parts.today, parts.learn, parts.offline]) proxy(b, () => document.getElementById(b.dataset.target));
    proxy(parts.questLink, () => document.getElementById('quest-toggle'));
    proxy(parts.tile, () => $('#tools-toggle'));
    parts.tile.addEventListener('keydown', (e) => {
      if (active && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); $('#tools-toggle')?.click(); }
    });
    parts.tabMap.addEventListener('click', goMap);
    parts.sheetX.addEventListener('click', () => setDetent('closed'));
    const openList = (tabId) => {
      $('#search-close')?.click();
      $(tabId)?.click();
      setDetent('half');
    };
    parts.chipPlaces.addEventListener('click', () => openList('#tab-places'));
    parts.chipRoutes.addEventListener('click', () => openList('#tab-routes'));
    // a tap on the card opens the place card, as the Discover button does; the link keeps its own job
    const explore = () => $('#view-discover .discover-button.is-primary')?.click();
    parts.dailyName.addEventListener('click', explore);
    parts.dailyImg.addEventListener('click', explore);
  }

  // the Map tab: nothing open, the map on its own
  function goMap() {
    closeAll();
    for (const c of Object.values(cards)) if (c.open()) c.close();
    if (hudSheet()) $('#hud-sheets .hud-sheet-close')?.click();
    setDetent('closed');
  }

  // ------------------------------------------------------------ moves
  function move(node, dest) {
    if (!node || moved.some((m) => m.node === node)) return;
    const marker = document.createComment('ph2');
    node.before(marker);
    moved.push({ node, marker });
    dest.append(node);
  }
  const COL_ORDER = ['#cinema-toggle', '#locate-btn', '.ls-open', '#compass'];
  function tryMoves() {
    if (!active) return;
    for (const sel of COL_ORDER) move($(sel), parts.col);
    move($('#atmo-btn'), topbar);
    const grp = $('#tools-sheet .tools-group[data-group="offline"]');
    if (grp) move($('#offline-open'), grp);
    // the order of the column: cinema, locate, layers, compass
    const have = COL_ORDER.map((s) => $(s, parts.col)).filter(Boolean);
    if (have.some((n, i) => parts.col.children[i] !== n)) for (const n of have) parts.col.append(n);
    decorate();
    syncTabs();
    syncDaily();
  }
  function restore() {
    while (moved.length) {
      const { node, marker } = moved.pop();
      marker.replaceWith(node);
    }
  }

  // sun and temperature in the weather chip, a layers icon, the tile as a button, the search chips
  function decorate() {
    const atmo = $('#atmo-btn');
    if (atmo && !atmo.contains(parts.sun)) atmo.prepend(parts.sun, parts.temp);
    const ls = $('.ls-open');
    if (ls && !ls.contains(parts.layersIco)) {
      ls.setAttribute('aria-label', t('Слои'));
      ls.textContent = '';
      ls.append(parts.layersIco);
    }
    const cin = $('#cinema-toggle');
    if (cin && !cin.getAttribute('aria-label')) cin.setAttribute('aria-label', t('Кино'));
    if (!parts.atmoLive.isConnected) $('#atmo .atmo-head')?.after(parts.atmoLive);
    if (!parts.questLink.isConnected) $('#view-routes')?.prepend(parts.questLink);
    const filters = $('.search-filters');
    if (filters && !parts.chipPlaces.isConnected) filters.prepend(parts.chipPlaces, parts.chipRoutes);
    const tile = parts.tile;
    if (tile && tile.getAttribute('role') !== 'button') {
      tile.removeAttribute('aria-hidden');
      tile.setAttribute('role', 'button');
      tile.setAttribute('tabindex', '0');
      tile.setAttribute('aria-label', t('Меню'));
    }
  }
  function undecorate() {
    for (const n of [parts.sun, parts.temp, parts.atmoLive, parts.questLink, parts.chipPlaces, parts.chipRoutes]) n.remove();
    $('#atmo-btn')?.classList.remove('has-temp');
    const ls = $('.ls-open');
    if (ls && ls.contains(parts.layersIco)) {
      parts.layersIco.remove();
      ls.textContent = t('Слои');
      ls.removeAttribute('aria-label');
    }
    const tile = parts.tile;
    if (tile) {
      tile.setAttribute('aria-hidden', 'true');
      tile.removeAttribute('role');
      tile.removeAttribute('tabindex');
      tile.removeAttribute('aria-label');
    }
    offlineState = '';
    tabState = '';
  }

  // ------------------------------------------------------------ live state of the controls
  const offlineOpen = () => { const p = $('#offline-panel'); return !!p && !p.hidden; };
  // under HUD One the calendar and the Caderneta are HUD sheets (#hud[data-sheet-id]); the old calendar panel stays for ?hud=1
  const hudSheet = () => $('#hud')?.dataset.sheetId || '';
  const calendarOpen = () => { const p = $('#calendar'); return (!!p && !p.hidden) || hudSheet() === 'calendar'; };
  const learnOpen = () => hudSheet() === 'caderneta';
  function syncTabs() {
    if (!active) return;
    const ready = window.__porto?.ready === true;
    for (const b of [parts.walk, parts.today, parts.learn, parts.offline]) {
      const exists = !!document.getElementById(b.dataset.target);
      if (b.disabled === exists) b.disabled = !exists;
      const hide = !exists && ready;
      if (b.hidden !== hide) b.hidden = hide;
    }
    // the selected tab: what is open, else the map
    const sel = offlineOpen() ? 'offline' : calendarOpen() ? 'today' : learnOpen() ? 'learn' : 'map';
    if (sel !== tabState) {
      tabState = sel;
      for (const b of parts.tabs.children) {
        if (b.dataset.tab === sel) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      }
    }
    // the pack: a tick when it is saved, a ring while it downloads
    const o = $('#offline-open');
    const st = o?.dataset.packState || 'idle';
    parts.offline.style.setProperty('--pct', o?.dataset.packPct || '0');
    if (st !== offlineState) {
      offlineState = st;
      parts.offline.dataset.state = st;
      parts.offlineIcon.innerHTML = st === 'saved' ? ICONS.saved : ICONS.offline;
      setText(parts.offlineLabel, st === 'saved' ? t('Сохранено') : t('Офлайн'));
    }
    // the temperature from the live badge; the same line goes into the time sheet
    const badge = $('#live-badge');
    let head = '';
    let text = '';
    if (badge && !badge.hidden) {
      const c = badge.cloneNode(true);
      c.querySelector('.badge-more')?.remove();
      const lines = [...c.querySelectorAll('.badge-line')].map((n) => n.textContent.trim());
      for (const n of c.querySelectorAll('.badge-line')) n.remove();
      head = c.textContent.replace(/\s+/g, ' ').trim();
      text = [head, ...lines].filter(Boolean).join('\n');
    }
    const m = head.match(/(-?\d+)\s*°/);
    setText(parts.temp, m ? `${m[1]}°` : '');
    const atmo = $('#atmo-btn');
    if (atmo && atmo.classList.contains('has-temp') !== !!m) atmo.classList.toggle('has-temp', !!m);
    setText(parts.atmoLive, text);
    if (parts.atmoLive.hidden !== !text) parts.atmoLive.hidden = !text;
  }

  // the daily card copies the Discover hero: the photo, the line, the name and the walking link
  function syncDaily() {
    if (!active) return;
    const hero = $('#view-discover .discover-hero');
    if (!hero) { if (!parts.daily.hidden) parts.daily.hidden = true; return; }
    const name = hero.querySelector('.discover-title')?.textContent || '';
    const eyebrow = hero.querySelector('.discover-eyebrow')?.textContent || '';
    const walk = hero.querySelector('.discover-link.is-walk');
    const img = hero.querySelector('.discover-photo');
    const src = img && !img.hidden ? img.currentSrc || img.getAttribute('src') || '' : '';
    setText(parts.dailyName, name);
    setText(parts.dailyEyebrow, eyebrow);
    if (src && parts.dailyImg.getAttribute('src') !== src) parts.dailyImg.src = src;
    parts.dailyImg.hidden = !src;
    if (walk) {
      setText(parts.dailyGo, walk.textContent.replace(/\s*[↗→]\s*$/, ''));
      if (parts.dailyGo.getAttribute('href') !== walk.href) parts.dailyGo.href = walk.href;
    }
    parts.dailyGo.hidden = !walk;
    parts.daily.setAttribute('aria-label', eyebrow);
    const show = !!name;
    if (parts.daily.hidden === show) parts.daily.hidden = !show;
  }

  // ------------------------------------------------------------ sheet detents
  const heights = () => {
    const { top, bottom } = insets();
    const vh = window.innerHeight;
    return { closed: DRAG_MIN, half: Math.max(Math.round(vh * 0.5), HALF_MIN + bottom), full: vh - top - 8 };
  };
  function setDetent(d) {
    if (!DETENTS.includes(d)) return;
    detent = d;
    side.dataset.detent = d;
    side.style.height = '';
    side.toggleAttribute('inert', d === 'closed');
    measure();
    panelsChanged();
  }
  function wireDrag() {
    const g = parts.grab;
    let start = null;
    g.addEventListener('pointerdown', (e) => {
      if (!active) return;
      e.preventDefault(); // no text selection, no focus change while dragging
      g.setPointerCapture?.(e.pointerId);
      start = { y: e.clientY, h: side.getBoundingClientRect().height, t: performance.now(), moved: false };
      side.classList.add('is-dragging');
    });
    g.addEventListener('pointermove', (e) => {
      if (!start) return;
      const dy = e.clientY - start.y;
      if (Math.abs(dy) > 4) start.moved = true;
      const hs = heights();
      side.style.height = `${Math.round(Math.max(hs.closed, Math.min(hs.full, start.h - dy)))}px`;
    });
    const end = () => {
      if (!start) return;
      const s = start;
      start = null;
      side.classList.remove('is-dragging');
      if (!s.moved) return setDetent(detent === 'half' ? 'full' : 'half');
      const hs = heights();
      const h = side.getBoundingClientRect().height;
      const fast = Math.abs(h - s.h) / Math.max(1, performance.now() - s.t) > 0.4; // px per ms
      let pick = DETENTS.reduce((a, d) => (Math.abs(hs[d] - h) < Math.abs(hs[a] - h) ? d : a), 'half');
      if (fast) {
        // a flick goes on to the next stop in its direction
        const up = h > s.h;
        const stops = up ? DETENTS.filter((d) => hs[d] >= h - 1) : [...DETENTS].reverse().filter((d) => hs[d] <= h + 1);
        pick = stops[0] ?? pick;
        if (pick === detent) pick = DETENTS[Math.max(0, Math.min(2, DETENTS.indexOf(detent) + (up ? 1 : -1)))];
      }
      setDetent(pick);
    };
    g.addEventListener('pointerup', end);
    g.addEventListener('pointercancel', end);
  }

  // the height of whatever sits on the bottom edge (the tab bar, with the daily card or the docked
  // place card above it): the credit button, the scale, the load line and the toast stack above it
  function measure() {
    if (!active) return;
    const callout = $('#callout');
    const tabsH = parts.tabs.offsetHeight;
    // offsetHeight: the card slides with a transform, which must not change the answer
    const card = body.classList.contains('is-callout') && callout && !callout.hidden ? callout : null;
    let h = tabsH;
    if (card && card.offsetHeight) h = card.offsetHeight + (parseFloat(getComputedStyle(card).bottom) || 0);
    else if (!parts.daily.hidden && getComputedStyle(parts.daily).display !== 'none') h = tabsH + parts.daily.offsetHeight + 10;
    const v = `${Math.round(h)}px`;
    if (body.style.getPropertyValue('--ph-sheet-h') !== v) body.style.setProperty('--ph-sheet-h', v);
    const tv = `${Math.round(tabsH)}px`;
    if (body.style.getPropertyValue('--ph-tabs-h') !== tv) body.style.setProperty('--ph-tabs-h', tv);
  }

  // ------------------------------------------------------------ one panel at a time
  const panels = {
    tools: { open: () => body.classList.contains('is-tools-open'), close: () => $('#tools-close')?.click() },
    atmo: { open: () => body.classList.contains('is-atmo-open'), close: () => $('#atmo-close')?.click() },
    layers: { open: () => body.classList.contains('is-layers-open'), close: () => $('#layers .atmo-close')?.click() },
    offline: { open: offlineOpen, close: () => $('#offline-panel .pk-x')?.click() },
    calendar: { open: calendarOpen, close: () => { if (hudSheet() === 'calendar') $('#hud-sheets .hud-sheet-close')?.click(); else $('#calendar .calendar-close')?.click(); } },
    search: { open: () => body.classList.contains('is-search-open'), close: () => $('#search-close')?.click() },
    sheet: { open: () => detent !== 'closed', close: () => { detent = 'closed'; side.dataset.detent = 'closed'; side.style.height = ''; side.setAttribute('inert', ''); } },
  };
  const cards = {
    callout: { open: () => body.classList.contains('is-callout'), close: () => $('#callout-close')?.click() },
    detail: { open: () => { const d = $('#detail'); return !!d && !d.hidden && d.classList.contains('is-open'); }, close: () => $('#detail-close')?.click() },
  };
  let seen = new Set();
  let busy = false;
  function panelsChanged() {
    if (!active || busy) return;
    busy = true;
    try {
      const now = new Set(Object.keys(panels).filter((k) => panels[k].open()));
      const fresh = [...now].filter((k) => !seen.has(k));
      if (fresh.length) {
        const keep = fresh[fresh.length - 1];
        for (const k of [...now]) {
          if (k === keep) continue;
          panels[k].close();
          now.delete(k);
        }
        for (const c of Object.values(cards)) if (c.open()) c.close();
      }
      // a place card takes the sheet down behind it
      if (body.classList.contains('is-callout') && now.has('sheet')) { panels.sheet.close(); now.delete('sheet'); }
      seen = now;
      const scrim = ['tools', 'atmo', 'layers', 'offline', 'calendar', 'sheet'].some((k) => seen.has(k));
      body.classList.toggle('ph2-scrim', scrim);
      // anything over the map: the daily card steps aside
      const covered = seen.size > 0 || Object.values(cards).some((c) => c.open()) || !!hudSheet();
      body.classList.toggle('ph2-covered', covered);
    } finally {
      busy = false;
    }
    syncTabs();
    measure();
  }
  const closeAll = () => { for (const p of Object.values(panels)) if (p.open()) p.close(); };

  // ------------------------------------------------------------ the credit popover
  const setInfo = (on) => {
    body.classList.toggle('ph2-info-open', on);
    parts.info.setAttribute('aria-expanded', String(on));
  };

  // ------------------------------------------------------------ enter and leave
  function watch(node, attrs, fn) {
    if (!node || node.dataset.phWatched) return;
    node.dataset.phWatched = '1';
    const o = new MutationObserver(fn);
    o.observe(node, { attributes: true, attributeFilter: attrs });
    observers.push(o);
  }
  const lateWatch = () => {
    watch($('#offline-open'), ['data-pack-state', 'data-pack-pct'], syncTabs);
    watch($('#offline-panel'), ['hidden'], panelsChanged);
    watch($('#calendar'), ['hidden'], panelsChanged);
    watch($('#hud'), ['data-sheet-id'], panelsChanged);
    const disc = $('#view-discover');
    if (disc && !disc.dataset.phWatched) {
      disc.dataset.phWatched = '1';
      const o = new MutationObserver(() => { syncDaily(); measure(); });
      o.observe(disc, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'hidden'] });
      observers.push(o);
    }
  };
  function enter() {
    if (active) return;
    active = true;
    body.classList.add('ph2');
    side.dataset.detent = detent;
    side.setAttribute('inert', '');
    side.prepend(parts.sheetX);
    side.prepend(parts.grab);
    topbar.append(parts.col);
    $('#app')?.append(parts.scrim, parts.daily, parts.tabs, parts.info);
    seen = new Set();
    tryMoves();
    // late controls (the pack, the live badge, the layers pill) arrive after the first frame
    const mo = new MutationObserver(() => { tryMoves(); panelsChanged(); });
    mo.observe(topbar, { childList: true, subtree: true, characterData: true });
    const bo = new MutationObserver(() => { panelsChanged(); tryMoves(); });
    bo.observe(body, { attributes: true, attributeFilter: ['class'], childList: true });
    observers = [mo, bo];
    lateWatch();
    panelsChanged();
    syncTabs();
    syncDaily();
    measure();
  }
  function leave() {
    if (!active) return;
    active = false;
    for (const o of observers) o.disconnect();
    observers = [];
    for (const n of document.querySelectorAll('[data-ph-watched]')) delete n.dataset.phWatched;
    body.classList.remove('ph2', 'ph2-scrim', 'ph2-covered', 'ph2-info-open');
    body.style.removeProperty('--ph-sheet-h');
    body.style.removeProperty('--ph-tabs-h');
    side.style.height = '';
    side.removeAttribute('inert');
    delete side.dataset.detent;
    detent = 'closed';
    undecorate();
    restore();
    for (const n of [parts.grab, parts.sheetX, parts.col, parts.scrim, parts.info, parts.tabs, parts.daily]) n.remove();
  }

  // the pack code and its panel load after the first frame: pick them up when they exist
  const late = setInterval(() => {
    if (!active) return;
    lateWatch();
    tryMoves();
  }, 1500);

  build();
  wireDrag();
  parts.scrim.addEventListener('click', closeAll);
  parts.info.addEventListener('click', () => setInfo(!body.classList.contains('ph2-info-open')));
  document.addEventListener('pointerdown', (e) => {
    if (active && body.classList.contains('ph2-info-open') && !e.target.closest('#attribution, #ph-info')) setInfo(false);
  });
  window.addEventListener('resize', measure);
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(measure);
    ro.observe(parts.tabs);
    ro.observe(parts.daily);
    const c = $('#callout');
    if (c) ro.observe(c);
  }
  const onChange = () => (mq.matches ? enter() : leave());
  mq.addEventListener?.('change', onChange);
  onChange();

  return {
    get active() { return active; },
    get detent() { return detent; },
    setDetent,
    destroy() { clearInterval(late); leave(); mq.removeEventListener?.('change', onChange); },
  };
}

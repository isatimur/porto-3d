// Azulejo game HUD (src/game.js). A DOM overlay in the blue-and-gold tile
// palette: score, level and combo, the mural panel filling up, the current
// clue with a compass arrow, the scan meter, the flight readout (speed,
// altitude, low-fly bonus) and the ability buttons. The scene keeps drawing
// underneath; this file only reads state and paints.
import './game.css';
import { t } from './i18n.js';

// round icons for the action buttons under the HUD shell (24 px viewBox)
const ICON = {
  orbit: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><ellipse cx="12" cy="12" rx="9" ry="4.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/><path d="M19 8.5l2-1.5M19 8.5l-.4 2.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  overview: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 4v14M15 6v14" stroke="currentColor" stroke-width="2"/></svg>',
  echo: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="2.5" fill="currentColor"/><path d="M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9M4.6 4.6a10.4 10.4 0 0 0 0 14.8M19.4 4.6a10.4 10.4 0 0 1 0 14.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  go: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2.5 19 20l-7-4.2L5 20z" fill="currentColor"/></svg>',
};

// shell (HUD v2, ?hud=2; play-mobile-v1 3.4, 4.3): the HUD shell from
// hud.js. With it every piece mounts into a slot (Exit tl, the score chip
// tr, the clue tc, the actions br, the stick bl, flight and scan in the bc
// status line), Mute and Help become menu items, and help, finale and clue
// open as sheets. The classes stay, so the game logic does not change.
export function createGameHud({ onExit, onGo, onAction, onFlight, shell = null }) {
  const root = document.createElement('div');
  root.className = 'game';
  root.id = 'game';
  root.hidden = true;
  root.innerHTML = `
    <div class="game-top">
      <div class="game-score" aria-live="polite">
        <span class="game-score-num">0</span>
        <span class="game-score-label">${t('очки')}</span>
      </div>
      <div class="game-level">
        <span class="game-level-num">${t('Ур.')} 1</span>
        <span class="game-level-track"><span class="game-level-fill"></span></span>
        <span class="game-discovery">0%</span>
        <span class="game-best"></span>
      </div>
      <div class="game-combo" data-empty="true">
        <span class="game-combo-x">x1</span>
        <span class="game-combo-word">${t('серия')}</span>
        <span class="game-combo-track"><span class="game-combo-fill"></span></span>
      </div>
      <div class="game-panel">
        <div class="game-tiles"></div>
        <span class="game-count">0 / 0</span>
      </div>
    </div>
    <div class="game-mission">
      <span class="game-arrow" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 2.5 19 20l-7-4.2L5 20z" /></svg></span>
      <div class="game-mission-text">
        <p class="game-clue-label">${t('Подсказка')}</p>
        <p class="game-clue"></p>
        <p class="game-distance"></p>
      </div>
      <button type="button" class="game-go">${t('К осколку')}</button>
    </div>
    <div class="game-scan" hidden>
      <span class="game-scan-track"><span class="game-scan-fill"></span></span>
      <span class="game-scan-text">${t('Сканируем осколок…')}</span>
    </div>
    <div class="game-touch-controls" aria-label="${t('Сенсорное управление')}">
      <div class="game-stick" role="group" aria-label="${t('Направление полёта')}">
        <span class="game-stick-knob"></span>
      </div>
      <div class="game-lift">
        <button type="button" data-lift="up" aria-label="${t('Лететь вверх')}">↑</button>
        <button type="button" data-lift="down" aria-label="${t('Лететь вниз')}">↓</button>
      </div>
    </div>
    <div class="game-flight">
      <span class="game-speed">0</span> <span class="game-unit">${t('км/ч')}</span>
      <span class="game-sep">·</span>
      <span class="game-alt">0</span> <span class="game-unit">${t('м')}</span>
      <span class="game-rasante" hidden>${t('РАСАНТЕ')}</span>
      <span class="game-rings" hidden></span>
      <span class="game-frags" hidden></span>
    </div>
    <div class="game-actions">
      <button type="button" class="game-act" data-act="orbit" title="${t('Облёт цели (C)')}">${t('Облёт')}<kbd>C</kbd></button>
      <button type="button" class="game-act" data-act="overview" title="${t('Весь город (V)')}">${t('Обзор')}<kbd>V</kbd></button>
      <button type="button" class="game-act" data-act="echo" title="${t('Эхо (X)')}">${t('Эхо')}<kbd>X</kbd><span class="game-act-cd"></span></button>
      <button type="button" class="game-act game-act-mute" data-act="mute" title="${t('Звук (M)')}">♪</button>
      <button type="button" class="game-act game-act-help" data-act="help" title="${t('Управление (H)')}">?</button>
    </div>
    <div class="game-help" hidden>
      <div class="game-help-card" role="dialog" aria-label="${t('Управление')}">
        <p class="game-help-title">${t('Как играть')}</p>
        <ul class="game-help-list">
          <li><b>W A S D</b> <span>${t('лететь')}</span></li>
          <li class="game-touch-help"><b>${t('Джойстик')}</b> <span>${t('направление и высота')}</span></li>
          <li><b>R / F</b> <span>${t('вверх / вниз')}</span></li>
          <li><b>Shift</b> <span>${t('ускорение')}</span></li>
          <li><b>${t('мышь')}</b> <span>${t('повернуть взглядом (тяни)')}</span></li>
          <li><b>C</b> <span>${t('облёт цели')}</span></li>
          <li><b>V</b> <span>${t('весь город')}</span></li>
          <li><b>X</b> <span>${t('эхо: открыть район')}</span></li>
        </ul>
        <p class="game-help-note">${t('Лети по подсказке к осколку, собирай искры по пути. Панно из шести плиток — цель.')}</p>
        <button type="button" class="game-help-close">${t('Понятно')}</button>
      </div>
    </div>
    <div class="game-bursts" aria-hidden="true"></div>
    <div class="game-banner" hidden aria-live="polite"></div>
    <div class="game-finale" hidden>
      <figure class="game-finale-frame">
        <img class="game-finale-img" alt="" />
        <figcaption class="game-finale-text">
          <p>${t('Панно собрано!')}</p>
          <span class="game-finale-score"></span>
        </figcaption>
      </figure>
    </div>
    <button type="button" class="game-exit" title="${t('Выйти (Esc)')}">${t('Выйти')}</button>
  `;
  document.body.append(root);

  const el = (sel) => root.querySelector(sel);
  const scoreNum = el('.game-score-num');
  const levelNum = el('.game-level-num');
  const levelFill = el('.game-level-fill');
  const discoveryEl = el('.game-discovery');
  const comboBox = el('.game-combo');
  const comboX = el('.game-combo-x');
  const comboFill = el('.game-combo-fill');
  const countEl = el('.game-count');
  const tilesBox = el('.game-tiles');
  const clueEl = el('.game-clue');
  const clueLabel = el('.game-clue-label');
  const distEl = el('.game-distance');
  const arrowEl = el('.game-arrow');
  const scanBox = el('.game-scan');
  const scanFill = el('.game-scan-fill');
  const speedEl = el('.game-speed');
  const altEl = el('.game-alt');
  const rasanteEl = el('.game-rasante');
  const ringsEl = el('.game-rings');
  const fragsEl = el('.game-frags');
  const bestEl = el('.game-best');
  const helpEl = el('.game-help');
  const bursts = el('.game-bursts');
  const banner = el('.game-banner');
  const finale = el('.game-finale');
  const finaleImg = el('.game-finale-img');
  const finaleScore = el('.game-finale-score');
  const echoBtn = el('.game-act[data-act="echo"]');
  const echoCd = el('.game-act[data-act="echo"] .game-act-cd');
  const missionEl = el('.game-mission');
  const flightEl = el('.game-flight');
  const goBtn = el('.game-go');
  const exitBtn = el('.game-exit');
  // cached before the shell moves them out of the root (no root lookup after)
  const stick = el('.game-stick');
  const knob = el('.game-stick-knob');
  const liftBtns = [...root.querySelectorAll('[data-lift]')];
  const actBtns = [...root.querySelectorAll('.game-act')];
  const actBtn = (act) => actBtns.find((b) => b.dataset.act === act);

  // ---- the HUD shell (3.4): mount every piece into a slot
  const phones = () => shell && (shell.layout === 'phone-p' || shell.layout === 'phone-l');
  let muted = false;
  let clueSheet = null;
  let chipCount = null;
  if (shell) {
    const game = (n) => {
      n.dataset.hudMode = 'game';
      return n;
    };
    el('.game-top').hidden = true; // its children mount into slots
    el('.game-actions').hidden = true; // Mute and Help are menu items
    el('.game-banner').hidden = true; // the HUD banner instead
    // the action buttons: round icons, the name in aria-label, the letter
    // in a kbd that shows only on a fine pointer (hud.css)
    const names = { orbit: t('Облёт цели'), overview: t('Весь город'), echo: t('Эхо') };
    for (const [act, name] of Object.entries(names)) {
      const b = el(`.game-act[data-act="${act}"]`);
      for (const n of [...b.childNodes]) if (n.nodeType === 3) n.remove();
      b.insertAdjacentHTML('afterbegin', ICON[act]);
      b.setAttribute('aria-label', name);
      b.removeAttribute('title');
      b.classList.add('game-round');
    }
    // Go: an icon in the phones' br grid, the label in tc elsewhere (hud.css)
    const goText = goBtn.textContent.trim();
    goBtn.setAttribute('aria-label', goText);
    goBtn.innerHTML = `${ICON.go}<span class="game-go-label"></span>`;
    goBtn.querySelector('.game-go-label').textContent = goText;
    exitBtn.removeAttribute('title');
    // the score chip in tr, left of the menu button
    const chipCol = game(document.createElement('div'));
    chipCol.className = 'game-chipcol';
    const chip = document.createElement('div');
    chip.className = 'game-chip';
    chipCount = document.createElement('span');
    chipCount.className = 'game-chip-count';
    chip.append(el('.game-score'), el('.game-level'), chipCount);
    chipCol.append(chip);
    const tr = shell.slot('tr');
    tr.insertBefore(chipCol, tr.firstChild);
    // tl: Exit, and on tablet and desktop the tiles under it
    shell.slot('tl').append(game(exitBtn), game(el('.game-panel')));
    // br: the action grid (phones: Go, Echo / Overview, Orbit beside the lift column)
    const brBox = game(document.createElement('div'));
    brBox.className = 'game-br';
    const grid = document.createElement('div');
    grid.className = 'game-grid';
    const lift = el('.game-lift');
    brBox.append(lift, grid);
    shell.slot('br').appendChild(brBox);
    // bl: the stick (and the lift column on tablet and desktop)
    const blBox = game(document.createElement('div'));
    blBox.className = 'game-bl';
    blBox.append(el('.game-stick'));
    shell.slot('bl').appendChild(blBox);
    // the clue sheet: the label and a copy of the clue (phones tap tc)
    clueSheet = document.createElement('div');
    clueSheet.className = 'game-clue-sheet';
    clueSheet.hidden = true;
    clueSheet.innerHTML = '<p class="game-clue-sheet-label"></p><p class="game-clue-sheet-text"></p><p class="game-clue-sheet-dist"></p>';
    root.append(clueSheet);
    // the help card: touch rows on a coarse pointer, key rows on a fine one
    const list = el('.game-help-list');
    for (const li of list.children) if (!li.classList.contains('game-touch-help')) li.classList.add('game-key-help');
    const liftRow = document.createElement('li');
    liftRow.className = 'game-touch-help';
    liftRow.innerHTML = '<b>↑ ↓</b> <span></span>';
    liftRow.querySelector('span').textContent = t('вверх / вниз');
    list.children[1].after(liftRow);
    // place by layout class: phones and the rest differ (3.4)
    const place = () => {
      const ph = phones();
      if (ph) chip.append(comboBox);
      else chipCol.append(comboBox);
      if (ph) grid.append(goBtn, actBtn('echo'), actBtn('overview'), actBtn('orbit'));
      else {
        missionEl.append(goBtn);
        grid.append(actBtn('orbit'), actBtn('overview'), actBtn('echo'));
      }
      if (ph) brBox.insertBefore(lift, grid);
      else blBox.append(lift);
      root.dataset.phones = String(!!ph);
    };
    place();
    shell.onLayout(() => {
      place();
      if (!root.hidden) setObjective();
    });
    shell.menu.add({ id: 'game-sound', label: t('Звук'), group: 'settings', order: 20, modes: ['game'], checked: () => !muted, onPress: () => onAction?.('mute') });
    shell.menu.add({ id: 'game-help', label: t('Управление'), group: 'settings', order: 30, modes: ['game'], onPress: () => onAction?.('help') });
  }
  function openClue() {
    clueSheet.hidden = false;
    shell.open('game-clue', clueSheet, { title: t('Подсказка'), onClose: () => { clueSheet.hidden = true; } });
  }
  function setObjective() {
    shell.objective.set({ id: 'game', kind: 'game', el: missionEl, onTap: phones() ? openClue : null });
  }

  let tiles = [];

  function setShards(shards) {
    tilesBox.textContent = '';
    tiles = shards.map((s) => {
      const slot = document.createElement('span');
      slot.className = 'game-tile';
      // a shard with no tile art (Porto has none) shows the initial of its place
      if (s.tile) slot.style.backgroundImage = `url('${s.tile}')`;
      else {
        slot.classList.add('is-letter');
        slot.textContent = s.letter || '';
      }
      slot.dataset.id = s.id;
      tilesBox.append(slot);
      return slot;
    });
    countEl.textContent = `0 / ${tiles.length}`;
    if (chipCount) chipCount.textContent = countEl.textContent;
  }

  exitBtn.addEventListener('click', () => onExit?.());
  goBtn.addEventListener('click', () => onGo?.());

  const stickInput = { x: 0, z: 0 };
  const liftHeld = new Set();
  let stickPointer = null;
  const emitFlight = () => onFlight?.({
    x: stickInput.x,
    z: stickInput.z,
    y: Number(liftHeld.has('up')) - Number(liftHeld.has('down')),
  });
  const setStick = (event) => {
    const rect = stick.getBoundingClientRect();
    const radius = Math.max(1, Math.min(rect.width, rect.height) * 0.34);
    let dx = (event.clientX - (rect.left + rect.width / 2)) / radius;
    let dy = (event.clientY - (rect.top + rect.height / 2)) / radius;
    const length = Math.hypot(dx, dy);
    if (length > 1) { dx /= length; dy /= length; }
    if (Math.hypot(dx, dy) < 0.12) dx = dy = 0;
    stickInput.x = dx;
    stickInput.z = -dy;
    knob.style.transform = `translate(calc(-50% + ${dx * radius}px), calc(-50% + ${dy * radius}px))`;
    emitFlight();
  };
  const releaseStick = (event) => {
    if (event.pointerId !== stickPointer) return;
    stickPointer = null;
    stickInput.x = stickInput.z = 0;
    knob.style.transform = '';
    emitFlight();
  };
  stick.addEventListener('pointerdown', (event) => {
    if (stickPointer != null) return;
    event.preventDefault();
    stickPointer = event.pointerId;
    stick.setPointerCapture(event.pointerId);
    setStick(event);
  });
  stick.addEventListener('pointermove', (event) => {
    if (event.pointerId === stickPointer) setStick(event);
  });
  stick.addEventListener('pointerup', releaseStick);
  stick.addEventListener('pointercancel', releaseStick);
  stick.addEventListener('lostpointercapture', releaseStick);
  for (const button of liftBtns) {
    const direction = button.dataset.lift;
    const release = (event) => {
      if (!liftHeld.delete(direction)) return;
      event.preventDefault();
      emitFlight();
    };
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      liftHeld.add(direction);
      emitFlight();
    });
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
  }
  // Blur and game exit drop every touch; a finger still down does nothing
  // until it presses again.
  const resetTouch = () => {
    stickPointer = null;
    stickInput.x = stickInput.z = 0;
    liftHeld.clear();
    knob.style.transform = '';
    emitFlight();
  };
  window.addEventListener('blur', resetTouch);
  document.addEventListener('visibilitychange', () => document.hidden && resetTouch());
  for (const b of actBtns) {
    b.addEventListener('click', () => onAction?.(b.dataset.act));
  }
  const helpClose = root.querySelector('.game-help-close');
  const hideHelp = () => {
    helpEl.hidden = true;
    helpEl.classList.remove('is-on');
    shell?.close('game-help');
  };
  helpClose.addEventListener('click', hideHelp);
  helpEl.addEventListener('click', (e) => {
    if (e.target === helpEl) hideHelp();
  });

  let score = 0;
  let shownScore = 0;
  let bannerTimer = 0;
  let lastMult = 1;
  let bumpTimer = 0;

  const api = {
    root,
    setShards,
    show() {
      root.hidden = false;
      if (shell) {
        // the game has no tick: objective and flight status are set here (3.3)
        setObjective();
        shell.status('game-flight', flightEl);
      }
    },
    hide() {
      resetTouch();
      root.hidden = true;
      finale.hidden = true;
      finale.classList.remove('is-on');
      helpEl.hidden = true;
      helpEl.classList.remove('is-on');
      if (shell) {
        for (const id of ['game-help', 'game-finale', 'game-clue']) shell.close(id);
        shell.objective.clear('game');
        shell.status('game-scan', null);
        shell.status('game-flight', null);
      }
    },
    get visible() {
      return !root.hidden;
    },
    setScore(v, delta = 0, label = '') {
      score = v;
      if (delta) {
        const pop = document.createElement('span');
        pop.className = 'game-points';
        pop.innerHTML = `+${delta}${label ? `<em>${label}</em>` : ''}`;
        bursts.append(pop);
        setTimeout(() => pop.remove(), 1200);
      }
    },
    tickScore() {
      if (shownScore === score) return;
      shownScore += Math.sign(score - shownScore) * Math.max(1, Math.ceil(Math.abs(score - shownScore) * 0.18));
      if (Math.abs(score - shownScore) < 2) shownScore = score;
      scoreNum.textContent = shownScore;
    },
    setLevel(level, ratio) {
      levelNum.textContent = `${t('Ур.')} ${level}`;
      levelFill.style.transform = `scaleX(${Math.max(0, Math.min(1, ratio))})`;
    },
    setDiscovery(pct) {
      discoveryEl.textContent = `${Math.round(pct)}%`;
    },
    setCombo(mult, ratio) {
      comboBox.dataset.empty = String(mult <= 1);
      comboX.textContent = `x${mult}`;
      comboFill.style.transform = `scaleX(${Math.max(0, Math.min(1, ratio))})`;
      if (mult > lastMult) {
        comboBox.classList.remove('is-bump');
        void comboBox.offsetWidth; // restart the animation
        comboBox.classList.add('is-bump');
        clearTimeout(bumpTimer);
        bumpTimer = setTimeout(() => comboBox.classList.remove('is-bump'), 420);
      }
      lastMult = mult;
    },
    setFlight(kmh, altm, rasante) {
      speedEl.textContent = Math.round(kmh);
      altEl.textContent = Math.round(altm);
      rasanteEl.hidden = !rasante;
    },
    setRings(done, total) {
      ringsEl.hidden = !total;
      if (total) ringsEl.textContent = `${t('Кольца')} ${done}/${total}`;
    },
    setFragments(n) {
      fragsEl.hidden = !n;
      if (n) fragsEl.textContent = `${t('Искры')} ${n}`;
    },
    setBest(best) {
      bestEl.textContent = best ? `${t('Лучший')} ${best}` : '';
    },
    showHelp() {
      helpEl.hidden = false;
      if (shell) {
        helpEl.classList.add('is-on');
        shell.open('game-help', helpEl, { title: t('Как играть'), onClose: () => api.hideHelp() });
        return;
      }
      requestAnimationFrame(() => helpEl.classList.add('is-on'));
    },
    hideHelp() {
      helpEl.hidden = true;
      helpEl.classList.remove('is-on');
      shell?.close('game-help'); // its onClose runs this again: a no-op by then
    },
    get helpOpen() {
      return !helpEl.hidden;
    },
    setEcho(ratio) {
      echoBtn.dataset.ready = String(ratio == null);
      echoCd.style.transform = ratio == null ? 'scaleX(0)' : `scaleX(${Math.max(0, Math.min(1, ratio))})`;
    },
    setAbility(act, on) {
      actBtn(act)?.classList.toggle('is-on', !!on);
    },
    setMuted(on) {
      muted = !!on;
      actBtn('mute')?.classList.toggle('is-on', !!on);
    },
    found(index) {
      tiles[index]?.classList.add('is-found');
      const n = tiles.filter((s) => s.classList.contains('is-found')).length;
      countEl.textContent = `${n} / ${tiles.length}`;
      if (chipCount) chipCount.textContent = countEl.textContent;
    },
    // `done` is the finale objective: it fills the line the distance uses
    setClue({ clue, name, distanceM, bearing, step, done }) {
      if (clueEl.textContent !== clue) clueEl.textContent = clue;
      if (step) clueLabel.textContent = `${t('Подсказка')} · ${step}`;
      const dist = done || (name ? `${name} · ${Math.round(distanceM)} ${t('м')}` : '');
      if (distEl.textContent !== dist) distEl.textContent = dist;
      if (bearing != null) arrowEl.style.transform = `rotate(${(bearing * 180) / Math.PI}deg)`;
      if (clueSheet) {
        // the clue sheet holds a copy (4.3)
        const [l, c, d] = clueSheet.children;
        if (l.textContent !== clueLabel.textContent) l.textContent = clueLabel.textContent;
        if (c.textContent !== clue) c.textContent = clue;
        if (d.textContent !== dist) d.textContent = dist;
      }
    },
    setScan(ratio) {
      if (ratio == null) {
        if (!scanBox.hidden) shell?.status('game-scan', null);
        scanBox.hidden = true;
        return;
      }
      if (scanBox.hidden) {
        scanBox.hidden = false;
        shell?.status('game-scan', scanBox); // the scan wins the status line while it runs
      }
      scanFill.style.transform = `scaleX(${Math.max(0, Math.min(1, ratio))})`;
    },
    banner(text) {
      if (shell) {
        shell.banner(text, '', { s: 2.6 });
        return;
      }
      banner.textContent = text;
      banner.hidden = false;
      banner.classList.add('is-on');
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(() => {
        banner.classList.remove('is-on');
        setTimeout(() => (banner.hidden = true), 400);
      }, 2600);
    },
    // the restored azulejo panel, shown when every shard is found
    finale(src, score) {
      // no mural image (Porto has none): the score and the six tiles stand alone
      if (src) finaleImg.src = src;
      finaleImg.hidden = !src;
      finaleScore.textContent = `${score} ${t('очки')}`;
      finale.hidden = false;
      if (shell) shell.open('game-finale', finale, { height: src ? 'full' : 'peek', title: t('Панно собрано!'), onClose: () => api.hideFinale() });
      requestAnimationFrame(() => finale.classList.add('is-on'));
      const hide = () => {
        finale.classList.remove('is-on');
        setTimeout(() => {
          finale.hidden = true;
          shell?.close('game-finale');
        }, 500);
      };
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(hide, 7000);
      finale.addEventListener('click', hide, { once: true });
    },
    hideFinale() {
      finale.hidden = true;
      finale.classList.remove('is-on');
      shell?.close('game-finale');
    },
  };
  return api;
}

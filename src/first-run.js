// First-run guide: three short steps on a first visit. A native modal
// <dialog> (role=dialog, Esc closes, the page behind is inert), plus an
// explicit Tab trap. It opens only once the scene is interactive and no intro
// flight runs, so it never delays loading. Dismissal is saved at once.
import { t, language } from './i18n.js';
import { CITY } from './city.js';
import { shouldShowGuide, markGuideSeen, STEPS, moveStep } from './first-run-core.js';
import './first-run.css';

const el = (tag, className, text) => {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text != null) n.textContent = text;
  return n;
};

// opts: { kiosk, play, isReady: () => boolean }. Returns { open, active } for tests.
export function initFirstRun({ kiosk = false, play = false, isReady = () => true } = {}) {
  let storage = null;
  try { storage = localStorage; } catch { /* blocked */ }
  const api = { active: false, open: () => {} };
  const automated = !!navigator.webdriver && new URLSearchParams(location.search).get('guide') !== '1';
  if (!shouldShowGuide({ storage, cityId: CITY.id, hash: location.hash, kiosk, play, automated })) return api;

  const phone = window.matchMedia('(max-width: 900px), (pointer: coarse)').matches;
  let index = 0;
  let dialog = null;
  let opener = null;

  function close() {
    if (!dialog) return;
    markGuideSeen(storage, CITY.id);
    const d = dialog;
    dialog = null;
    api.active = false;
    if (d.open) d.close();
    d.remove();
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  }

  function render() {
    const step = STEPS[index];
    dialog.querySelector('.fr-title').textContent = t(step.title);
    dialog.querySelector('.fr-body').textContent = t(step.body[phone ? 'phone' : 'desktop']);
    dialog.dataset.step = step.id;
    const count = t('Шаг {n} из {total}').replace('{n}', index + 1).replace('{total}', STEPS.length);
    const progress = dialog.querySelector('.fr-progress');
    progress.textContent = count;
    dialog.querySelectorAll('.fr-dot').forEach((d, i) => d.classList.toggle('is-on', i === index));
    const last = index === STEPS.length - 1;
    dialog.querySelector('.fr-back').hidden = index === 0;
    dialog.querySelector('.fr-next').textContent = last ? t('Начать') : t('Дальше');
    dialog.querySelector('.fr-skip').hidden = last;
  }

  function open() {
    if (dialog || api.active) return;
    opener = document.activeElement;
    dialog = el('dialog', `fr-dialog ${phone ? 'is-phone' : 'is-desktop'}`);
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'fr-title');
    dialog.setAttribute('aria-describedby', 'fr-body');
    dialog.lang = language === 'pt' ? 'pt-PT' : language;
    const eyebrow = el('p', 'fr-eyebrow', t('Добро пожаловать в Порту'));
    const title = el('h2', 'fr-title'); title.id = 'fr-title';
    const body = el('p', 'fr-body'); body.id = 'fr-body';
    const progress = el('p', 'fr-progress'); progress.setAttribute('role', 'status');
    const dots = el('div', 'fr-dots'); dots.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < STEPS.length; i++) dots.append(el('span', 'fr-dot'));
    const actions = el('div', 'fr-actions');
    const skip = el('button', 'fr-skip', t('Пропустить')); skip.type = 'button';
    const back = el('button', 'fr-back', t('Назад')); back.type = 'button';
    const next = el('button', 'fr-next'); next.type = 'button';
    actions.append(skip, back, next);
    dialog.append(eyebrow, title, body, el('div', 'fr-foot'), actions);
    dialog.querySelector('.fr-foot').append(dots, progress);
    skip.addEventListener('click', close);
    back.addEventListener('click', () => { index = moveStep(index, -1); render(); });
    next.addEventListener('click', () => {
      if (index === STEPS.length - 1) close();
      else { index = moveStep(index, 1); render(); next.focus({ preventScroll: true }); }
    });
    // Esc: the browser fires cancel on a modal dialog; save the dismissal
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    dialog.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      const items = [...dialog.querySelectorAll('button:not([hidden])')];
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    document.body.append(dialog);
    render();
    api.active = true;
    dialog.showModal();
    next.focus({ preventScroll: true });
  }
  api.open = open;

  // wait for an interactive scene (15 s at most), then a quiet moment
  const t0 = performance.now();
  const poll = setInterval(() => {
    if (!isReady() && performance.now() - t0 < 15000) return;
    clearInterval(poll);
    if (location.hash) return; // the visitor already went somewhere
    (window.requestIdleCallback || ((f) => setTimeout(f, 200)))(open);
  }, 400);
  return api;
}

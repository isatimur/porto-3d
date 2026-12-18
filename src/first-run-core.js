// DOM-free state for the first-run guide (src/first-run.js).
// One localStorage flag per city. The guide shows only when the flag is
// absent, storage works, and the visit is a plain one: no deep link (hash),
// no kiosk, no share page.

export const flagKey = (cityId) => `${cityId}-3d-first-run-v1`;

// storage: a Storage-like object or null. Returns true when the guide may show.
// automated: a browser driven by a script (navigator.webdriver) never sees the
// guide unless the URL asks (?guide=1), so existing e2e checks keep their clicks.
export function shouldShowGuide({ storage, cityId, hash = '', kiosk = false, play = false, automated = false }) {
  if (kiosk || play || hash || automated) return false;
  if (!storage) return false; // cannot remember a dismissal, so never nag
  try {
    return storage.getItem(flagKey(cityId)) == null;
  } catch {
    return false;
  }
}

// Remember the dismissal. Returns false when storage refused.
export function markGuideSeen(storage, cityId, now = Date.now()) {
  try {
    storage.setItem(flagKey(cityId), String(now));
    return true;
  } catch {
    return false;
  }
}

// The three steps. `phone` picks the touch wording. Strings are Russian
// source keys: pass each through t().
export const STEPS = [
  { id: 'map', title: 'Двигайте карту', body: { desktop: 'Тяните мышью, чтобы повернуть карту. Колесо меняет масштаб.', phone: 'Ведите одним пальцем, чтобы повернуть карту. Двумя пальцами меняйте масштаб.' } },
  { id: 'walk', title: 'Выйдите на улицу', body: { desktop: 'Нажмите «Пешком» и идите по улицам клавишами WASD.', phone: 'Нажмите «Пешком» и ведите большим пальцем по экрану.' } },
  { id: 'play', title: 'Играйте и узнавайте', body: { desktop: 'Попробуйте игру и маршруты с заданиями: так город запоминается.', phone: 'Попробуйте игру и маршруты с заданиями: так город запоминается.' } },
];

// next index after a move, clamped to the steps
export function moveStep(index, delta, count = STEPS.length) {
  return Math.min(count - 1, Math.max(0, index + delta));
}

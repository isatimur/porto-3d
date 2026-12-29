const KEYS = { KeyW: 'go', ArrowUp: 'go', KeyS: 'slow', ArrowDown: 'slow', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'sprint', ShiftRight: 'sprint', Space: 'brake' };

export function createControls(surface, { onBell, onPlaces }) {
  const held = new Set();
  const look = { yaw: 0, pitch: 0, idle: 9 };
  let steer = 0;
  let drag = null;

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'KeyF' && !e.repeat) onBell();
    if (e.code === 'KeyM' && !e.repeat) onPlaces();
    if (!KEYS[e.code]) return;
    held.add(KEYS[e.code]);
    if (e.target === document.body || e.target === surface) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => held.delete(KEYS[e.code]));
  window.addEventListener('blur', () => held.clear());

  surface.addEventListener('pointerdown', (e) => {
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    surface.setPointerCapture(e.pointerId);
  });
  surface.addEventListener('pointermove', (e) => {
    if (drag?.id !== e.pointerId) return;
    look.yaw = Math.max(-2.4, Math.min(2.4, look.yaw + (e.clientX - drag.x) * 0.004));
    look.pitch = Math.max(-0.7, Math.min(0.9, look.pitch + (e.clientY - drag.y) * 0.003));
    look.idle = 0;
    Object.assign(drag, { x: e.clientX, y: e.clientY });
  });
  const drop = (e) => {
    if (drag?.id === e.pointerId) drag = null;
  };
  surface.addEventListener('pointerup', drop);
  surface.addEventListener('pointercancel', drop);

  for (const button of document.querySelectorAll('[data-hold]')) {
    const name = button.dataset.hold;
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      held.add(name);
    });
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(end, () => held.delete(name));
  }

  return {
    look,
    read(dt, moving) {
      const wanted = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
      steer += (wanted - steer) * Math.min(1, dt * 7);
      if (!drag) look.idle += dt;
      if (!drag && moving && look.idle > 0.9) {
        look.yaw *= Math.exp(-dt * 2.4);
        look.pitch *= Math.exp(-dt * 2.4);
      }
      return { throttle: held.has('go') ? 1 : held.has('slow') ? -1 : 0, turn: steer, sprint: held.has('sprint'), brake: held.has('brake') };
    },
  };
}

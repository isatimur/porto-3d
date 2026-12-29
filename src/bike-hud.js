import { language, t } from './i18n.js';
import { METRES_PER_UNIT } from './geo.js';
import './bike.css';

const DIAL_PX = 96;
const DIAL_RADIUS_M = 130;
const DRAW_EVERY = 0.1;
const NAME_EVERY = 0.4;
const DIAL_WIDTH = { primary: 4.5, secondary: 3.6, tertiary: 3, pedestrian: 1.6, footway: 1, steps: 1 };

export function createBikeHud({ streets, starts, hud, onStart, onBell }) {
  const root = document.createElement('div');
  root.className = 'bike-hud';
  root.hidden = true;
  root.innerHTML = `
    <div class="bike-where">
      <canvas class="bike-dial" width="${DIAL_PX * 2}" height="${DIAL_PX * 2}" aria-hidden="true"></canvas>
      <p class="bike-street"><strong></strong><span></span></p>
    </div>
    <p class="bike-speed"><strong>0</strong> km/h<span class="bike-grade"></span></p>`;
  document.body.appendChild(root);
  const ctx = root.querySelector('.bike-dial').getContext('2d');
  const nameEl = root.querySelector('.bike-street strong');
  const crossEl = root.querySelector('.bike-street span');
  const speedEl = root.querySelector('.bike-speed strong');
  const gradeEl = root.querySelector('.bike-grade');

  const bell = document.createElement('button');
  bell.type = 'button';
  bell.className = 'bike-bell';
  bell.setAttribute('aria-label', t('Звонок'));
  bell.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 17h14l-2-3v-4a5 5 0 0 0-10 0v4zM10 20h4M12 5V3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  bell.addEventListener('click', onBell);
  bell.hidden = true;
  if (hud) hud.slot('br').prepend(bell);
  else root.appendChild(bell);

  const list = document.createElement('div');
  list.className = 'bike-starts';
  list.hidden = true;
  for (const s of starts) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.start = s.id;
    const name = document.createElement('strong');
    name.textContent = s.name;
    const note = document.createElement('span');
    note.textContent = s.note?.[language] || '';
    b.append(name, note);
    b.addEventListener('click', () => onStart(s));
    list.appendChild(b);
  }
  root.appendChild(list);

  let drawClock = 0;
  let nameClock = 0;

  function drawDial({ x, z, heading }) {
    const size = DIAL_PX * 2;
    const scale = (size / 2 / DIAL_RADIUS_M) * METRES_PER_UNIT;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(16, 27, 38, 0.82)';
    ctx.fillRect(0, 0, size, size);
    ctx.translate(size / 2, size / 2);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(214, 226, 234, 0.72)';
    for (const s of streets.around(x, z, DIAL_RADIUS_M)) {
      ctx.lineWidth = (DIAL_WIDTH[s.hw] || 2.2) * 1.6;
      ctx.beginPath();
      ctx.moveTo((s.ax - x) * scale, (s.az - z) * scale);
      ctx.lineTo((s.bx - x) * scale, (s.bz - z) * scale);
      ctx.stroke();
    }
    ctx.rotate(heading);
    ctx.fillStyle = '#ffc857';
    ctx.strokeStyle = '#101b26';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -17);
    ctx.lineTo(12, 13);
    ctx.lineTo(0, 7);
    ctx.lineTo(-12, 13);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', size / 2, 24);
  }

  function nameStreet({ x, y, z }) {
    const at = streets.streetAt(x, y, z);
    nameEl.textContent = at?.name || '';
    crossEl.textContent = at?.cross ? `${t('рядом:')} ${at.cross}` : '';
  }

  return {
    setVisible(on) {
      root.hidden = !on;
      bell.hidden = !on;
      drawClock = nameClock = 0;
      if (!on) hud?.close('bike-starts');
    },
    openStarts() {
      if (!hud || !starts.length) return;
      list.hidden = false;
      hud.open('bike-starts', list, { title: t('Откуда поедем?'), onClose: () => { list.hidden = true; } });
    },
    closeStarts: () => hud?.close('bike-starts'),
    update(dt, where, kmh, gradePct) {
      speedEl.textContent = String(kmh);
      gradeEl.textContent = gradePct ? `${gradePct > 0 ? '▲' : '▼'} ${Math.abs(gradePct)}%` : '';
      gradeEl.classList.toggle('is-up', gradePct > 0);
      drawClock -= dt;
      nameClock -= dt;
      if (drawClock <= 0) {
        drawClock = DRAW_EVERY;
        drawDial(where);
      }
      if (nameClock <= 0) {
        nameClock = NAME_EVERY;
        nameStreet(where);
      }
    },
  };
}

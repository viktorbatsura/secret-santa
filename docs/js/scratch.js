// Frosted card: wipe the frost off with a finger to see who you gift.
import { applyAvatar } from './api.js';
import { haptic, confetti, sleep } from './effects.js';

const GRID_X = 18;
const GRID_Y = 22;
const DONE_AT = 0.58; // share of the card that must be wiped

export function mountScratch(container, { recipient, telegram }) {
  return new Promise((resolve) => {
    const root = document.createElement('div');
    root.className = 'scratch-wrap';
    root.innerHTML = `
      <p class="scratch-title">❄️ Секретний слот замерз! Зітри іній пальцем</p>
      <div class="scratch-card">
        <div class="scratch-under">
          <div class="avatar huge"></div>
          <div class="scratch-name"></div>
          <p class="scratch-caption">Ти даруєш подарунок 🎁</p>
        </div>
        <canvas class="frost"></canvas>
        <div class="scratch-hint" aria-hidden="true">👆</div>
      </div>
      <div class="scratch-progress"><span></span></div>`;
    container.append(root);

    applyAvatar(root.querySelector('.avatar'), recipient);
    root.querySelector('.scratch-name').textContent = recipient.name;

    const card = root.querySelector('.scratch-card');
    const canvas = root.querySelector('.frost');
    const hint = root.querySelector('.scratch-hint');
    const bar = root.querySelector('.scratch-progress span');
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const rect = card.getBoundingClientRect();
    const W = rect.width;
    const H = rect.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawFrost(ctx, W, H);

    const wiped = new Uint8Array(GRID_X * GRID_Y);
    let wipedCount = 0;
    let last = null;
    let finished = false;
    let lastBuzz = 0;
    const brush = Math.max(26, W * 0.11);

    if (telegram?.isVersionAtLeast?.('7.7')) telegram.disableVerticalSwipes();

    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId);
      hint.classList.add('hidden');
      last = point(event);
      wipe(last, last);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!last) return;
      const p = point(event);
      wipe(last, p);
      last = p;
    });
    const stop = () => (last = null);
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);

    function point(event) {
      const r = canvas.getBoundingClientRect();
      return { x: event.clientX - r.left, y: event.clientY - r.top };
    }

    function wipe(a, b) {
      if (finished) return;
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = brush;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x + 0.01, b.y);
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';

      // Mark grid cells under the brush along the stroke
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 6));
      for (let s = 0; s <= steps; s++) {
        const x = a.x + ((b.x - a.x) * s) / steps;
        const y = a.y + ((b.y - a.y) * s) / steps;
        markCells(x, y);
      }

      const now = performance.now();
      if (now - lastBuzz > 120) {
        haptic('soft');
        lastBuzz = now;
      }
      const progress = wipedCount / wiped.length;
      bar.style.width = Math.min(100, Math.round((progress / DONE_AT) * 100)) + '%';
      if (progress >= DONE_AT) finish();
    }

    function markCells(x, y) {
      const r = brush / 2;
      const cw = W / GRID_X;
      const ch = H / GRID_Y;
      for (let gx = Math.floor((x - r) / cw); gx <= Math.floor((x + r) / cw); gx++) {
        for (let gy = Math.floor((y - r) / ch); gy <= Math.floor((y + r) / ch); gy++) {
          if (gx < 0 || gy < 0 || gx >= GRID_X || gy >= GRID_Y) continue;
          const cx = (gx + 0.5) * cw;
          const cy = (gy + 0.5) * ch;
          if (Math.hypot(cx - x, cy - y) > r) continue;
          const i = gy * GRID_X + gx;
          if (!wiped[i]) {
            wiped[i] = 1;
            wipedCount++;
          }
        }
      }
    }

    async function finish() {
      finished = true;
      bar.style.width = '100%';
      canvas.classList.add('melted');
      card.classList.add('revealed');
      haptic('success');
      const r = card.getBoundingClientRect();
      confetti({ x: r.left + r.width / 2, y: r.top + r.height / 3, count: 180, spread: 2 });
      if (telegram?.isVersionAtLeast?.('7.7')) telegram.enableVerticalSwipes();
      await sleep(2600);
      root.classList.add('leaving');
      await sleep(400);
      root.remove();
      resolve();
    }
  });
}

function drawFrost(ctx, W, H) {
  const gradient = ctx.createLinearGradient(0, 0, W, H);
  gradient.addColorStop(0, '#eaf6ff');
  gradient.addColorStop(0.5, '#b9d7f4');
  gradient.addColorStop(1, '#dcefff');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);

  // Grain
  for (let i = 0; i < (W * H) / 60; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.55)' : 'rgba(120,160,210,0.25)';
    ctx.fillRect(Math.random() * W, Math.random() * H, 1.5, 1.5);
  }

  // Frost ferns
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 26; i++) fern(ctx, Math.random() * W, Math.random() * H, 18 + Math.random() * 40, Math.random() * Math.PI * 2, 3);

  // Snowflakes
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.5 + Math.random() * 0.4})`;
    ctx.font = `${18 + Math.random() * 26}px sans-serif`;
    ctx.fillText('❄', Math.random() * W, Math.random() * H);
  }

  ctx.fillStyle = '#5f86b8';
  ctx.font = `800 ${Math.round(W * 0.075)}px Rubik, system-ui, sans-serif`;
  ctx.fillText('❄ ЗІТРИ МЕНЕ ❄', W / 2, H / 2);
}

function fern(ctx, x, y, length, angle, depth) {
  if (depth === 0 || length < 4) return;
  const x2 = x + Math.cos(angle) * length;
  const y2 = y + Math.sin(angle) * length;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  for (let i = 1; i <= 3; i++) {
    const bx = x + ((x2 - x) * i) / 4;
    const by = y + ((y2 - y) * i) / 4;
    fern(ctx, bx, by, length * 0.4, angle - 0.7, depth - 1);
    fern(ctx, bx, by, length * 0.4, angle + 0.7, depth - 1);
  }
}

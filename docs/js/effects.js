// Visual effects: snow, confetti, coins, toasts, garland, flying sleigh, countdown, haptics.

let tg = null;
export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function setTelegram(webApp) {
  tg = webApp;
}

export function haptic(kind) {
  const h = tg?.HapticFeedback;
  if (!h || !tg.isVersionAtLeast?.('6.1')) return;
  if (kind === 'selection') h.selectionChanged();
  else if (['light', 'medium', 'heavy', 'rigid', 'soft'].includes(kind)) h.impactOccurred(kind);
  else h.notificationOccurred(kind); // success | warning | error
}

const rand = (min, max) => min + Math.random() * (max - min);
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fitCanvas(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

// ---------- Snow ----------

let snowBurst = () => {};

export function initSnow(canvas) {
  if (reducedMotion) return;
  let ctx = fitCanvas(canvas);
  const count = Math.min(90, Math.round((window.innerWidth * window.innerHeight) / 8000));
  const flakes = Array.from({ length: count }, () => newFlake(true));
  const bursts = [];

  function newFlake(anywhere) {
    return {
      x: rand(0, window.innerWidth),
      y: anywhere ? rand(0, window.innerHeight) : rand(-20, -5),
      r: rand(1, 3.2),
      vy: rand(0.3, 1.1),
      drift: rand(0.2, 0.8),
      phase: rand(0, Math.PI * 2),
      alpha: rand(0.4, 0.95),
    };
  }

  window.addEventListener('resize', () => (ctx = fitCanvas(canvas)));

  snowBurst = (x, y) => {
    for (let i = 0; i < 18; i++) {
      const angle = rand(0, Math.PI * 2);
      const speed = rand(1.2, 4);
      bursts.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 1, r: rand(1.5, 3.5), life: 1 });
    }
  };

  let last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 16.7, 3);
    last = now;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    ctx.fillStyle = '#fff';
    for (const f of flakes) {
      f.phase += 0.01 * dt;
      f.y += f.vy * dt;
      f.x += Math.sin(f.phase) * f.drift * 0.5 * dt;
      if (f.y > window.innerHeight + 5) Object.assign(f, newFlake(false));
      ctx.globalAlpha = f.alpha;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vy += 0.05 * dt;
      b.life -= 0.015 * dt;
      if (b.life <= 0) {
        bursts.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = b.life;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Tap on an empty spot: a puff of snow
  document.addEventListener('pointerdown', (event) => {
    if (event.target.closest('button, a, textarea, input, canvas.frost, .lever, .bulb, .sleigh')) return;
    snowBurst(event.clientX, event.clientY);
  });
}

// ---------- Confetti ----------

let fxCanvas = null;
let fxCtx = null;
const pieces = [];
let fxRunning = false;
const COLORS = ['#f6c453', '#e2483d', '#ffffff', '#3fbf7f', '#7ab8ff', '#ff8fc7'];

export function initConfetti(canvas) {
  fxCanvas = canvas;
  fxCtx = fitCanvas(canvas);
  window.addEventListener('resize', () => (fxCtx = fitCanvas(canvas)));
}

export function confetti({ x = window.innerWidth / 2, y = window.innerHeight / 3, count = 120, spread = 1 } = {}) {
  if (!fxCtx || reducedMotion) return;
  for (let i = 0; i < count; i++) {
    // spread 1 = upper half-circle, 2 = all directions
    const angle = -Math.PI / 2 + rand(-1, 1) * (Math.PI / 2) * spread;
    const speed = rand(4, 11);
    pieces.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2,
      w: rand(5, 10),
      h: rand(8, 14),
      rot: rand(0, Math.PI),
      vr: rand(-0.25, 0.25),
      color: COLORS[i % COLORS.length],
      life: 1,
    });
  }
  if (!fxRunning) {
    fxRunning = true;
    requestAnimationFrame(confettiFrame);
  }
}

function confettiFrame() {
  fxCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  for (let i = pieces.length - 1; i >= 0; i--) {
    const p = pieces[i];
    p.vy += 0.22;
    p.vx *= 0.99;
    p.x += p.vx;
    p.y += p.vy;
    p.rot += p.vr;
    p.life -= 0.006;
    if (p.life <= 0 || p.y > window.innerHeight + 30) {
      pieces.splice(i, 1);
      continue;
    }
    fxCtx.save();
    fxCtx.globalAlpha = Math.min(1, p.life * 2);
    fxCtx.translate(p.x, p.y);
    fxCtx.rotate(p.rot);
    fxCtx.scale(1, Math.cos(p.rot * 2));
    fxCtx.fillStyle = p.color;
    fxCtx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    fxCtx.restore();
  }
  if (pieces.length) requestAnimationFrame(confettiFrame);
  else {
    fxRunning = false;
    fxCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }
}

// ---------- Coins and toasts ----------

export function coinRain(count = 16) {
  if (reducedMotion) return;
  for (let i = 0; i < count; i++) {
    const coin = document.createElement('span');
    coin.className = 'coin';
    coin.textContent = Math.random() < 0.2 ? '💸' : '🪙';
    coin.style.left = rand(2, 92) + 'vw';
    coin.style.animationDelay = rand(0, 0.6) + 's';
    coin.style.animationDuration = rand(1.4, 2.4) + 's';
    coin.style.fontSize = rand(22, 36) + 'px';
    document.body.append(coin);
    setTimeout(() => coin.remove(), 3200);
  }
}

export function toast(text, { emoji = '', title = '', duration = 3400 } = {}) {
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast';
  if (emoji) {
    const icon = document.createElement('span');
    icon.className = 'toast-emoji';
    icon.textContent = emoji;
    el.append(icon);
  }
  const body = document.createElement('div');
  if (title) {
    const t = document.createElement('b');
    t.textContent = title;
    body.append(t, document.createElement('br'));
  }
  body.append(document.createTextNode(text));
  el.append(body);
  box.append(el);
  el.addEventListener('click', () => hide());
  const timer = setTimeout(hide, duration);
  function hide() {
    clearTimeout(timer);
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 350);
  }
}

// ---------- Garland ----------

const BULB_COLORS = ['#ff5a4e', '#f6c453', '#3fbf7f', '#7ab8ff', '#ff8fc7'];

export function initGarland(root) {
  function build() {
    root.replaceChildren();
    const width = root.clientWidth || window.innerWidth;
    const n = Math.max(6, Math.floor(width / 34));
    const step = width / n;
    const points = Array.from({ length: n }, (_, i) => ({ x: step * (i + 0.5), y: i % 2 ? 22 : 12 }));

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${width} 44`);
    svg.setAttribute('class', 'garland-wire');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    let d = `M 0 6`;
    for (const p of points) d += ` Q ${p.x - step / 2} ${p.y + 6} ${p.x} ${p.y}`;
    d += ` Q ${width - step / 4} ${12} ${width} 6`;
    path.setAttribute('d', d);
    svg.append(path);
    root.append(svg);

    points.forEach((p, i) => {
      const bulb = document.createElement('button');
      bulb.className = 'bulb';
      bulb.setAttribute('aria-label', 'Лампочка');
      bulb.style.left = p.x - 7 + 'px';
      bulb.style.top = p.y + 'px';
      bulb.style.setProperty('--c', BULB_COLORS[i % BULB_COLORS.length]);
      bulb.style.animationDelay = (i % 5) * 0.35 + rand(0, 0.3) + 's';
      bulb.addEventListener('click', () => {
        if (bulb.classList.contains('popped')) return;
        bulb.classList.add('popped');
        haptic('light');
        setTimeout(() => bulb.classList.remove('popped'), 2500);
      });
      root.append(bulb);
    });
  }
  build();
  let timer;
  window.addEventListener('resize', () => {
    clearTimeout(timer);
    timer = setTimeout(build, 200);
  });
}

// ---------- Flying sleigh ----------

export function initSleigh(lane, onCatch) {
  if (reducedMotion) return;
  function launch() {
    const sleigh = document.createElement('button');
    sleigh.className = 'sleigh';
    sleigh.setAttribute('aria-label', 'Сани Санти');
    sleigh.innerHTML = '<span class="sleigh-body">🦌🦌🛷</span>';
    sleigh.style.top = rand(0, 46) + 'px';
    sleigh.addEventListener('click', (event) => {
      sleigh.classList.add('caught');
      confetti({ x: event.clientX, y: event.clientY, count: 40, spread: 2 });
      haptic('success');
      onCatch();
      setTimeout(() => sleigh.remove(), 500);
    });
    sleigh.addEventListener('animationend', () => sleigh.remove());
    lane.append(sleigh);
    setTimeout(launch, rand(22000, 40000));
  }
  setTimeout(launch, 7000);
}

// ---------- Countdown to New Year (Kyiv time) ----------

export function initCountdown(root) {
  const units = [
    ['days', 'дн'],
    ['hours', 'год'],
    ['minutes', 'хв'],
    ['seconds', 'сек'],
  ];
  const label = document.createElement('span');
  label.className = 'countdown-label';
  label.textContent = 'До Нового року:';
  root.append(label);
  const cells = {};
  for (const [key, caption] of units) {
    const cell = document.createElement('span');
    cell.className = 'cd-cell';
    const value = document.createElement('b');
    const small = document.createElement('small');
    small.textContent = caption;
    cell.append(value, small);
    root.append(cell);
    cells[key] = value;
  }

  // Kyiv is UTC+2 in winter: midnight on 1 January is 22:00 UTC on 31 December.
  // During the whole of 1 January the target stays in the past, so the greeting shows.
  function target(now) {
    const DAY = 24 * 3600 * 1000;
    const year = new Date(now).getUTCFullYear();
    const previous = Date.UTC(year - 1, 11, 31, 22);
    const current = Date.UTC(year, 11, 31, 22);
    if (now < previous + DAY) return previous;
    if (now < current + DAY) return current;
    return Date.UTC(year + 1, 11, 31, 22);
  }

  function tick() {
    const now = Date.now();
    const left = target(now) - now;
    if (left <= 0) {
      root.replaceChildren(Object.assign(document.createElement('b'), { textContent: 'З Новим роком! 🎉🎄' }));
      return;
    }
    const s = Math.floor(left / 1000);
    const values = {
      days: Math.floor(s / 86400),
      hours: Math.floor((s % 86400) / 3600),
      minutes: Math.floor((s % 3600) / 60),
      seconds: s % 60,
    };
    for (const [key] of units) {
      const text = key === 'days' ? String(values[key]) : String(values[key]).padStart(2, '0');
      if (cells[key].textContent !== text) {
        cells[key].textContent = text;
        cells[key].classList.remove('flip');
        void cells[key].offsetWidth;
        cells[key].classList.add('flip');
      }
    }
    setTimeout(tick, 1000 - (now % 1000));
  }
  tick();
}

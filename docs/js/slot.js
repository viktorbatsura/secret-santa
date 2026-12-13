// Slot machine: three pulls. 1st lands on yourself, 2nd stops right next to the secret slot,
// 3rd hits the jackpot. Resolves with the reveal result from the server.
import { applyAvatar } from './api.js';
import { haptic, confetti, sleep } from './effects.js';
import { SLOT_TEXTS } from './content.js';

const ITEM = 150; // height of one reel item, px (matches CSS)
const WINDOW = 210; // height of the reel window, px (matches CSS)
const REPS = 12;
const SECRET = { id: '__secret__', name: '???' };

export function mountSlot(container, { participants, meId, startReveal }) {
  return new Promise((resolve) => {
    const cycle = shuffle([...participants, SECRET]);
    const root = document.createElement('div');
    root.className = 'slot';
    root.innerHTML = `
      <div class="slot-marquee">
        <div class="marquee-bulbs" aria-hidden="true">${'<i></i>'.repeat(16)}</div>
        <div class="slot-title">🎰 САНТА-АВТОМАТ</div>
      </div>
      <div class="slot-body">
        <div class="slot-window">
          <div class="reel-strip"></div>
          <div class="payline payline-left">▶</div>
          <div class="payline payline-right">◀</div>
        </div>
        <button class="lever" type="button" aria-label="Потягнути важіль">
          <span class="lever-base"></span><span class="lever-stick"><span class="lever-knob"></span></span>
        </button>
      </div>
      <div class="slot-tokens"><span>Жетони:</span> <span class="tokens">🪙🪙🪙</span></div>
      <p class="slot-message"></p>
      <button class="button pull-button" type="button">🎰 Крутити!</button>`;
    container.append(root);

    const strip = root.querySelector('.reel-strip');
    const message = root.querySelector('.slot-message');
    const tokens = root.querySelector('.tokens');
    const lever = root.querySelector('.lever');
    const pullButton = root.querySelector('.pull-button');

    for (let r = 0; r < REPS; r++) {
      for (const item of cycle) strip.append(reelItem(item));
    }

    let current = Math.floor(Math.random() * cycle.length) + cycle.length;
    setOffset(current, false);
    say(SLOT_TEXTS.idle);

    let pulls = 0;
    let busy = false;
    let reveal = null;

    lever.addEventListener('click', pull);
    pullButton.addEventListener('click', pull);

    async function pull() {
      if (busy) return;
      busy = true;
      root.classList.remove('wobble');
      lever.classList.add('pulled');
      haptic('medium');
      setTimeout(() => lever.classList.remove('pulled'), 450);
      await sleep(250);

      pulls++;
      tokens.textContent = '🪙'.repeat(Math.max(0, 3 - pulls)) || '—';
      if (!reveal) {
        reveal = startReveal();
        reveal.catch(() => {}); // handled when the result is awaited
      }

      try {
        if (pulls === 1) {
          say(SLOT_TEXTS.spinning[0]);
          await spinTo(indexOf(meId), 3, 2600, 'cubic-bezier(.15,.85,.25,1)');
          root.classList.add('wobble');
          haptic('warning');
          say(SLOT_TEXTS.self);
        } else if (pulls === 2) {
          say(SLOT_TEXTS.spinning[1]);
          const result = await reveal;
          await spinTo(nearMissIndex(result.recipient.id), 4, 3600, 'cubic-bezier(.08,.9,.18,1)');
          root.classList.add('wobble');
          haptic('warning');
          say(SLOT_TEXTS.nearMiss);
        } else {
          say(SLOT_TEXTS.spinning[2]);
          const result = await reveal;
          await spinTo(indexOf(SECRET.id), 5, 4300, 'cubic-bezier(.17,.89,.32,1.12)');
          root.classList.add('jackpot');
          pullButton.disabled = true;
          say(SLOT_TEXTS.jackpot);
          haptic('success');
          const rect = root.getBoundingClientRect();
          confetti({ x: rect.left + rect.width / 2, y: rect.top + 120, count: 160, spread: 1.4 });
          await sleep(1800);
          root.classList.add('leaving');
          await sleep(450);
          root.remove();
          resolve(result);
          return;
        }
      } catch (error) {
        console.error(error);
        pulls = Math.max(0, pulls - 1);
        tokens.textContent = '🪙'.repeat(3 - pulls);
        reveal = null;
        say(SLOT_TEXTS.error);
      }
      busy = false;
    }

    function indexOf(id) {
      return cycle.findIndex((item) => item.id === id);
    }

    // Stop next to the secret slot, on somebody who is neither you nor your person.
    function nearMissIndex(recipientId) {
      const s = indexOf(SECRET.id);
      const L = cycle.length;
      const candidates = [(s - 1 + L) % L, (s + 1) % L].filter((i) => ![meId, recipientId].includes(cycle[i].id));
      if (candidates.length) return candidates[0];
      return cycle.findIndex((item) => ![meId, recipientId, SECRET.id].includes(item.id));
    }

    async function spinTo(targetIndex, laps, duration, easing) {
      const L = cycle.length;
      const base = current % L;
      current = base + L;
      setOffset(current, false);
      void strip.offsetHeight;

      const destination = current + laps * L + ((targetIndex - base + L) % L);
      strip.classList.add('spinning');
      setOffset(destination, true, duration, easing);
      current = destination;

      const ticker = setInterval(() => haptic('selection'), 110);
      setTimeout(() => strip.classList.remove('spinning'), duration * 0.55);
      setTimeout(() => clearInterval(ticker), duration * 0.7);
      await sleep(duration + 80);
      clearInterval(ticker);
      haptic('rigid');
    }

    function setOffset(index, animate, duration = 0, easing = 'linear') {
      strip.style.transition = animate ? `transform ${duration}ms ${easing}` : 'none';
      strip.style.transform = `translateY(${-(index * ITEM) + (WINDOW - ITEM) / 2}px)`;
    }

    function say(text) {
      message.classList.remove('pop');
      message.textContent = text;
      void message.offsetWidth;
      message.classList.add('pop');
    }
  });
}

function reelItem(item) {
  const el = document.createElement('div');
  el.className = 'reel-item';
  if (item.id === SECRET.id) {
    el.classList.add('secret');
    el.innerHTML = '<div class="secret-card">❓</div><div class="reel-name">СЕКРЕТНИЙ СЛОТ</div>';
    return el;
  }
  const avatar = document.createElement('div');
  avatar.className = 'avatar reel-avatar';
  applyAvatar(avatar, item);
  const name = document.createElement('div');
  name.className = 'reel-name';
  name.textContent = item.name;
  el.append(avatar, name);
  return el;
}

function shuffle(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

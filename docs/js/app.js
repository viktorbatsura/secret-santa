import { api, applyAvatar, photoUrl, setInitData } from './api.js';
import * as fx from './effects.js';
import { mountSlot } from './slot.js';
import { mountScratch } from './scratch.js';
import { LOADING_TEXTS, PREDICTIONS, DONATE_JOKES, SLEIGH_JOKES } from './content.js';

const CFG = window.SANTA_CONFIG;
const tg = window.Telegram && window.Telegram.WebApp;
const $ = (selector) => document.querySelector(selector);

const FIELDS = [
  { key: 'likes', label: '❤️ Що я люблю', placeholder: 'Кава, настолки, книжки про космос…' },
  { key: 'dislikes', label: '🚫 Що мені точно не дарувати', placeholder: 'Шоколад, свічки, сувеніри…' },
  { key: 'hobbies', label: '🎯 Хобі', placeholder: 'Біг, фотографія, ігри…' },
  { key: 'size', label: '👕 Розмір одягу', placeholder: 'Необов’язково: M, 38…' },
  { key: 'other', label: '✍️ Ще щось для Санти', placeholder: 'Будь-які підказки' },
];
const WISH_LABELS = {
  likes: '❤️ Що любить',
  dislikes: '🚫 Що точно не дарувати',
  hobbies: '🎯 Хобі',
  size: '👕 Розмір одягу',
  other: '✍️ Ще для Санти',
};

let state = null;

// ---------- Start ----------

fx.setTelegram(tg);
fx.initSnow($('#snow'));
fx.initConfetti($('#fx'));
const stopLoadingTexts = rotateLoadingTexts();

if (!tg || !tg.initData) {
  fail('Відкрий мене через Telegram', 'Таємний Санта працює тільки всередині Telegram, через нашого бота.', true);
} else {
  setInitData(tg.initData);
  tg.ready();
  tg.expand();
  if (tg.isVersionAtLeast?.('6.1')) {
    tg.setHeaderColor('#0b1533');
    tg.setBackgroundColor('#0b1533');
  }
  start();
}

async function start() {
  try {
    state = await api('/api/me');
    renderMain();
  } catch (error) {
    handleError(error);
  }
}

function rotateLoadingTexts() {
  const el = $('#loading-text');
  let i = Math.floor(Math.random() * LOADING_TEXTS.length);
  el.textContent = LOADING_TEXTS[i];
  const timer = setInterval(() => (el.textContent = LOADING_TEXTS[++i % LOADING_TEXTS.length]), 1400);
  return () => clearInterval(timer);
}

// ---------- Screens ----------

function showScreen(id) {
  if (id !== 'screen-loading') stopLoadingTexts();
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
}

function fail(title, text, withBotLink) {
  $('#error-title').textContent = title;
  $('#error-text').textContent = text;
  const link = $('#error-link');
  link.hidden = !withBotLink;
  link.href = 'https://t.me/' + CFG.botUsername;
  showScreen('screen-error');
}

function handleError(error) {
  console.error(error);
  if (error.status === 401) fail('Не вдалося перевірити вхід', 'Закрий застосунок і відкрий його ще раз через бота.', true);
  else if (error.status === 403) fail('Тебе немає у списку учасників', 'Якщо це помилка — напиши організатору.', false);
  else fail('Щось пішло не так', 'Спробуй ще раз трохи пізніше.', false);
}

function renderMain() {
  $('#me-name').textContent = state.me.name;
  applyAvatar($('#me-avatar'), state.me);
  setupEasterEgg();

  $('.tab-button[data-tab="admin"]').hidden = !state.isAdmin;
  document.querySelectorAll('.tab-button').forEach((b) => (b.onclick = () => openTab(b.dataset.tab)));

  showScreen('screen-main');
  fx.initGarland($('#garland'));
  fx.initCountdown($('#countdown'));
  fx.initSleigh($('#sleigh-lane'), onSleighCaught);

  renderGift();
  setupPrediction();
  setupDonate();
  renderAnketa();
  renderBadges();
  updateBadges(state.badges);

  const wanted = new URLSearchParams(location.search).get('tab');
  const allowed = ['gift', 'anketa', 'people', 'badges', ...(state.isAdmin ? ['admin'] : [])];
  openTab(allowed.includes(wanted) ? wanted : 'gift');
}

function openTab(name) {
  document.querySelectorAll('.tab-button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === 'tab-' + name));
  fx.haptic('selection');
  if (name === 'people') loadPeople();
  if (name === 'admin') loadAdmin();
}

// ---------- Gift: slot machine → frost → result ----------

function renderGift() {
  const box = $('#gift-main');
  box.replaceChildren();

  if (!state.revealed) {
    mountSlot(box, {
      participants: state.participants,
      meId: state.me.id,
      startReveal: () => api('/api/reveal', { method: 'POST' }),
    }).then(async (result) => {
      const badges = result.badges;
      state = { ...result, badges: state.badges };
      box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      await mountScratch(box, { recipient: state.recipient, telegram: tg });
      renderGift();
      box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      updateBadges(badges); // celebrate new badges once the name is visible
    });
    return;
  }

  const card = document.createElement('div');
  card.className = 'card result-card appear';
  card.innerHTML = `
    <p class="muted">Ти даруєш подарунок</p>
    <div class="avatar huge"></div>
    <div class="result-name"></div>
    <p class="muted small-text">Нагадування з ім’ям чекає в чаті з ботом 🤫</p>`;
  applyAvatar(card.querySelector('.avatar'), state.recipient);
  card.querySelector('.result-name').textContent = state.recipient.name;

  const wish = document.createElement('div');
  wish.className = 'card appear';
  const title = document.createElement('h2');
  title.textContent = '💡 Анкета';
  const list = document.createElement('dl');
  const wishlist = state.recipient.wishlist || {};
  for (const [key, label] of Object.entries(WISH_LABELS)) {
    const value = String(wishlist[key] || '').trim();
    if (!value) continue;
    list.append(Object.assign(document.createElement('dt'), { textContent: label }));
    list.append(Object.assign(document.createElement('dd'), { textContent: value }));
  }
  wish.append(title, list);
  if (!list.children.length) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = 'Анкету ще не заповнено. Щойно її заповнять — бот надішле тобі підказку.';
    wish.append(empty);
  }
  box.append(card, wish);
}

// ---------- Prediction ----------

function setupPrediction() {
  const text = $('#prediction-text');
  const ball = $('#crystal');
  const button = $('#prediction-next');
  let last = -1;

  const pick = () => {
    let i;
    do i = Math.floor(Math.random() * PREDICTIONS.length);
    while (i === last && PREDICTIONS.length > 1);
    last = i;
    return PREDICTIONS[i];
  };

  typeText(text, pick());
  const next = async () => {
    button.disabled = true;
    ball.classList.remove('shake');
    void ball.offsetWidth;
    ball.classList.add('shake');
    fx.haptic('light');
    await fx.sleep(500);
    await typeText(text, pick());
    button.disabled = false;
    api('/api/event', { method: 'POST', body: JSON.stringify({ kind: 'prediction' }) })
      .then((r) => updateBadges(r.badges))
      .catch(() => {});
  };
  button.onclick = next;
  ball.onclick = next;
}

async function typeText(el, value) {
  el.textContent = '';
  const chars = [...value];
  for (let i = 0; i < chars.length; i++) {
    el.textContent += chars[i];
    if (!fx.reducedMotion) await fx.sleep(18);
  }
}

// ---------- Donate ----------

function setupDonate() {
  const photo = $('#donate-photo');
  photoUrl('donate').then((url) => {
    if (url) {
      photo.style.backgroundImage = `url("${url}")`;
      photo.textContent = '';
    }
  });

  const bar = $('#donate-bar');
  const progressText = $('#donate-progress-text');
  let progress = 3;
  bar.style.width = progress + '%';

  $('#donate-button').onclick = () => {
    if (state.donateUrl) tg.openLink(state.donateUrl);
    fx.coinRain(18);
    fx.haptic('success');
    fx.toast(DONATE_JOKES[Math.floor(Math.random() * DONATE_JOKES.length)], { emoji: '⛽' });
    progress = Math.min(99, progress + 4 + Math.round(Math.random() * 7));
    bar.style.width = progress + '%';
    progressText.textContent =
      progress >= 99 ? 'Зібрано: 99%. Ще трохи — і бак повний! 🚗💨' : `Зібрано: ${progress}% бака. Програміст вірить у тебе 🙏`;
    api('/api/event', { method: 'POST', body: JSON.stringify({ kind: 'donate' }) })
      .then((r) => updateBadges(r.badges))
      .catch(() => {});
  };
}

// ---------- Sleigh and easter egg ----------

function onSleighCaught() {
  fx.toast(SLEIGH_JOKES[Math.floor(Math.random() * SLEIGH_JOKES.length)], { emoji: '🛷' });
  api('/api/event', { method: 'POST', body: JSON.stringify({ kind: 'sleigh' }) })
    .then((r) => updateBadges(r.badges))
    .catch(() => {});
}

function setupEasterEgg() {
  const wrap = $('#me-avatar-wrap');
  const key = 'santa-hat-' + state.me.id;
  if (localStorage.getItem(key)) wrap.classList.add('santa-hat');
  let taps = [];
  wrap.onclick = () => {
    const now = Date.now();
    taps = [...taps.filter((t) => now - t < 2500), now];
    wrap.classList.remove('boop');
    void wrap.offsetWidth;
    wrap.classList.add('boop');
    fx.haptic('light');
    if (taps.length >= 5 && !wrap.classList.contains('santa-hat')) {
      taps = [];
      wrap.classList.add('santa-hat');
      localStorage.setItem(key, '1');
      fx.toast('Пасхалку знайдено! Тепер ти в шапці Санти 🎅', { emoji: '🐰' });
      api('/api/event', { method: 'POST', body: JSON.stringify({ kind: 'egg' }) })
        .then((r) => updateBadges(r.badges))
        .catch(() => {});
    }
  };
}

// ---------- Badges ----------

function seenKey() {
  return 'santa-seen-badges-' + state.me.id;
}

// Shows a toast for every badge this phone has not celebrated yet.
function updateBadges(list = []) {
  state.badges = list;
  let seen;
  try {
    seen = new Set(JSON.parse(localStorage.getItem(seenKey()) || '[]'));
  } catch {
    seen = new Set();
  }
  const fresh = list.filter((id) => !seen.has(id));
  fresh.forEach((id, i) => {
    const badge = state.badgeCatalog.find((b) => b.id === id);
    if (!badge) return;
    setTimeout(() => {
      fx.toast(badge.title, { emoji: badge.emoji, title: 'Новий значок!', duration: 4200 });
      fx.confetti({ count: 70, spread: 1.2 });
      fx.haptic('success');
    }, 900 + i * 1400);
    seen.add(id);
  });
  localStorage.setItem(seenKey(), JSON.stringify([...seen]));
  renderBadges();
}

function renderBadges() {
  const grid = $('#my-badges');
  grid.replaceChildren();
  for (const badge of state.badgeCatalog) {
    const earned = state.badges.includes(badge.id);
    const tile = document.createElement('div');
    tile.className = 'badge-tile' + (earned ? ' earned' : '');
    tile.innerHTML = '<div class="badge-emoji"></div><div class="badge-title"></div><div class="badge-hint"></div>';
    tile.querySelector('.badge-emoji').textContent = earned ? badge.emoji : '🔒';
    tile.querySelector('.badge-title').textContent = badge.title;
    tile.querySelector('.badge-hint').textContent = badge.hint;
    tile.onclick = () => {
      tile.classList.remove('wiggle');
      void tile.offsetWidth;
      tile.classList.add('wiggle');
      fx.haptic('light');
    };
    grid.append(tile);
  }
  $('#badge-count').textContent = `Зібрано ${state.badges.length} з ${state.badgeCatalog.length}`;
}

// ---------- "Ми": everybody's photo, title, facts and badges ----------

const badgeById = (id) => state.badgeCatalog.find((b) => b.id === id);

async function loadPeople() {
  const grid = $('#people-grid');
  try {
    const { rows } = await api('/api/hall');
    grid.replaceChildren(
      ...rows.map((person, i) => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'person-card' + (person.id === state.me.id ? ' is-me' : '');
        card.style.animationDelay = i * 70 + 'ms';
        card.innerHTML = '<div class="person-photo"></div><div class="person-name"></div><div class="person-title"></div><div class="person-badges"></div>';
        applyAvatar(card.querySelector('.person-photo'), person);
        card.querySelector('.person-name').textContent = person.name + (person.id === state.me.id ? ' (це ти)' : '');
        card.querySelector('.person-title').textContent = person.title || '';
        card.querySelector('.person-badges').textContent = person.badges.map((id) => badgeById(id)?.emoji || '').join(' ');
        card.onclick = () => openPerson(person, card);
        return card;
      }),
    );
  } catch (error) {
    console.error(error);
  }
}

function openPerson(person, card) {
  fx.haptic('light');
  card.classList.remove('pressed');
  void card.offsetWidth;
  card.classList.add('pressed');

  const sheet = $('#person-sheet');
  applyAvatar($('#sheet-photo'), person);
  $('#sheet-name').textContent = person.name;
  $('#sheet-title').textContent = person.title || '';
  $('#sheet-title').hidden = !person.title;

  const facts = $('#sheet-facts');
  facts.replaceChildren(
    ...(person.facts.length ? person.facts : ['Факти ще засекречені 🤫']).map((text, i) => {
      const li = document.createElement('li');
      li.textContent = text;
      li.style.animationDelay = 150 + i * 90 + 'ms';
      return li;
    }),
  );

  const badges = $('#sheet-badges');
  badges.replaceChildren();
  if (!person.badges.length) badges.textContent = 'Поки без значків. Все попереду! ✨';
  for (const id of person.badges) {
    const badge = badgeById(id);
    if (!badge) continue;
    const chip = document.createElement('span');
    chip.className = 'badge-chip';
    chip.textContent = `${badge.emoji} ${badge.title}`;
    badges.append(chip);
  }

  sheet.hidden = false;
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => sheet.classList.add('open'));
  if (tg.BackButton && tg.isVersionAtLeast?.('6.1')) {
    tg.BackButton.show();
    tg.BackButton.onClick(closePerson);
  }
}

function closePerson() {
  const sheet = $('#person-sheet');
  sheet.classList.remove('open');
  document.body.style.overflow = '';
  setTimeout(() => (sheet.hidden = true), 300);
  if (tg.BackButton && tg.isVersionAtLeast?.('6.1')) {
    tg.BackButton.offClick(closePerson);
    tg.BackButton.hide();
  }
}

$('#sheet-close').onclick = closePerson;
$('#person-sheet').onclick = (event) => {
  if (event.target.id === 'person-sheet') closePerson();
};

// ---------- Anketa ----------

function renderAnketa() {
  const box = $('#anketa-fields');
  box.replaceChildren();
  const mine = state.myWishlist || {};
  for (const field of FIELDS) {
    const label = document.createElement('label');
    label.className = 'field';
    const caption = document.createElement('span');
    caption.textContent = field.label;
    const input = document.createElement('textarea');
    input.name = field.key;
    input.rows = field.key === 'size' ? 1 : 2;
    input.maxLength = 500;
    input.placeholder = field.placeholder;
    input.value = mine[field.key] || '';
    label.append(caption, input);
    box.append(label);
  }

  $('#anketa-form').onsubmit = async (event) => {
    event.preventDefault();
    const save = $('#anketa-save');
    const status = $('#anketa-status');
    const body = Object.fromEntries(FIELDS.map((f) => [f.key, event.target.elements[f.key].value]));
    save.disabled = true;
    status.textContent = 'Зберігаю…';
    try {
      const result = await api('/api/wishlist', { method: 'PUT', body: JSON.stringify(body) });
      state.myWishlist = result.myWishlist;
      status.textContent = 'Збережено ✅ Твій Санта отримає підказку.';
      fx.haptic('success');
      const r = save.getBoundingClientRect();
      fx.confetti({ x: r.left + r.width / 2, y: r.top, count: 60, spread: 1 });
      updateBadges(result.badges);
    } catch (error) {
      console.error(error);
      status.textContent = 'Не вдалося зберегти 😔 Спробуй ще раз.';
    } finally {
      save.disabled = false;
    }
  };
}

// ---------- Admin ----------

async function loadAdmin() {
  const list = $('#admin-list');
  $('#admin-summary').textContent = 'Завантаження…';
  try {
    const { rows } = await api('/api/admin');
    const opened = rows.filter((r) => r.revealedAt).length;
    $('#admin-summary').textContent = `Ім’я відкрили: ${opened} з ${rows.length}`;
    list.replaceChildren(...rows.map(adminRow));
  } catch (error) {
    console.error(error);
    $('#admin-summary').textContent = 'Не вдалося завантажити 😔';
  }
}

function adminRow(row) {
  const li = document.createElement('li');
  const avatar = document.createElement('div');
  avatar.className = 'avatar small';
  applyAvatar(avatar, row);

  const info = document.createElement('div');
  info.className = 'admin-info';
  const title = document.createElement('div');
  const giver = document.createElement('b');
  giver.textContent = row.name;
  const receiver = document.createElement('span');
  receiver.className = 'spoiler';
  receiver.textContent = row.recipient.name;
  receiver.onclick = () => receiver.classList.toggle('shown');
  title.append(giver, document.createTextNode(' → '), receiver);

  const status = document.createElement('div');
  status.className = 'muted small-text';
  status.textContent = [
    row.startedAt ? '👋 у боті' : '▫️ ще не заходив(-ла)',
    row.revealedAt ? `🎁 ім’я відкрито ${formatDate(row.revealedAt)}` : '▫️ ім’я не відкрито',
    row.hasWishlist ? '✍️ анкета є' : '▫️ анкети немає',
  ].join(' · ');

  const badges = document.createElement('div');
  badges.className = 'small-text';
  badges.textContent = (row.badges || []).map((id) => state.badgeCatalog.find((b) => b.id === id)?.emoji || '').join(' ');

  info.append(title, status, badges);
  li.append(avatar, info);
  return li;
}

function formatDate(iso) {
  return new Date(iso).toLocaleString('uk-UA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

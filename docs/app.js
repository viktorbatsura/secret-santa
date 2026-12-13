(() => {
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
  const photoCache = new Map();

  // ---------- Start ----------

  if (!tg || !tg.initData) {
    fail('Відкрий мене через Telegram', 'Таємний Санта працює тільки всередині Telegram, через нашого бота.', true);
    return;
  }
  tg.ready();
  tg.expand();
  start();

  async function start() {
    try {
      state = await api('/api/me');
      renderMain();
    } catch (error) {
      handleError(error);
    }
  }

  // ---------- API ----------

  async function api(path, options = {}) {
    const response = await fetch(CFG.apiUrl + path, {
      ...options,
      headers: {
        Authorization: 'tma ' + tg.initData,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
    if (!response.ok) {
      const error = new Error('HTTP ' + response.status);
      error.status = response.status;
      throw error;
    }
    return response.json();
  }

  function photoUrl(id) {
    if (!photoCache.has(id)) {
      photoCache.set(
        id,
        fetch(CFG.apiUrl + '/api/photo/' + encodeURIComponent(id), { headers: { Authorization: 'tma ' + tg.initData } })
          .then((r) => (r.ok ? r.blob() : null))
          .then((blob) => (blob ? URL.createObjectURL(blob) : null))
          .catch(() => null),
      );
    }
    return photoCache.get(id);
  }

  // ---------- Screens ----------

  function showScreen(id) {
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
    if (error.status === 401) {
      fail('Не вдалося перевірити вхід', 'Закрий застосунок і відкрий його ще раз через бота.', true);
    } else if (error.status === 403) {
      fail('Тебе немає у списку учасників', 'Якщо це помилка — напиши організатору.', false);
    } else {
      fail('Щось пішло не так', 'Спробуй ще раз трохи пізніше.', false);
    }
  }

  function renderMain() {
    $('#me-name').textContent = state.me.name;
    setAvatar($('#me-avatar'), state.me);

    document.querySelector('.tab-button[data-tab="admin"]').hidden = !state.isAdmin;
    document.querySelectorAll('.tab-button').forEach((button) => {
      button.onclick = () => openTab(button.dataset.tab);
    });

    renderGift();
    renderAnketa();
    showScreen('screen-main');

    const wanted = new URLSearchParams(location.search).get('tab');
    openTab(wanted === 'anketa' || (wanted === 'admin' && state.isAdmin) ? wanted : 'gift');
  }

  function openTab(name) {
    document.querySelectorAll('.tab-button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === 'tab-' + name));
    if (name === 'admin') loadAdmin();
  }

  // ---------- Avatars ----------

  function initials(name) {
    return String(name || '?').trim().charAt(0).toUpperCase();
  }

  async function setAvatar(el, person) {
    el.dataset.pid = person.id;
    el.classList.remove('mystery');
    el.style.backgroundImage = '';
    el.textContent = initials(person.name);
    const url = await photoUrl(person.id);
    if (url && el.dataset.pid === person.id) {
      el.style.backgroundImage = `url("${url}")`;
      el.textContent = '';
    }
  }

  // ---------- Gift tab ----------

  function renderGift() {
    $('#draw-box').hidden = state.revealed;
    $('#result-box').hidden = !state.revealed;
    $('#draw-button').onclick = draw;
    if (!state.revealed) return;

    setAvatar($('#result-avatar'), state.recipient);
    $('#result-name').textContent = state.recipient.name;

    const list = $('#result-wishlist');
    list.replaceChildren();
    const wishlist = state.recipient.wishlist || {};
    for (const [key, label] of Object.entries(WISH_LABELS)) {
      const value = String(wishlist[key] || '').trim();
      if (!value) continue;
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = value;
      list.append(dt, dd);
    }
    $('#result-wishlist-empty').hidden = list.children.length > 0;
  }

  async function draw() {
    const button = $('#draw-button');
    button.disabled = true;
    $('#draw-note').textContent = 'Тягнемо… 🎲';

    const pool = state.participants.filter((p) => p.id !== state.me.id);
    pool.forEach((p) => photoUrl(p.id));

    let result = null;
    let failed = null;
    api('/api/reveal', { method: 'POST' }).then((r) => (result = r), (e) => (failed = e));

    const avatar = $('#draw-avatar');
    const name = $('#draw-name');
    const started = performance.now();
    let delay = 70;
    let i = Math.floor(Math.random() * pool.length);

    while (performance.now() - started < 3000 || (!result && !failed)) {
      const person = pool[i++ % pool.length];
      name.textContent = person.name;
      setAvatar(avatar, person);
      haptic('selection');
      await sleep(delay);
      if (performance.now() - started > 1200) delay = Math.min(delay * 1.18, 420);
    }

    if (failed) {
      button.disabled = false;
      $('#draw-note').textContent = 'Не вийшло 😔 Спробуй ще раз.';
      return;
    }

    state = result;
    name.textContent = state.recipient.name;
    await setAvatar(avatar, state.recipient);
    avatar.classList.add('landed');
    haptic('success');
    await sleep(1400);
    renderGift();
  }

  // ---------- Anketa tab ----------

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
        haptic('success');
      } catch (error) {
        console.error(error);
        status.textContent = 'Не вдалося зберегти 😔 Спробуй ще раз.';
      } finally {
        save.disabled = false;
      }
    };
  }

  // ---------- Admin tab ----------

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
    setAvatar(avatar, row);

    const info = document.createElement('div');
    info.className = 'admin-info';
    const title = document.createElement('div');
    const giver = document.createElement('b');
    giver.textContent = row.name;
    const arrow = document.createTextNode(' → ');
    const receiver = document.createElement('span');
    receiver.className = 'spoiler';
    receiver.textContent = row.recipient.name;
    receiver.onclick = () => receiver.classList.toggle('shown');
    title.append(giver, arrow, receiver);

    const status = document.createElement('div');
    status.className = 'muted small-text';
    status.textContent = [
      row.startedAt ? '👋 у боті' : '▫️ ще не заходив(-ла)',
      row.revealedAt ? `🎁 ім’я відкрито ${formatDate(row.revealedAt)}` : '▫️ ім’я не відкрито',
      row.hasWishlist ? '✍️ анкета є' : '▫️ анкети немає',
    ].join(' · ');

    info.append(title, status);
    li.append(avatar, info);
    return li;
  }

  // ---------- Helpers ----------

  function formatDate(iso) {
    return new Date(iso).toLocaleString('uk-UA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function haptic(kind) {
    if (!tg.HapticFeedback || !tg.isVersionAtLeast || !tg.isVersionAtLeast('6.1')) return;
    if (kind === 'selection') tg.HapticFeedback.selectionChanged();
    else tg.HapticFeedback.notificationOccurred(kind);
  }
})();

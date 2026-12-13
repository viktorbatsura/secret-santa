// End-to-end run of the Worker with an in-memory stand-in for D1 and a fake Telegram API.
// Run: node --loader ./test/json-loader.mjs --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';

if (!globalThis.crypto) globalThis.crypto = webcrypto;

const { hmac, toHex } = await import('../src/auth.js');
const { CONFIG } = await import('../src/config.js');
const worker = (await import('../src/index.js')).default;

// ---------- fakes ----------

class FakeD1 {
  constructor() {
    this.kv = new Map();
    this.members = new Map();
    this.wishlists = new Map();
    this.events = new Map();
  }
  prepare(sql) {
    const db = this;
    return {
      args: [],
      bind(...args) { this.args = args; return this; },
      first() { return db.exec(sql, this.args); },
      all() { return db.exec(sql, this.args); },
      run() { return db.exec(sql, this.args); },
    };
  }
  async batch(statements) { for (const s of statements) await s.run(); }
  async exec(rawSql, a) {
    const sql = rawSql.replace(/\s+/g, ' ').trim();
    const members = [...this.members.values()];
    const copy = (row) => (row ? { ...row } : null);
    if (sql.startsWith('CREATE')) return { meta: { changes: 0 } };
    if (sql === 'SELECT * FROM members WHERE pid = ?1') return copy(this.members.get(a[0]));
    if (sql === 'SELECT * FROM members WHERE tg_id = ?1') return copy(members.find((m) => m.tg_id === a[0]));
    if (sql === 'SELECT * FROM members') return { results: members.map(copy) };
    if (sql.startsWith('INSERT INTO members')) {
      if (this.members.has(a[0])) return { meta: { changes: 0 } };
      if (members.some((m) => m.tg_id === a[1])) throw new Error('UNIQUE constraint failed: members.tg_id');
      this.members.set(a[0], { pid: a[0], tg_id: a[1], started_at: a[2], revealed_at: null });
      return { meta: { changes: 1 } };
    }
    if (sql.startsWith('UPDATE members SET revealed_at')) {
      const m = this.members.get(a[1]);
      if (!m || m.revealed_at) return { meta: { changes: 0 } };
      m.revealed_at = a[0];
      return { meta: { changes: 1 } };
    }
    if (sql.startsWith("SELECT value FROM kv WHERE key = 'circle'")) return this.kv.has('circle') ? { value: this.kv.get('circle') } : null;
    if (sql.startsWith('INSERT OR IGNORE INTO kv')) {
      if (this.kv.has('circle')) return { meta: { changes: 0 } };
      this.kv.set('circle', a[0]);
      return { meta: { changes: 1 } };
    }
    if (sql.startsWith('SELECT likes, dislikes, hobbies, size, other, updated_at FROM wishlists')) return copy(this.wishlists.get(a[0]));
    if (sql === 'SELECT * FROM wishlists') return { results: [...this.wishlists.values()].map(copy) };
    if (sql.startsWith('INSERT INTO wishlists')) {
      const [pid, likes, dislikes, hobbies, size, other, updated_at] = a;
      this.wishlists.set(pid, { pid, likes, dislikes, hobbies, size, other, updated_at });
      return { meta: { changes: 1 } };
    }
    if (sql.startsWith('INSERT INTO events')) {
      const key = `${a[0]}|${a[1]}`;
      const row = this.events.get(key) || { pid: a[0], kind: a[1], count: 0 };
      row.count = Math.min(row.count + 1, 1000);
      this.events.set(key, row);
      return { meta: { changes: 1 } };
    }
    if (sql === 'SELECT pid, kind, count FROM events') return { results: [...this.events.values()].map(copy) };
    throw new Error('FakeD1: unexpected SQL ' + sql);
  }
}

const sent = [];
globalThis.fetch = async (url, init) => {
  const method = String(url).split('/').pop();
  sent.push({ method, body: JSON.parse(init.body) });
  return new Response(JSON.stringify({ ok: true, result: { username: 'santa_dlia_svoikh_bot' } }));
};

const TOKEN = '123456:TEST-token';
const env = {
  DB: new FakeD1(),
  BOT_TOKEN: TOKEN,
  WEBHOOK_SECRET: 'hook_secret',
  PAGE_URL: 'https://viktorbatsura.github.io/secret-santa/',
  ALLOWED_ORIGINS: 'https://viktorbatsura.github.io',
  ASSETS: {
    fetch: async (req) =>
      ['/viktor.jpg', '/yana.jpeg', '/donate.jpg'].includes(new URL(req.url).pathname)
        ? new Response('IMG', { headers: { 'Content-Type': 'image/jpeg' } })
        : new Response('missing', { status: 404 }),
  },
};

// Telegram users: tg id = index + 1, username from participants.json
const users = Object.fromEntries(CONFIG.list.map((p, i) => [p.id, { id: i + 1, username: p.username.toUpperCase(), first_name: p.name }]));
const stranger = { id: 999, username: 'random_guy' };

// ---------- helpers ----------

async function initDataFor(user) {
  const params = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), query_id: 'q', user: JSON.stringify(user) });
  const dcs = [...params.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = await hmac(new TextEncoder().encode('WebAppData'), TOKEN);
  params.set('hash', toHex(await hmac(secret, dcs)));
  return params.toString();
}

async function call(method, path, user, body) {
  const headers = { Origin: 'https://viktorbatsura.github.io' };
  if (user) headers.Authorization = 'tma ' + (await initDataFor(user));
  const res = await worker.fetch(new Request('https://santa.example.workers.dev' + path, { method, headers, body: body ? JSON.stringify(body) : undefined }), env);
  const type = res.headers.get('Content-Type') || '';
  return { status: res.status, headers: res.headers, data: type.includes('json') ? await res.json() : await res.text() };
}

async function botMessage(from, text, secret = 'hook_secret') {
  sent.length = 0;
  const res = await worker.fetch(
    new Request('https://santa.example.workers.dev/telegram', {
      method: 'POST',
      headers: { 'X-Telegram-Bot-Api-Secret-Token': secret },
      body: JSON.stringify({ update_id: 1, message: { message_id: 1, from, chat: { id: from.id, type: 'private' }, text } }),
    }),
    env,
  );
  return { status: res.status, messages: sent.filter((m) => m.method === 'sendMessage').map((m) => m.body) };
}

const santaOf = (circle, pid) => Object.keys(circle).find((g) => circle[g] === pid);

// ---------- the story ----------

test('webhook rejects calls without the secret', async () => {
  const { status } = await botMessage(users.viktor, '/start', 'wrong');
  assert.equal(status, 403);
});

test('a stranger is turned away by the bot and the API', async () => {
  const bot = await botMessage(stranger, '/start');
  assert.match(bot.messages[0].text, /немає у списку/);
  assert.equal((await call('GET', '/api/me', stranger)).status, 403);
  assert.equal((await call('GET', '/api/me', null)).status, 401);
});

test('/start greets a participant with the Mini App button', async () => {
  const bot = await botMessage(users.viktor, '/start');
  assert.match(bot.messages[0].text, /Привіт, <b>Віктор<\/b>/);
  assert.equal(bot.messages[0].reply_markup.inline_keyboard[0][0].web_app.url, env.PAGE_URL);
});

test('/gift before drawing asks to open the app', async () => {
  const bot = await botMessage(users.viktor, '/gift');
  assert.match(bot.messages[0].text, /ще не витягнуто/);
});

test('reveal: name is fixed, the reminder is sent once and hidden under a spoiler', async () => {
  const me = await call('GET', '/api/me', users.viktor);
  assert.equal(me.status, 200);
  assert.equal(me.data.revealed, false);
  assert.equal(me.data.isAdmin, true);
  assert.equal(me.headers.get('Access-Control-Allow-Origin'), 'https://viktorbatsura.github.io');

  sent.length = 0;
  const first = await call('POST', '/api/reveal', users.viktor);
  assert.equal(first.data.revealed, true);
  const reminders = sent.filter((m) => m.method === 'sendMessage');
  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].body.chat_id, users.viktor.id);
  assert.ok(reminders[0].body.text.includes(`<tg-spoiler>${first.data.recipient.name}</tg-spoiler>`));

  sent.length = 0;
  const second = await call('POST', '/api/reveal', users.viktor);
  assert.equal(second.data.recipient.id, first.data.recipient.id);
  assert.equal(sent.length, 0, 'no second reminder');
});

test('everybody draws: one circle, all rules hold', async () => {
  const result = {};
  for (const id of CONFIG.ids) result[id] = (await call('POST', '/api/reveal', users[id])).data.recipient.id;
  assert.equal(new Set(Object.values(result)).size, 7, 'each name drawn once');
  const banned = new Set(CONFIG.exclusions.flatMap(([a, b]) => [`${a}>${b}`, `${b}>${a}`]));
  for (const [giver, receiver] of Object.entries(result)) {
    assert.notEqual(giver, receiver);
    assert.notEqual(result[receiver], giver, 'no mutual pair');
    assert.ok(!banned.has(`${giver}>${receiver}`), `${giver} → ${receiver} is excluded`);
  }
});

test('filling the wishlist sends a hint to the Santa (who already drew)', async () => {
  const circle = JSON.parse(env.DB.kv.get('circle'));
  const santa = santaOf(circle, 'yana');
  sent.length = 0;
  const res = await call('PUT', '/api/wishlist', users.yana, { likes: 'Кава <3', dislikes: 'Шоколад', size: 'S' });
  assert.equal(res.status, 200);
  assert.equal(res.data.myWishlist.likes, 'Кава <3');
  const hints = sent.filter((m) => m.method === 'sendMessage');
  assert.equal(hints.length, 1);
  assert.equal(hints[0].body.chat_id, users[santa].id);
  assert.match(hints[0].body.text, /Підказка для Санти/);
  assert.ok(hints[0].body.text.includes('Кава &lt;3'), 'user text is escaped');

  sent.length = 0;
  await call('PUT', '/api/wishlist', users.yana, { likes: 'Кава <3', dislikes: 'Шоколад', size: 'S' });
  assert.equal(sent.length, 0, 'unchanged wishlist sends nothing');

  const santaView = await call('GET', '/api/me', users[santa]);
  assert.equal(santaView.data.recipient.wishlist.likes, 'Кава <3');
});

test('admin: only Viktor sees the overview, in the app and in the bot', async () => {
  const admin = await call('GET', '/api/admin', users.viktor);
  assert.equal(admin.data.rows.length, 7);
  assert.ok(admin.data.rows.every((r) => r.revealedAt && r.recipient.name));
  assert.equal(admin.data.rows.find((r) => r.id === 'yana').hasWishlist, true);
  assert.equal((await call('GET', '/api/admin', users.yana)).status, 403);

  const botAdmin = await botMessage(users.viktor, '/admin');
  assert.match(botAdmin.messages[0].text, /Адмінка/);
  assert.match(botAdmin.messages[0].text, /відкрили: 7 з 7/);
  const botNotAdmin = await botMessage(users.yana, '/admin');
  assert.match(botNotAdmin.messages[0].text, /Не розумію/);
});

test('someone else using a taken username is refused; a renamed member is still known', async () => {
  const impostor = { id: 555, username: users.yana.username };
  assert.equal((await call('GET', '/api/me', impostor)).status, 403);
  const renamed = { ...users.artem, username: 'artem_new_name' };
  const me = await call('GET', '/api/me', renamed);
  assert.equal(me.status, 200);
  assert.equal(me.data.me.id, 'artem');
});

test('photos are only served to participants, any common extension works', async () => {
  assert.equal((await call('GET', '/api/photo/viktor', users.yana)).status, 200);
  assert.equal((await call('GET', '/api/photo/viktor', stranger)).status, 403);
  assert.equal((await call('GET', '/api/photo/yana', users.yana)).status, 200, 'yana.jpeg found');
  assert.equal((await call('GET', '/api/photo/donate', users.yana)).status, 200);
  assert.equal((await call('GET', '/api/photo/bohdan', users.yana)).status, 404);
  assert.equal((await call('GET', '/api/photo/nobody', users.yana)).status, 404);
});

test('badges: first and last to draw, full wishlist, events', async () => {
  let me = (await call('GET', '/api/me', users.viktor)).data;
  assert.ok(me.badges.includes('fastest'), 'Viktor drew first');
  assert.ok(me.badgeCatalog.length >= 8);
  assert.equal((await call('GET', '/api/me', users.bohdan)).data.badges.includes('turtle'), true, 'Bohdan drew last');

  // Yana has likes and dislikes but no hobbies yet
  assert.equal((await call('GET', '/api/me', users.yana)).data.badges.includes('anketa'), false);
  const saved = await call('PUT', '/api/wishlist', users.yana, { likes: 'Кава <3', dislikes: 'Шоколад', hobbies: 'Йога', size: 'S' });
  assert.ok(saved.data.badges.includes('anketa'));

  const donated = await call('POST', '/api/event', users.dmytro, { kind: 'donate' });
  assert.ok(donated.data.badges.includes('patron'));
  for (let i = 0; i < 9; i++) await call('POST', '/api/event', users.dmytro, { kind: 'prediction' });
  me = (await call('GET', '/api/me', users.dmytro)).data;
  assert.equal(me.badges.includes('oracle'), false, '9 predictions are not enough');
  assert.ok((await call('POST', '/api/event', users.dmytro, { kind: 'prediction' })).data.badges.includes('oracle'));
  assert.equal((await call('POST', '/api/event', users.dmytro, { kind: 'hack' })).status, 400);
  assert.equal((await call('POST', '/api/event', users.dmytro, { kind: 'constructor' })).status, 400);
});

test('hall of fame lists everybody without gift pairs', async () => {
  const hall = await call('GET', '/api/hall', users.artem);
  assert.equal(hall.data.rows.length, 7);
  assert.ok(hall.data.rows.every((r) => !('recipient' in r)));
  assert.ok(hall.data.rows.every((r) => typeof r.title === 'string' && Array.isArray(r.facts)));
  assert.ok(hall.data.rows.find((r) => r.id === 'dmytro').badges.includes('patron'));
});

test('setup registers the webhook and the menu button', async () => {
  assert.equal((await call('GET', '/setup?secret=nope')).status, 403);
  sent.length = 0;
  const res = await call('GET', '/setup?secret=hook_secret');
  assert.equal(res.data.webhook, 'ok');
  const hook = sent.find((m) => m.method === 'setWebhook').body;
  assert.equal(hook.url, 'https://santa.example.workers.dev/telegram');
  assert.equal(hook.secret_token, 'hook_secret');
  assert.equal(sent.find((m) => m.method === 'setChatMenuButton').body.menu_button.web_app.url, env.PAGE_URL);
});

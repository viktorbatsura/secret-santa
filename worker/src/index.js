// Entry point: Telegram webhook, one-time setup and the Mini App API.
import { CONFIG } from './config.js';
import { verifyInitData } from './auth.js';
import { handleUpdate } from './bot.js';
import { identify, playerState, reveal, saveWishlist, adminRows, hallOfFame, recordEvent } from './game.js';
import { DONATE_ID, photoCandidates } from './participants.js';
import { callTelegram } from './telegram.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    try {
      if (url.pathname === '/telegram' && request.method === 'POST') return await onWebhook(request, env);
      if (url.pathname === '/setup') return await onSetup(env, url);
      if (url.pathname.startsWith('/api/')) return await onApi(request, env, url, cors);
      return new Response('🎅', { status: 404 });
    } catch (error) {
      console.error(error);
      return json({ error: 'server_error' }, 500, cors);
    }
  },
};

async function onWebhook(request, env) {
  if (!env.WEBHOOK_SECRET || request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.WEBHOOK_SECRET) {
    return new Response('Forbidden', { status: 403 });
  }
  try {
    await handleUpdate(env, await request.json());
  } catch (error) {
    // Always answer 200, otherwise Telegram keeps re-sending the same update.
    console.error(error);
  }
  return new Response('ok');
}

// Open https://<worker>/setup?secret=<WEBHOOK_SECRET> once after deploying.
async function onSetup(env, url) {
  if (!env.WEBHOOK_SECRET || url.searchParams.get('secret') !== env.WEBHOOK_SECRET) {
    return new Response('Forbidden', { status: 403 });
  }
  const webhook = await callTelegram(env, 'setWebhook', {
    url: `${url.origin}/telegram`,
    secret_token: env.WEBHOOK_SECRET,
    allowed_updates: ['message'],
    drop_pending_updates: true,
  });
  const menuButton = await callTelegram(env, 'setChatMenuButton', {
    menu_button: { type: 'web_app', text: '🎅 Санта', web_app: { url: env.PAGE_URL } },
  });
  const bot = await callTelegram(env, 'getMe', {});
  return json({
    bot: bot.result?.username || null,
    webhook: webhook.ok ? 'ok' : webhook.description,
    menuButton: menuButton.ok ? 'ok' : menuButton.description,
    participants: CONFIG.list.map((p) => `${p.name} (@${p.username})`),
  });
}

async function onApi(request, env, url, cors) {
  const header = request.headers.get('Authorization') || '';
  const user = await verifyInitData(header.startsWith('tma ') ? header.slice(4) : '', env.BOT_TOKEN);
  if (!user) return json({ error: 'unauthorized' }, 401, cors);

  const player = await identify(env, user);
  if (!player) return json({ error: 'not_participant' }, 403, cors);

  const route = `${request.method} ${url.pathname}`;
  if (route === 'GET /api/me') return json(await playerState(env, player), 200, cors);
  if (route === 'POST /api/reveal') return json(await reveal(env, player), 200, cors);
  if (route === 'PUT /api/wishlist') return json(await saveWishlist(env, player, await readJson(request)), 200, cors);
  if (route === 'GET /api/hall') return json({ rows: await hallOfFame(env) }, 200, cors);
  if (route === 'POST /api/event') {
    const result = await recordEvent(env, player, String((await readJson(request)).kind || ''));
    return result ? json(result, 200, cors) : json({ error: 'unknown_event' }, 400, cors);
  }
  if (route === 'GET /api/admin') {
    if (player.id !== CONFIG.adminId) return json({ error: 'forbidden' }, 403, cors);
    return json({ rows: await adminRows(env) }, 200, cors);
  }
  const photoMatch = /^GET \/api\/photo\/([\w-]+)$/.exec(route);
  if (photoMatch) return photo(request, env, photoMatch[1], cors);

  return json({ error: 'not_found' }, 404, cors);
}

// Photos live in worker/photos and are only handed out to signed-in participants.
// "viktor" finds viktor.jpg, viktor.jpeg, viktor.png or viktor.webp; "donate" is the joke card.
async function photo(request, env, id, cors) {
  const configured = id === DONATE_ID ? CONFIG.donate.photo : CONFIG.byId.get(id)?.photo;
  if (id !== DONATE_ID && !CONFIG.byId.has(id)) return new Response(null, { status: 404, headers: cors });

  for (const name of photoCandidates(id, configured)) {
    const asset = await env.ASSETS.fetch(new Request(new URL(`/${encodeURIComponent(name)}`, request.url)));
    if (!asset.ok) continue;
    return new Response(asset.body, {
      headers: {
        ...cors,
        'Content-Type': asset.headers.get('Content-Type') || 'image/jpeg',
        'Cache-Control': 'private, max-age=3600',
      },
    });
  }
  return new Response(null, { status: 404, headers: cors });
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!allowed.includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

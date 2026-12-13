// Game rules shared by the bot and the Mini App API.
import { CONFIG } from './config.js';
import * as db from './db.js';
import { makeCircle, isValidCircle } from './draw.js';
import { sendMessage } from './telegram.js';
import { T, hasAnyWish } from './texts.js';
import { BADGES, EVENTS, computeBadges } from './badges.js';

const MAX_FIELD_LENGTH = 500;

// Finds the participant behind a Telegram user. The first match by username ties
// the participant to that Telegram id for good, so a later username change does not matter.
export async function identify(env, user) {
  await db.ensureSchema(env.DB);

  const known = await db.memberByTgId(env.DB, user.id);
  if (known) return CONFIG.byId.get(known.pid) || null;

  const player = CONFIG.byUsername.get(String(user.username || '').toLowerCase());
  if (!player) return null;
  return (await db.bindMember(env.DB, player.id, user.id)) ? player : null;
}

export async function getOrCreateCircle(env) {
  let circle = await db.getCircle(env.DB);
  if (!circle) circle = await db.saveCircleOnce(env.DB, makeCircle(CONFIG.ids, CONFIG.exclusions));
  if (!isValidCircle(circle, CONFIG.ids, CONFIG.exclusions)) {
    throw new Error('The stored gift circle does not match participants.json. Reset it (see README).');
  }
  return circle;
}

const santaOf = (circle, pid) => Object.keys(circle).find((giver) => circle[giver] === pid);
const publicPerson = (p) => ({ id: p.id, name: p.name });

function publicWishlist(row) {
  if (!row) return null;
  return Object.fromEntries([...db.WISHLIST_FIELDS, 'updated_at'].map((key) => [key, row[key] || '']));
}

export async function playerState(env, player) {
  const member = await db.getMember(env.DB, player.id);
  const revealed = !!member?.revealed_at;
  const state = {
    me: publicPerson(player),
    isAdmin: player.id === CONFIG.adminId,
    participants: CONFIG.list.map(publicPerson),
    revealed,
    recipient: null,
    myWishlist: publicWishlist(await db.getWishlist(env.DB, player.id)),
    badges: (await allBadges(env)).get(player.id) || [],
    badgeCatalog: BADGES,
    donateUrl: CONFIG.donate.url,
  };
  if (revealed) {
    const circle = await getOrCreateCircle(env);
    const recipient = CONFIG.byId.get(circle[player.id]);
    state.recipient = {
      ...publicPerson(recipient),
      wishlist: publicWishlist(await db.getWishlist(env.DB, recipient.id)),
    };
  }
  return state;
}

export async function reveal(env, player) {
  const circle = await getOrCreateCircle(env);
  if (await db.markRevealed(env.DB, player.id)) {
    const member = await db.getMember(env.DB, player.id);
    const recipient = CONFIG.byId.get(circle[player.id]);
    await sendMessage(env, member.tg_id, T.reminder(recipient.name, await db.getWishlist(env.DB, recipient.id)));
  }
  return playerState(env, player);
}

export async function saveWishlist(env, player, body) {
  const wishlist = Object.fromEntries(
    db.WISHLIST_FIELDS.map((key) => [key, String(body?.[key] ?? '').trim().slice(0, MAX_FIELD_LENGTH)]),
  );

  const before = await db.getWishlist(env.DB, player.id);
  const changed = !before || db.WISHLIST_FIELDS.some((key) => before[key] !== wishlist[key]);
  if (changed) {
    await db.putWishlist(env.DB, player.id, wishlist);
    await notifySanta(env, player, wishlist);
  }
  return {
    ok: true,
    myWishlist: publicWishlist(await db.getWishlist(env.DB, player.id)),
    badges: (await allBadges(env)).get(player.id) || [],
  };
}

// The Santa gets a hint only once they know their name; otherwise the hint
// arrives together with the name in the reminder message.
async function notifySanta(env, player, wishlist) {
  if (!hasAnyWish(wishlist)) return;
  const circle = await db.getCircle(env.DB);
  const santaId = circle && santaOf(circle, player.id);
  const santa = santaId && (await db.getMember(env.DB, santaId));
  if (santa?.revealed_at) await sendMessage(env, santa.tg_id, T.hint(player.name, wishlist));
}

export async function adminRows(env) {
  const circle = await getOrCreateCircle(env);
  const members = new Map((await db.allMembers(env.DB)).map((m) => [m.pid, m]));
  const wishlists = new Map((await db.allWishlists(env.DB)).map((w) => [w.pid, w]));
  const badges = await allBadges(env);
  return CONFIG.list.map((p) => {
    const member = members.get(p.id);
    return {
      ...publicPerson(p),
      username: p.username,
      startedAt: member?.started_at || null,
      revealedAt: member?.revealed_at || null,
      hasWishlist: hasAnyWish(wishlists.get(p.id)),
      recipient: publicPerson(CONFIG.byId.get(circle[p.id])),
      badges: badges.get(p.id) || [],
    };
  });
}

// ---------- Badges ----------

export async function allBadges(env) {
  const [members, wishlists, events] = await Promise.all([
    db.allMembers(env.DB),
    db.allWishlists(env.DB),
    db.allEvents(env.DB),
  ]);
  return computeBadges(CONFIG.ids, members, wishlists, events);
}

// The "Ми" section: everybody's title, facts and badges, without any gift pairs.
export async function hallOfFame(env) {
  const badges = await allBadges(env);
  return CONFIG.list.map((p) => ({
    ...publicPerson(p),
    title: p.title,
    facts: p.facts,
    badges: badges.get(p.id) || [],
  }));
}

export async function recordEvent(env, player, kind) {
  if (!Object.hasOwn(EVENTS, kind)) return null;
  await db.bumpEvent(env.DB, player.id, kind);
  return { badges: (await allBadges(env)).get(player.id) || [] };
}

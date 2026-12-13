// All D1 access. Tables are created on first use, so no separate migration step is needed.

export const WISHLIST_FIELDS = ['likes', 'dislikes', 'hobbies', 'size', 'other'];

let schemaReady = false;

export async function ensureSchema(DB) {
  if (schemaReady) return;
  await DB.batch([
    DB.prepare('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)'),
    DB.prepare(
      `CREATE TABLE IF NOT EXISTS members (
        pid TEXT PRIMARY KEY,
        tg_id INTEGER NOT NULL UNIQUE,
        started_at TEXT NOT NULL,
        revealed_at TEXT
      )`,
    ),
    DB.prepare(
      `CREATE TABLE IF NOT EXISTS wishlists (
        pid TEXT PRIMARY KEY,
        likes TEXT NOT NULL DEFAULT '',
        dislikes TEXT NOT NULL DEFAULT '',
        hobbies TEXT NOT NULL DEFAULT '',
        size TEXT NOT NULL DEFAULT '',
        other TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      )`,
    ),
    DB.prepare(
      `CREATE TABLE IF NOT EXISTS events (
        pid TEXT NOT NULL,
        kind TEXT NOT NULL,
        count INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (pid, kind)
      )`,
    ),
  ]);
  schemaReady = true;
}

const nowIso = () => new Date().toISOString();

export function getMember(DB, pid) {
  return DB.prepare('SELECT * FROM members WHERE pid = ?1').bind(pid).first();
}

export function memberByTgId(DB, tgId) {
  return DB.prepare('SELECT * FROM members WHERE tg_id = ?1').bind(tgId).first();
}

export async function allMembers(DB) {
  const { results } = await DB.prepare('SELECT * FROM members').all();
  return results;
}

// Ties a participant to a Telegram account on first contact. Returns true when
// the participant belongs to this Telegram id (now or from before).
export async function bindMember(DB, pid, tgId) {
  try {
    await DB.prepare('INSERT INTO members (pid, tg_id, started_at) VALUES (?1, ?2, ?3) ON CONFLICT(pid) DO NOTHING')
      .bind(pid, tgId, nowIso())
      .run();
  } catch {
    // This Telegram id is already tied to another participant.
  }
  const row = await getMember(DB, pid);
  return !!row && Number(row.tg_id) === Number(tgId);
}

// Returns true only for the very first reveal, so the reminder is sent once.
export async function markRevealed(DB, pid) {
  const result = await DB.prepare('UPDATE members SET revealed_at = ?1 WHERE pid = ?2 AND revealed_at IS NULL')
    .bind(nowIso(), pid)
    .run();
  return result.meta.changes === 1;
}

export async function getCircle(DB) {
  const row = await DB.prepare("SELECT value FROM kv WHERE key = 'circle'").first();
  return row ? JSON.parse(row.value) : null;
}

// First writer wins: if two people open the page at the same moment, both get the same circle.
export async function saveCircleOnce(DB, circle) {
  await DB.prepare("INSERT OR IGNORE INTO kv (key, value) VALUES ('circle', ?1)").bind(JSON.stringify(circle)).run();
  return getCircle(DB);
}

export async function getWishlist(DB, pid) {
  return DB.prepare('SELECT likes, dislikes, hobbies, size, other, updated_at FROM wishlists WHERE pid = ?1')
    .bind(pid)
    .first();
}

export async function allWishlists(DB) {
  const { results } = await DB.prepare('SELECT * FROM wishlists').all();
  return results;
}

export async function bumpEvent(DB, pid, kind) {
  await DB.prepare(
    `INSERT INTO events (pid, kind, count) VALUES (?1, ?2, 1)
     ON CONFLICT(pid, kind) DO UPDATE SET count = MIN(count + 1, 1000)`,
  )
    .bind(pid, kind)
    .run();
}

export async function allEvents(DB) {
  const { results } = await DB.prepare('SELECT pid, kind, count FROM events').all();
  return results;
}

export async function putWishlist(DB, pid, wishlist) {
  await DB.prepare(
    `INSERT INTO wishlists (pid, likes, dislikes, hobbies, size, other, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
     ON CONFLICT(pid) DO UPDATE SET
       likes = excluded.likes, dislikes = excluded.dislikes, hobbies = excluded.hobbies,
       size = excluded.size, other = excluded.other, updated_at = excluded.updated_at`,
  )
    .bind(pid, ...WISHLIST_FIELDS.map((f) => wishlist[f]), nowIso())
    .run();
}

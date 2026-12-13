// Badges, worked out from what is already stored: members, wishlists and event counters.

export const BADGES = [
  { id: 'fastest', emoji: '⚡', title: 'Найшвидший Санта', hint: 'Перше витягнуте ім’я' },
  { id: 'early', emoji: '🐦', title: 'Ранній птах', hint: 'Серед перших трьох у боті' },
  { id: 'anketa', emoji: '✍️', title: 'Анкета-ас', hint: 'Анкета заповнена повністю' },
  { id: 'oracle', emoji: '🔮', title: 'Віщун', hint: '10 прочитаних передбачень' },
  { id: 'patron', emoji: '💸', title: 'Меценат (майже)', hint: 'Натиснута кнопка «Задонатити»' },
  { id: 'sleigh', emoji: '🛷', title: 'Ловець саней', hint: 'Спіймані сани Санти' },
  { id: 'egg', emoji: '🐰', title: 'Шукач пасхалок', hint: 'Знайдена пасхалка' },
  { id: 'turtle', emoji: '🐢', title: 'Черепашка', hint: 'Останнє витягнуте ім’я' },
];

// Event kinds the Mini App may report, the badge each one unlocks and how many are needed.
export const EVENTS = {
  prediction: { badge: 'oracle', needed: 10 },
  donate: { badge: 'patron', needed: 1 },
  sleigh: { badge: 'sleigh', needed: 1 },
  egg: { badge: 'egg', needed: 1 },
};

const ANKETA_FIELDS = ['likes', 'dislikes', 'hobbies'];

export function computeBadges(ids, members, wishlists, events) {
  const result = new Map(ids.map((id) => [id, []]));
  const give = (pid, badge) => result.get(pid)?.push(badge);

  const revealed = members.filter((m) => m.revealed_at).sort((a, b) => a.revealed_at.localeCompare(b.revealed_at));
  if (revealed.length) give(revealed[0].pid, 'fastest');
  if (revealed.length === ids.length && ids.length > 1) give(revealed[revealed.length - 1].pid, 'turtle');

  [...members]
    .sort((a, b) => a.started_at.localeCompare(b.started_at))
    .slice(0, 3)
    .forEach((m) => give(m.pid, 'early'));

  for (const w of wishlists) {
    if (ANKETA_FIELDS.every((f) => String(w[f] || '').trim())) give(w.pid, 'anketa');
  }

  for (const e of events) {
    const rule = EVENTS[e.kind];
    if (rule && e.count >= rule.needed) give(e.pid, rule.badge);
  }

  // Keep the catalogue order
  for (const [pid, list] of result) result.set(pid, BADGES.map((b) => b.id).filter((id) => list.includes(id)));
  return result;
}

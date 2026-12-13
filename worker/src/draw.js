// Builds one closed gift circle: A → B → C → … → A.
// A single circle means nobody gifts themselves, nobody gifts "back" to their own Santa,
// and every name is drawn exactly once. Exclusions are forbidden in both directions.

export function makeCircle(ids, exclusions, random = secureRandom, maxTries = 50000) {
  if (ids.length < 3) throw new Error('A circle needs at least 3 participants');

  const banned = new Set();
  for (const [a, b] of exclusions) {
    banned.add(`${a}>${b}`);
    banned.add(`${b}>${a}`);
  }

  for (let attempt = 0; attempt < maxTries; attempt++) {
    const order = shuffle([...ids], random);
    if (order.every((giver, i) => !banned.has(`${giver}>${order[(i + 1) % order.length]}`))) {
      return Object.fromEntries(order.map((giver, i) => [giver, order[(i + 1) % order.length]]));
    }
  }
  throw new Error('No valid gift circle exists for these exclusions');
}

export function isValidCircle(circle, ids, exclusions) {
  const givers = Object.keys(circle);
  const receivers = new Set(Object.values(circle));
  if (givers.length !== ids.length || receivers.size !== ids.length) return false;
  if (!ids.every((id) => id in circle && receivers.has(id))) return false;
  const banned = new Set(exclusions.flatMap(([a, b]) => [`${a}>${b}`, `${b}>${a}`]));
  if (givers.some((g) => circle[g] === g || banned.has(`${g}>${circle[g]}`))) return false;
  // One single loop through everybody
  const seen = new Set();
  let walker = ids[0];
  for (let i = 0; i < ids.length; i++) {
    seen.add(walker);
    walker = circle[walker];
  }
  return walker === ids[0] && seen.size === ids.length;
}

function shuffle(items, random) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function secureRandom() {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return buffer[0] / 2 ** 32;
}

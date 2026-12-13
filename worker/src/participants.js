// Validates participants.json once and builds lookup tables.

export function buildConfig(raw) {
  const list = (raw.participants || []).map((p) => ({
    id: String(p.id || '').trim(),
    name: String(p.name || '').trim(),
    username: normalizeUsername(p.username),
    photo: p.photo ? String(p.photo).trim() : '',
  }));

  if (list.length < 3) throw new Error('participants.json: at least 3 participants are needed');

  const byId = new Map();
  const byUsername = new Map();
  for (const p of list) {
    if (!p.id || !p.name) throw new Error('participants.json: every participant needs an id and a name');
    if (byId.has(p.id)) throw new Error(`participants.json: duplicate id "${p.id}"`);
    if (!p.username) throw new Error(`participants.json: "${p.id}" has no username`);
    if (byUsername.has(p.username)) throw new Error(`participants.json: duplicate username "${p.username}"`);
    byId.set(p.id, p);
    byUsername.set(p.username, p);
  }

  const exclusions = (raw.exclusions || []).map((pair) => {
    const [a, b] = pair || [];
    if (!byId.has(a) || !byId.has(b)) throw new Error(`participants.json: unknown id in exclusion ${JSON.stringify(pair)}`);
    return [a, b];
  });

  if (!byId.has(raw.adminId)) throw new Error('participants.json: adminId must be one of the participant ids');

  return { list, ids: list.map((p) => p.id), byId, byUsername, exclusions, adminId: raw.adminId };
}

export function normalizeUsername(value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase();
}

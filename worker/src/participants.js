// Validates participants.json once and builds lookup tables.

export function buildConfig(raw) {
  const list = (raw.participants || []).map((p) => ({
    id: String(p.id || '').trim(),
    name: String(p.name || '').trim(),
    username: normalizeUsername(p.username),
    photo: p.photo ? String(p.photo).trim() : '',
    // Shown to everybody in the "Ми" section
    title: String(p.title || '').trim(),
    facts: (Array.isArray(p.facts) ? p.facts : [])
      .map((fact) => String(fact).trim())
      .filter(Boolean)
      .slice(0, 10),
  }));

  if (list.length < 3) throw new Error('participants.json: at least 3 participants are needed');

  const byId = new Map();
  const byUsername = new Map();
  for (const p of list) {
    if (!p.id || !p.name) throw new Error('participants.json: every participant needs an id and a name');
    if (p.id === DONATE_ID) throw new Error(`participants.json: "${DONATE_ID}" is reserved`);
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

  // Optional joke card "support a poor programmer": a photo and a Monobank jar link.
  const donateUrl = String(raw.donate?.url || '').trim();
  const donate = {
    url: /^https:\/\//.test(donateUrl) ? donateUrl : '',
    photo: String(raw.donate?.photo || 'donate.jpg').trim(),
  };

  return { list, ids: list.map((p) => p.id), byId, byUsername, exclusions, adminId: raw.adminId, donate };
}

export const DONATE_ID = 'donate';

// Photo files to try for an id: the configured name first, then common extensions.
export function photoCandidates(id, configured) {
  const names = configured ? [configured] : [];
  for (const ext of ['jpg', 'jpeg', 'png', 'webp']) names.push(`${id}.${ext}`);
  return [...new Set(names)];
}

export function normalizeUsername(value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase();
}

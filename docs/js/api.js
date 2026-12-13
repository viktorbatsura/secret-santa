// Talking to the Worker, plus photo loading.

const CFG = window.SANTA_CONFIG;
let initData = '';
const photoCache = new Map();

export function setInitData(value) {
  initData = value;
}

export async function api(path, options = {}) {
  const response = await fetch(CFG.apiUrl + path, {
    ...options,
    headers: {
      Authorization: 'tma ' + initData,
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

export function photoUrl(id) {
  if (!photoCache.has(id)) {
    photoCache.set(
      id,
      fetch(CFG.apiUrl + '/api/photo/' + encodeURIComponent(id), { headers: { Authorization: 'tma ' + initData } })
        .then((r) => (r.ok ? r.blob() : null))
        .then((blob) => (blob ? URL.createObjectURL(blob) : null))
        .catch(() => null),
    );
  }
  return photoCache.get(id);
}

// Shows the photo, or the first letter of the name while it loads or when there is none.
export async function applyAvatar(el, person) {
  el.dataset.pid = person.id;
  el.style.backgroundImage = '';
  el.textContent = String(person.name || '?').trim().charAt(0).toUpperCase();
  const url = await photoUrl(person.id);
  if (url && el.dataset.pid === person.id) {
    el.style.backgroundImage = `url("${url}")`;
    el.textContent = '';
  }
}

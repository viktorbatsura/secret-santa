// Address of the Cloudflare Worker. Replace after the first `npx wrangler deploy`.
window.SANTA_CONFIG = {
  apiUrl: location.hostname === 'localhost' ? 'http://localhost:8787' : 'https://secret-santa.santa-svoi.workers.dev',
  botUsername: 'santa_dlia_svoikh_bot',
};

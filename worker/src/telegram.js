// Thin wrapper around the Telegram Bot API.

export async function callTelegram(env, method, payload) {
  try {
    const response = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!result.ok) console.warn(`Telegram ${method} failed: ${result.description}`);
    return result;
  } catch (error) {
    console.warn(`Telegram ${method} failed: ${error.message}`);
    return { ok: false, description: error.message };
  }
}

export function sendMessage(env, chatId, html, replyMarkup) {
  return callTelegram(env, 'sendMessage', {
    chat_id: chatId,
    text: html,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
}

// Inline button that opens the Mini App (works in private chats).
export function openAppButton(env, text, tab) {
  const url = new URL(env.PAGE_URL);
  if (tab) url.searchParams.set('tab', tab);
  return { inline_keyboard: [[{ text, web_app: { url: url.toString() } }]] };
}

// Telegram bot commands (private chats only).
import { CONFIG } from './config.js';
import { identify, playerState, adminRows } from './game.js';
import { sendMessage, openAppButton } from './telegram.js';
import { T } from './texts.js';

export async function handleUpdate(env, update) {
  const message = update.message;
  if (!message?.from || message.chat?.type !== 'private') return;

  const chatId = message.chat.id;
  const player = await identify(env, message.from);
  if (!player) return sendMessage(env, chatId, T.notParticipant(!!message.from.username));

  const state = await playerState(env, player);

  switch (parseCommand(message.text)) {
    case 'start':
      return sendMessage(env, chatId, T.welcome(player.name, state.revealed), openAppButton(env, T.openButton));

    case 'gift':
      return state.revealed
        ? sendMessage(env, chatId, T.reminder(state.recipient.name, state.recipient.wishlist))
        : sendMessage(env, chatId, T.notRevealed, openAppButton(env, T.openButton));

    case 'anketa':
      return sendMessage(env, chatId, T.anketa, openAppButton(env, T.anketaButton, 'anketa'));

    case 'help':
      return sendMessage(env, chatId, T.help, openAppButton(env, T.openButton));

    case 'admin':
      if (player.id !== CONFIG.adminId) return sendMessage(env, chatId, T.unknown);
      return sendMessage(env, chatId, T.admin(await adminRows(env)), openAppButton(env, T.adminButton, 'admin'));

    default:
      return sendMessage(env, chatId, T.unknown);
  }
}

function parseCommand(text = '') {
  const match = /^\/([a-z_]+)(?:@\w+)?/i.exec(String(text).trim());
  return match ? match[1].toLowerCase() : '';
}

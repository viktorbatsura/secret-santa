// Every text the bot sends. Telegram HTML formatting; <tg-spoiler> hides text under "snowflakes".

export const WISHLIST_LABELS = {
  likes: '❤️ Що любить',
  dislikes: '🚫 Що точно не дарувати',
  hobbies: '🎯 Хобі',
  size: '👕 Розмір одягу',
  other: '✍️ Ще для Санти',
};

export function esc(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const spoiler = (value) => `<tg-spoiler>${esc(value)}</tg-spoiler>`;

export function hasAnyWish(wishlist) {
  return !!wishlist && Object.keys(WISHLIST_LABELS).some((key) => String(wishlist[key] || '').trim());
}

function wishlistBlock(wishlist) {
  if (!hasAnyWish(wishlist)) return 'Анкета поки порожня.';
  return Object.entries(WISHLIST_LABELS)
    .filter(([key]) => String(wishlist[key] || '').trim())
    .map(([key, label]) => `<b>${label}:</b> ${esc(wishlist[key])}`)
    .join('\n');
}

export const T = {
  openButton: '🎅 Відкрити Таємного Санту',
  anketaButton: '✍️ Заповнити анкету',
  adminButton: '🛠 Відкрити адмінку',

  welcome: (name, revealed) =>
    revealed
      ? `🎄 З поверненням, <b>${esc(name)}</b>!\n\n` +
        'Ім’я вже витягнуто.\n' +
        'Нагадати, кому ти даруєш подарунок, — /gift\n' +
        'Оновити свою анкету — /anketa'
      : `🎅 Привіт, <b>${esc(name)}</b>!\n\n` +
        'Це наш Таємний Санта 🎄\n' +
        'Натисни кнопку нижче й витягни ім’я людини, якій ти даруєш подарунок на Новий рік.\n\n' +
        'А ще заповни анкету — тоді твій Санта знатиме, що тобі подарувати 🎁',

  notParticipant: (hasUsername) =>
    hasUsername
      ? 'Вибач, тебе немає у списку учасників 🎅\n\nЯкщо це помилка — напиши організатору.'
      : 'Вибач, я не можу тебе впізнати 🎅\n\n' +
        'У твоєму Telegram немає імені користувача (юзернейму). ' +
        'Додай його в Налаштуваннях і натисни /start ще раз.',

  reminder: (recipientName, wishlist) =>
    '🎁 <b>Нагадування від Санти</b>\n\n' +
    `Ти даруєш подарунок:\n👉 ${spoiler(recipientName)}\n\n` +
    'Натисни на сніжинки, щоб побачити ім’я. Тільки нікому не показуй 🤫' +
    (hasAnyWish(wishlist) ? `\n\n💡 <b>Підказки з анкети:</b>\n${wishlistBlock(wishlist)}` : ''),

  hint: (recipientName, wishlist) =>
    '💡 <b>Підказка для Санти</b>\n\n' +
    `Кому даруєш: ${spoiler(recipientName)}\n` +
    'Анкету оновлено ✍️\n\n' +
    wishlistBlock(wishlist),

  notRevealed: '🎄 Ім’я ще не витягнуто.\n\nНатисни кнопку нижче, щоб дізнатися, кому ти даруєш подарунок.',

  anketa:
    '✍️ Розкажи Санті, що тобі подарувати: що любиш, чого точно не треба, хобі й розмір одягу.\n\n' +
    'Щойно збережеш анкету — твій Санта отримає підказку 💡',

  help:
    '🎅 <b>Як це працює</b>\n\n' +
    '1. Натисни «Відкрити Таємного Санту» й витягни ім’я.\n' +
    '2. Приготуй подарунок для цієї людини. Це таємниця! 🤫\n' +
    '3. Заповни анкету: що любиш, що не дарувати, хобі, розмір. Твій Санта отримає підказку.\n' +
    '4. Даруємо подарунки всі разом на Новий рік 🎄\n\n' +
    '/gift — кому я дарую подарунок\n' +
    '/anketa — моя анкета\n' +
    '/help — як це працює',

  unknown: 'Не розумію 🙃 Подивись /help',

  admin: (rows) => {
    const opened = rows.filter((r) => r.revealedAt).length;
    const lines = rows.map(
      (r) =>
        `${r.startedAt ? '👋' : '▫️'}${r.revealedAt ? '🎁' : '▫️'}${r.hasWishlist ? '✍️' : '▫️'} ` +
        `<b>${esc(r.name)}</b> → ${spoiler(r.recipient.name)}`,
    );
    return (
      '🛠 <b>Адмінка</b>\n\n' +
      lines.join('\n') +
      `\n\nІм’я відкрили: ${opened} з ${rows.length}\n\n` +
      '👋 у боті · 🎁 ім’я відкрито · ✍️ анкета заповнена'
    );
  },
};

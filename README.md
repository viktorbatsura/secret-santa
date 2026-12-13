# 🎅 Таємний Санта

Telegram-бот и Mini App для Тайного Санты в своей компании.

- **Бот** `@santa_dlia_svoikh_bot`: друзья жмут Start и получают кнопку «Відкрити Таємного Санту».
- **Страница** (папка `docs/`) лежит на GitHub Pages и открывается внутри Telegram.
- **Сервер** (папка `worker/`) работает на Cloudflare Worker с базой D1. Он проверяет, кто вошёл, проводит жеребьёвку, хранит анкеты и шлёт сообщения.

## Как устроено

```
Друг → бот → кнопка → страница (GitHub Pages)
                          │  подписанные данные Telegram
                          ▼
                 Cloudflare Worker ── D1 (круг, кто открыл, анкеты)
                          │
                          └── Telegram Bot API (напоминания, подсказки)
```

- **Вход:** Telegram подписывает данные пользователя, Worker проверяет подпись токеном бота. При первом входе юзернейм из `participants.json` навсегда привязывается к Telegram ID.
- **Жеребьёвка:** при первом вытягивании Worker один раз строит случайный замкнутый круг (А → Б → … → А). Никто не дарит себе, нет взаимных пар, каждое имя достаётся одному человеку, исключения действуют в обе стороны. Круг сохраняется навсегда.
- **Сообщения:** после вытягивания бот присылает имя под спойлером. Когда тот, кому дарят, заполняет анкету, его Санта получает подсказку.
- **Вытягивание:** игровой автомат на 3 прокрута (свой портрет, почти-попадание, джекпот «секретный слот»), затем карточка с инеем, которую стирают пальцем.
- **Развлечения:** снег (тап — снежный вихрь), гирлянда (лампочки лопаются), сани Санты пролетают по небу, обратный отсчёт до Нового года, предсказания, донат «на 100-й бензин», пасхалка (5 тапов по своей аватарке).
- **Значки:** считаются на сервере (`worker/src/badges.js`), вкладка «Значки» с «Залом слави».
- **Адмінка:** только для `adminId`. Команда `/admin` в боте или вкладка «Адмінка» на странице.
- **Приватность:** юзернеймы, исключения и фото не попадают в публичный репозиторий (`worker/participants.json` и `worker/photos/` в `.gitignore`). Фото отдаются только участникам, прошедшим проверку.

## Развёртывание

Понадобится **Node.js 22 или новее**: этого требует `wrangler`, инструмент Cloudflare. В папке `worker` лежит файл `.node-version` с версией 22. Если у тебя [fnm](https://github.com/Schniz/fnm) с `--use-on-cd`, он переключится на 22 сам, как только зайдёшь в папку. Один раз установи версию: `fnm install 22`.

Все команды выполняются в папке `worker`.

### 1. Участники и фото

1. В `worker/participants.json` замени `TODO_...` на юзернеймы друзей, без `@`.
2. Положи фото в `worker/photos/` с именем по id участника: `viktor`, `yana`, `valeriia`, `violetta`, `artem`, `dmytro`, `bohdan`. Расширение `.jpg`, `.jpeg`, `.png` или `.webp`. Лучше квадратные, до 1–2 МБ. Если фото нет, вместо него показывается первая буква имени.
3. Донат-карточка: фото `worker/photos/donate.jpg` (или `.jpeg`, `.png`, `.webp`). В `participants.json` в `donate.url` вставь ссылку на банку Monobank (`https://send.monobank.ua/jar/...`). Без ссылки кнопка работает как чистая шутка.

### 2. Cloudflare

```powershell
npm install
npx wrangler login
npx wrangler d1 create secret-santa
```

Скопируй `database_id` из вывода последней команды в `worker/wrangler.toml` вместо `PASTE_DATABASE_ID_HERE`. Затем:

```powershell
npx wrangler deploy
```

В конце `wrangler` напечатает адрес вида `https://secret-santa.<что-то>.workers.dev`. Запомни его.

### 3. Секреты

```powershell
npx wrangler secret put BOT_TOKEN
npx wrangler secret put WEBHOOK_SECRET
```

- `BOT_TOKEN`: токен от @BotFather.
- `WEBHOOK_SECRET`: придумай строку из латинских букв и цифр, 20 символов и больше. Она нужна, чтобы писать в бот от имени Telegram мог только сам Telegram.

### 4. Страница на GitHub Pages

1. В `docs/config.js` вставь адрес Worker вместо `https://secret-santa.PASTE_SUBDOMAIN.workers.dev`.
2. Залей изменения в ветку `main`.
3. На GitHub: **Settings → Pages → Build and deployment → Deploy from a branch → `main` / `/docs` → Save**.
4. Через минуту страница появится по адресу `https://viktorbatsura.github.io/secret-santa/`.

### 5. Подключить бота

Открой в браузере:

```
https://secret-santa.<что-то>.workers.dev/setup?secret=<твой WEBHOOK_SECRET>
```

В ответе должно быть `"webhook": "ok"`, `"menuButton": "ok"` и список из 7 участников с юзернеймами.

### 6. Проверка и запуск

1. Напиши боту `/start`: он поздоровается по имени. `/admin` покажет адмінку.
2. Попроси одного друга нажать Start и проверить.
3. Кинь в группу ссылку `https://t.me/santa_dlia_svoikh_bot`.

## Если что-то поменялось

- **Изменил `participants.json` или фото:** `npx wrangler deploy`.
- **Изменил страницу:** залей изменения в `main`, GitHub Pages обновится сам.
- **Нужно провести жеребьёвку заново** (только пока никто не видел имя!):

  ```powershell
  npx wrangler d1 execute secret-santa --remote --command "DELETE FROM kv WHERE key = 'circle'; UPDATE members SET revealed_at = NULL;"
  ```

- **Полный сброс после своей проверки** (новая жеребьёвка, анкеты, значки и счётчики с нуля; кто уже нажимал Start, остаётся привязан):

  ```powershell
  npx wrangler d1 execute secret-santa --remote --command "DELETE FROM kv WHERE key = 'circle'; UPDATE members SET revealed_at = NULL; DELETE FROM wishlists; DELETE FROM events;"
  ```

  Значки, которые ты уже видел, телефон помнит, поэтому всплывающего сообщения о них второй раз не будет. На подсчёт это не влияет.

- **Логи Worker:** `npx wrangler tail`.

## Тесты

```powershell
npm test
```

Тесты проверяют жеребьёвку (все правила на 3000 прогонах), проверку подписи Telegram и полный сценарий с подменённой базой и Telegram: бот, вытягивание, напоминание, анкета, подсказка, адмінка, чужие пользователи и фото.

## Структура

```
docs/                 страница Mini App (GitHub Pages)
  index.html, app.js, style.css
  config.js           адрес Worker
worker/               Cloudflare Worker
  src/index.js        маршруты: /telegram, /setup, /api/*
  src/bot.js          команды бота
  src/game.js         правила игры
  src/draw.js         построение круга
  src/auth.js         проверка подписи Telegram
  src/db.js           база D1
  src/texts.js        все тексты бота (украинский)
  participants.json   участники (не в Git)
  photos/             фото (не в Git)
```

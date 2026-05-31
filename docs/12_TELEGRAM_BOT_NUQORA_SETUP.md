# 12 - Создание Telegram-бота nuqora

## Цель

Создать Telegram-бота `nuqora`, подключить его к backend webhook проекта и проверить, что текстовые и голосовые сообщения доходят до сервиса.

Этот документ описывает текущий MVP-путь проекта:

```text
Telegram Bot -> POST /webhooks/telegram -> intake pipeline -> Postgres -> confirmation message
```

Актуальные правила Telegram Bot API проверены через Context7 по официальной документации Telegram Bot API. Важные требования:

- запросы к Bot API выполняются через `https://api.telegram.org/bot<TOKEN>/<METHOD>`;
- webhook должен указывать на публичный HTTPS URL;
- `setWebhook` поддерживает `allowed_updates`, `drop_pending_updates` и `secret_token`;
- после установки webhook нельзя параллельно использовать long polling через `getUpdates`;
- статус webhook проверяется через `getWebhookInfo`.

## 1. Подготовить доступы и URL

Нужно заранее иметь:

```text
- Telegram account с доступом к @BotFather
- backend, доступный по публичному HTTPS URL
- доступ к production secrets или локальному .env
- установленный pnpm
```

Для локального теста публичный URL можно получить через tunnel:

```bash
ngrok http 3000
```

или:

```bash
cloudflared tunnel --url http://localhost:3000
```

В проекте webhook endpoint уже зафиксирован:

```text
POST /webhooks/telegram
```

Итоговый webhook URL будет:

```text
https://<public-app-url>/webhooks/telegram
```

## 2. Создать бота через BotFather

В Telegram открой `@BotFather`.

Отправь:

```text
/newbot
```

BotFather попросит display name. Введи:

```text
nuqora
```

Затем BotFather попросит username. Username должен быть глобально свободен и заканчиваться на `bot`. Рекомендуемые варианты:

```text
nuqora_bot
nuqorabot
nuqora_app_bot
```

Если выбранный username занят, выбери ближайший свободный вариант и зафиксируй его в проектных заметках.

После создания BotFather выдаст token вида:

```text
1234567890:AA...
```

Сразу сохрани его как секрет:

```env
TELEGRAM_BOT_TOKEN=<token-from-botfather>
```

Нельзя:

```text
- коммитить token в git;
- вставлять token в issue, chat, docs или screenshots;
- логировать token в приложении.
```

Если token утёк, перевыпусти его через BotFather и обнови секреты окружения.

## 3. Настроить профиль бота

Через BotFather задай публичное описание.

Рекомендуемый short/about text:

```text
nuqora превращает сообщения и голосовые заметки в задачи, напоминания, расходы, доходы, идеи и списки.
```

Рекомендуемый description:

```text
Отправь nuqora любое сообщение или голосовую заметку. Бот сам разложит их на структурированные записи: задачи, напоминания, расходы, доходы, идеи, заметки, списки покупок и ссылки.
```

Для command menu сейчас добавляй только команды, которые уже поддержаны backend:

```text
delete_me - удалить мои данные
```

Не добавляй в command menu `/help`, `/settings`, `/entries` или Mini App команды до реализации соответствующих handler'ов.

Примечание: Telegram-кнопка Start всё равно может отправить `/start`. На текущем MVP-этапе отдельный `/start` handler не описан в этом документе, поэтому smoke-test лучше делать обычным текстовым сообщением.

Для Web App login через Telegram Login Widget привяжи production-домен к боту:

```text
/setdomain
@nuqora_bot
nuqora.app
```

Если username бота отличается, выбери фактический username. Домен указывается
без `https://` и без path.

## 4. Создать webhook secret

Сгенерируй отдельный secret для проверки Telegram webhook:

```bash
openssl rand -hex 32
```

Запиши значение в окружение:

```env
TELEGRAM_WEBHOOK_SECRET=<random-hex-secret>
```

Этот secret передаётся в Telegram `setWebhook.secret_token`. Telegram будет присылать его в header:

```text
x-telegram-bot-api-secret-token
```

Backend проекта проверяет этот header на каждом webhook request.

## 5. Заполнить env для проекта

Локально:

```bash
cp .env.example .env
```

Минимальный набор:

```env
OPENAI_API_KEY=
TELEGRAM_BOT_TOKEN=<token-from-botfather>
TELEGRAM_WEBHOOK_SECRET=<random-hex-secret>
TELEGRAM_ALLOWED_USER_IDS=<your-telegram-id>[,<tester-telegram-id>]
SESSION_SECRET=<long-random-session-secret>
DATABASE_URL=postgresql://nuqora:nuqora@localhost:5432/nuqora_dev?schema=public
APP_BASE_URL=http://localhost:3000
PUBLIC_APP_URL=https://<public-tunnel-or-domain>
DEFAULT_TIMEZONE=Europe/Amsterdam
DEFAULT_CURRENCY=EUR
```

`TELEGRAM_ALLOWED_USER_IDS` — beta safety gate. В production пустое значение
закрывает intake для всех Telegram users. Не-allowlisted users получают ответ:

```text
Nuqora beta пока доступна по приглашению.
```

Их сообщения не доходят до rate limit, quota, AI, transcription или DB persistence.

Для production заполни те же переменные в dashboard deploy provider. Не используй реальные значения в репозитории.

## 6. Поднять backend локально

Запусти инфраструктуру и приложение:

```bash
docker compose up -d
pnpm install
pnpm prisma:generate
pnpm prisma:migrate
pnpm dev
```

Проверь healthcheck:

```bash
curl http://localhost:3000/health
```

Ожидаемый ответ:

```json
{
  "service": "nuqora-api",
  "status": "ok"
}
```

Если запускаешь команды из shell, убедись, что env переменные реально экспортированы в этот shell. Один локальный вариант:

```bash
set -a
source .env
set +a
```

## 7. Установить webhook

Проект уже содержит script:

```bash
pnpm telegram:set-webhook
```

Скрипт собирает URL:

```text
PUBLIC_APP_URL + /webhooks/telegram
```

и вызывает Telegram `setWebhook` с параметрами:

```json
{
  "allowed_updates": ["message"],
  "drop_pending_updates": false,
  "secret_token": "<TELEGRAM_WEBHOOK_SECRET>",
  "url": "https://<public-app-url>/webhooks/telegram"
}
```

Для локального tunnel:

```bash
set -a
source .env
set +a
pnpm telegram:set-webhook
```

Для production:

```bash
PUBLIC_APP_URL=https://api.nuqora.example pnpm telegram:set-webhook
```

Если нужно сбросить накопленные старые updates при переключении окружения, временно установи:

```bash
TELEGRAM_DROP_PENDING_UPDATES=true pnpm telegram:set-webhook
```

Используй `drop_pending_updates=true` только когда допустимо потерять старые входящие сообщения.

## 8. Проверить webhook в Telegram

Проверить текущий webhook:

```bash
curl -sS "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getWebhookInfo"
```

В норме:

```text
ok = true
result.url = https://<public-app-url>/webhooks/telegram
result.pending_update_count = 0 или небольшое число
last_error_message отсутствует
```

Проверить самого бота:

```bash
curl -sS "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getMe"
```

В норме:

```text
ok = true
result.username = <выбранный bot username>
```

## 9. Smoke-test в Telegram

Открой созданного бота в Telegram и отправь обычное сообщение:

```text
Потратил 12 евро на кофе, завтра в 10 напомни позвонить врачу
```

Ожидаемый результат:

```text
- webhook отвечает Telegram быстро;
- backend сохраняет RawMessage;
- classifier создаёт несколько Entry;
- бот отвечает подтверждением вроде "Сохранил записей: 2.";
- ошибки не содержат token, raw private text или DATABASE_URL.
```

Для проверки голосового MVP отправь voice note или video note короче 120 секунд.
Текущий backend ограничивает:

```text
max voice/video note duration: 120 seconds
max voice/video note file size: 20 MB
```

Голосовой adapter скачивает voice/video note через Telegram `getFile`, передаёт
bytes в OpenAI transcription и сохраняет только transcript + metadata. Raw
audio/video не сохраняется в БД или на диск.

## 10. Production checklist

Перед включением production webhook проверь:

```text
[ ] TELEGRAM_BOT_TOKEN задан в production secrets
[ ] TELEGRAM_WEBHOOK_SECRET задан в production secrets
[ ] TELEGRAM_ALLOWED_USER_IDS содержит только текущих beta-тестеров
[ ] SESSION_SECRET задан длинным случайным значением
[ ] BotFather /setdomain указывает на production domain
[ ] PUBLIC_APP_URL начинается с https://
[ ] GET /health отвечает 200
[ ] POST /webhooks/telegram доступен из интернета
[ ] pnpm prisma:migrate:deploy выполняется на deploy
[ ] pnpm telegram:set-webhook выполнен после deploy
[ ] getWebhookInfo показывает production URL
[ ] logs redacted и не содержат private messages/secrets
[ ] /delete_me работает
```

## 11. Отключить или переключить webhook

Временно снять webhook:

```bash
curl -sS -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/deleteWebhook"
```

Снять webhook и удалить pending updates:

```bash
curl -sS -X POST \
  "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/deleteWebhook" \
  -H "content-type: application/json" \
  -d '{"drop_pending_updates":true}'
```

Переключить webhook на другой deploy:

```bash
PUBLIC_APP_URL=https://<new-api-domain> pnpm telegram:set-webhook
curl -sS "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getWebhookInfo"
```

## 12. Troubleshooting

### `PUBLIC_APP_URL must be an HTTPS URL`

`PUBLIC_APP_URL` задан как `http://...`. Telegram webhook должен использовать публичный HTTPS URL.

### `401 invalid telegram webhook secret`

Telegram присылает header, который не совпадает с `TELEGRAM_WEBHOOK_SECRET` на backend. Проверь, что:

```text
- production secret обновлён;
- pnpm telegram:set-webhook выполнен после обновления secret;
- нет разных secrets в local/prod shell.
```

### Webhook не получает сообщения

Проверь:

```text
- getWebhookInfo.result.url;
- getWebhookInfo.result.last_error_message;
- tunnel не уснул;
- deploy отвечает на /health;
- route /webhooks/telegram опубликован наружу;
- provider не блокирует POST requests.
```

### Бот отвечает несколько раз или создаёт дубли

Проверь idempotency:

```text
- update_id/message_id должны быть стабильными;
- база должна иметь уникальную защиту от повторного RawMessage;
- Telegram может повторять delivery, если webhook долго отвечает или падает.
```

### Нужно перевыпустить token

Через BotFather перевыпусти token, затем:

```text
1. обнови TELEGRAM_BOT_TOKEN в secrets;
2. redeploy backend/worker;
3. заново выполни pnpm telegram:set-webhook;
4. проверь getMe и getWebhookInfo.
```

## 13. Источники

- Telegram Bot API: https://core.telegram.org/bots/api
- BotFather: https://t.me/BotFather
- Локальная разработка проекта: `docs/04_LOCAL_DEVELOPMENT.md`
- Deployment проекта: `docs/05_DEPLOYMENT.md`
- Security & Privacy проекта: `docs/08_SECURITY_PRIVACY.md`

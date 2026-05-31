# 04 — Локальное развёртывание

## Цель

Поднять MVP локально так, чтобы можно было:

- принимать Telegram webhook через публичный HTTPS tunnel;
- обрабатывать текст и голос;
- сохранять записи в Postgres;
- смотреть Web App локально;
- проверять напоминания;
- работать с Codex в WebStorm.

## 1. Переменные окружения

```bash
cp .env.example .env
```

Заполни минимум:

```env
OPENAI_API_KEY=
TELEGRAM_BOT_TOKEN=
TELEGRAM_WEBHOOK_SECRET=
DATABASE_URL=postgresql://nuqora:nuqora@localhost:5432/nuqora_dev?schema=public
APP_BASE_URL=http://localhost:3000
PUBLIC_APP_URL=https://<your-tunnel-or-domain>
DEFAULT_TIMEZONE=Europe/Amsterdam
DEFAULT_CURRENCY=EUR
```

Не коммить `.env`.

## 2. Локальная инфраструктура

```bash
docker compose up -d
```

Проверка:

```bash
docker compose ps
```

Ожидается:

```text
postgres healthy/running
redis running, если используется queue/reminder worker
```

## 3. Установка зависимостей

```bash
pnpm install
```

Если проекта ещё нет, первая task card попросит Codex создать monorepo/scaffold.

## 4. Prisma

```bash
pnpm prisma:generate
pnpm prisma:migrate
```

Для просмотра БД:

```bash
pnpm prisma:studio
```

## 5. Запуск backend

```bash
pnpm dev
```

Endpoint'ы текущего MVP-этапа:

```text
GET  /health
POST /webhooks/telegram
```

Планируемые endpoint'ы следующих этапов:

```text
GET  /api/me
GET  /api/entries
GET  /api/finance/summary
```

Проверка:

```bash
curl http://localhost:3000/health
```

## 6. Telegram webhook локально

Telegram webhook требует публичный HTTPS URL.

Вариант ngrok:

```bash
ngrok http 3000
```

Вариант cloudflared:

```bash
cloudflared tunnel --url http://localhost:3000
```

Обнови `.env`:

```env
PUBLIC_APP_URL=https://<public-url>
```

Задать webhook:

```bash
pnpm telegram:set-webhook
```

Или вручную через script, который должен быть создан в задаче Telegram integration.

## 7. Web App локально

Текущий MVP использует веб-приложение. Запусти frontend на отдельном порту:

```bash
pnpm web:dev
```

По умолчанию frontend делает same-origin запросы в `/api/*`, а Vite dev server
проксирует `/api`, `/health` и `/webhooks/telegram` на backend
`http://localhost:3000`. Если API вынесен на другой origin, задай
`VITE_API_BASE_URL`.

Для работы только над версткой можно включить frontend-only mock режим:

```bash
pnpm app:dev
```

После этого `/app` открывается с фейковым пользователем и моковыми записями,
без Telegram auth и без запросов к backend. Режим работает только в Vite dev
mode и не должен использоваться в production.

Если нужно проверить frontend против реального backend/auth flow:

```bash
pnpm app:dev:real
```

Для внешней проверки можно поднять туннель на frontend:

```bash
ngrok http 5173
```

## 8. Reminder worker

В dev режиме можно запускать worker отдельно:

```bash
pnpm worker:dev
```

Или вместе с API, если MVP без очереди.

Минимальное поведение:

```text
каждую минуту искать due reminders
отправлять Telegram message
помечать deliveredAt
не отправлять повторно
```

## 9. grepai indexing во время разработки

```bash
./scripts/grepai-index.sh
```

Оставь процесс запущенным в отдельном терминале WebStorm.

## 10. Команды проверки

```bash
pnpm typecheck
pnpm test
pnpm lint
pnpm format:check
git status --short
git ls-files --others --exclude-standard
```

Если scripts пока нет, Codex должен добавить их в `package.json`.

## 11. Частые проблемы

### Порт dev server занят другим проектом

Проверь listener:

```bash
lsof -nP -iTCP:5173 -sTCP:LISTEN
```

Если на `localhost:5173` отвечает другой проект, останови его и запусти web с явной привязкой и strict port:

```bash
pnpm --filter @nuqora/web exec vite --host 127.0.0.1 --port 5173 --strictPort
```

Для проверки:

```bash
curl -sS http://localhost:5173/ | rg "<title>Nuqora</title>|/src/main.tsx"
```

### Sandbox блокирует install или dev server

В Codex sandbox могут падать сетевые команды с `ENOTFOUND registry.npmjs.org`, а локальные dev servers с `listen EPERM`. Это не ошибка проекта. Повтори команду с разрешением на сеть или local server sockets.

### Prisma Client не найден после пересборки node_modules

Если после `pnpm install` рантайм жалуется на `.prisma/client/default`, выполни:

```bash
pnpm prisma:generate
```

В API Prisma Client импортируется лениво: health endpoint и unit tests не требуют сгенерированного клиента, но реальный DB-backed webhook требует успешного `prisma generate` и доступного `DATABASE_URL`.

### Webhook не приходит

Проверь:

```text
- PUBLIC_APP_URL https, не http
- route /webhooks/telegram существует
- TELEGRAM_BOT_TOKEN корректный
- webhook secret совпадает
- tunnel не уснул
```

### Голос не распознаётся

Проверь:

```text
- Telegram file download работает
- file size limit
- OpenAI API key
- transcription model в env
- временные файлы удаляются после обработки
```

### Даты неправильные

Проверь:

```text
- user.timezone
- DEFAULT_TIMEZONE=Europe/Amsterdam
- parsing relative dates uses user timezone
- dueAt stored in UTC
- UI displays in user timezone
```

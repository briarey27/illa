# 13 — Public surface и auth roadmap

## Текущее production-состояние

```text
https://nuqora.app/
  -> сейчас отдаёт Web App shell

https://nuqora.app/api/*
  -> production dev-auth по telegramId отключён

https://nuqora.app/webhooks/telegram
  -> защищён Telegram secret token
  -> дополнительно ограничивается TELEGRAM_ALLOWED_USER_IDS

Telegram bot @nuqora_bot
  -> публично доступен в Telegram
  -> принимает только allowlisted Telegram user ids
```

## Сделано в beta safety срезе

```text
TELEGRAM_ALLOWED_USER_IDS
  -> comma/space separated list of numeric Telegram user ids
  -> в non-production пустое значение означает allow all
  -> в production пустое значение означает deny all

Webhook processing order
  -> validate Telegram secret token
  -> resolve message + Telegram user id
  -> reject non-allowlisted users
  -> only then rate limit, quota, AI/transcription, DB persistence
```

Ответ неразрешённому пользователю:

```text
Nuqora beta пока доступна по приглашению.
```

Неразрешённые пользователи не создают записи, не расходуют quota и не вызывают
AI/transcription.

## Что сделать на VM после deploy этого среза

Узнать свой Telegram user id. Если ты уже писал боту до allowlist, можно взять
его из production DB:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production exec postgres \
  psql -U nuqora -d nuqora -c 'select "telegramId", "createdAt" from users order by "createdAt" desc limit 10;'
```

В `.env.production` задать:

```env
TELEGRAM_ALLOWED_USER_IDS=<your-telegram-id>
```

Перезапустить API и worker:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build api worker
```

Проверить:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production logs -n 100 api
```

## Следующий auth срез

```text
/                      -> публичный landing
/app                   -> dashboard, требует session auth
/api/auth/telegram     -> verify Telegram signed auth payload
/api/auth/me           -> current authenticated user
/api/auth/logout       -> clear session cookie
/api/entries           -> без telegramId query, user берётся из session
/api/finance/summary   -> без telegramId query, user берётся из session
```

Session cookie:

```text
HttpOnly
Secure
SameSite=Lax
```

Telegram auth verification:

```text
Frontend получает Telegram login payload
Backend проверяет hash через TELEGRAM_BOT_TOKEN
Backend создаёт/находит User + AuthIdentity(provider=telegram)
Backend выдаёт session cookie
```

## После auth среза

```text
1. Перенести текущий dashboard UI под /app.
2. Сделать публичный лендинг на /.
3. Убрать production-зависимость web UI от telegramId query.
4. Добавить тесты на protected routes.
5. Обновить BotFather domain/login настройки для nuqora.app.
6. После этого подключать реальный OpenAI classifier/transcriber.
```

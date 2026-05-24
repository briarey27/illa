# 13 — Public surface и auth roadmap

## Текущее production-состояние

```text
https://nuqora.app/
  -> публичный landing

https://nuqora.app/app
  -> dashboard, требует Telegram session cookie

https://nuqora.app/api/auth/*
  -> Telegram login, current session, logout

https://nuqora.app/api/entries
https://nuqora.app/api/finance/summary
  -> в production берут пользователя из session cookie
  -> dev-auth по telegramId query отключён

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

## Сделано в web auth срезе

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
name: nuqora_session
HttpOnly
Secure
SameSite=Lax
Max-Age: 30 days
signed with SESSION_SECRET
```

Telegram auth verification:

```text
Frontend получает Telegram Login Widget payload
Backend проверяет hash через TELEGRAM_BOT_TOKEN
Backend отклоняет auth_date старше 24 часов
Backend создаёт/находит User + AuthIdentity(provider=telegram)
Backend выдаёт session cookie
```

## Что сделать на VM после deploy этого среза

Узнать свой Telegram user id. Если ты уже писал боту до allowlist, можно взять
его из production DB:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production exec postgres \
  psql -U nuqora -d nuqora -c 'select "telegramId", "createdAt" from users order by "createdAt" desc limit 10;'
```

В `.env.production` задать:

```env
SESSION_SECRET=<long-random-secret>
TELEGRAM_ALLOWED_USER_IDS=<your-telegram-id>
```

Если `SESSION_SECRET` ещё не задан, сгенерировать:

```bash
openssl rand -hex 32
```

В BotFather привязать домен для Telegram Login Widget:

```text
/setdomain
@nuqora_bot
nuqora.app
```

Перезапустить web, API и worker:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build web api worker
```

Проверить:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production logs -n 100 api
```

## Следующие шаги после web auth

```text
1. Прогнать VM smoke-test для /, /app, /api/auth/me и Telegram login.
2. Проверить, что /api/entries без cookie возвращает 401.
3. Оставить TELEGRAM_ALLOWED_USER_IDS включённым на beta-период.
4. Добавить privacy/legal текст на публичный landing.
5. Подключить OpenAI voice transcription.
6. Снять product feedback по качеству classifier categories/status/dates.
```

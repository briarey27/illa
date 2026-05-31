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

https://nuqora.app/api/intake
  -> создаёт записи из Web App text/audio input
  -> owner берётся из session cookie
  -> User.telegramId не обязателен для Web App-created записей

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
5. Снять product feedback по качеству classifier categories/status/dates.
```

## Идея следующего продуктового слоя: PWA без обязательного Telegram-входа

Цель: сохранить Telegram как самый простой вход, но добавить самостоятельный
web/PWA сценарий для пользователей, которым удобнее открыть Nuqora как обычное
приложение на телефоне.

```text
Telegram bot
  -> остаётся быстрым conversational input
  -> остаётся каналом напоминаний и коротких подтверждений

PWA / Web App
  -> устанавливается на home screen
  -> даёт быстрый текстовый ввод без Telegram
  -> даёт голосовой ввод через микрофон телефона, когда приложение открыто
  -> отправляет текст/аудио в тот же intake pipeline
  -> показывает review queue и последние записи сразу после ввода

Backend + Postgres
  -> остаются source of truth
  -> RawMessage.source различает telegram/app
  -> Entry, reminder, usage, quota и corrections не дублируются по каналам
```

Технический срез для PWA:

```text
1. Добавить PWA manifest, icons, theme/background colors и service worker.
2. Добавить app capture screen: text input + hold/tap-to-record voice input.
3. Добавить POST /api/intake для session-пользователя.
4. Для voice: принимать временный audio blob, транскрибировать, raw audio не хранить.
5. Переиспользовать classifier, validation, persistence, quota и usage logging.
6. Добавить feature detection для microphone/MediaRecorder и текстовый fallback.
```

Ограничения PWA:

```text
- microphone требует HTTPS, permission prompt и активное действие пользователя.
- PWA не должна рассчитывать на фоновую постоянную запись.
- iOS/Android отличаются по install UX, permissions и push behavior.
- Для reminders Telegram пока надёжнее как delivery channel.
- Нативное mobile app имеет смысл позже, если PWA упрётся в ограничения:
  background behavior, widgets, shortcuts, lock screen, App Store discovery.
```

## Варианты авторизации для PWA / standalone web

Текущая модель уже подходит для расширения:

```text
User
  -> стабильная внутренняя сущность пользователя

AuthIdentity
  -> provider: telegram/google/passkey/etc.
  -> providerUserId: stable id от провайдера

Session cookie
  -> nuqora_session остаётся единым web session механизмом
```

Правило для новых способов входа: каждый провайдер должен создавать или
линковать `AuthIdentity`, а не заводить отдельный тип пользователя.

### Вариант A — Telegram Login остаётся primary

```text
Плюсы:
- уже реализовано;
- идеально связывает web и bot;
- не нужен новый auth provider;
- удобно для beta allowlist.

Минусы:
- PWA формально не полностью независима от Telegram;
- часть пользователей не хочет логиниться через Telegram;
- Telegram Login Widget может быть лишним шагом для app-first UX.
```

Использовать как default до появления второго стабильного провайдера.

### Вариант B — Google Sign-In как первый независимый provider

```text
Плюсы:
- не нужен email delivery сервис;
- быстрый UX на Android и в Chrome;
- знакомый способ входа для большинства пользователей;
- backend может проверить Google ID token и выдать обычную nuqora_session.

Минусы:
- нужна настройка Google OAuth client/consent screen;
- на iOS UX может быть менее нативным, чем passkey;
- пользователь с Telegram и Google должен явно линковать аккаунты,
  иначе можно создать две отдельные учётки.
```

Рекомендуемый MVP-подход:

```text
POST /api/auth/google
  -> принимает Google ID token по HTTPS
  -> проверяет signature, aud, iss, exp
  -> берёт providerUserId из sub
  -> создаёт/находит AuthIdentity(provider=google, providerUserId=sub)
  -> если пользователь уже в Telegram session, линкует Google к текущему User
  -> иначе создаёт/находит User и выдаёт nuqora_session
```

Не использовать plain Google user id с клиента. Backend должен доверять только
проверенному ID token.

Текущий implementation также добавляет управление связками в Settings:

```text
DELETE /api/auth/identities/:provider
  -> требует nuqora_session
  -> удаляет AuthIdentity текущего User по provider
  -> запрещает удалить последний оставшийся способ входа
  -> возвращает обновлённые user + authIdentities
```

## Сделано в web/app intake срезе

```text
POST /api/intake
  -> требует nuqora_session
  -> принимает inputType=text + text
  -> принимает inputType=voice + audioBase64 + mimeType + durationSec
  -> для voice применяет лимит 120 секунд / 20 MB
  -> транскрибирует временный audio blob через OpenAI
  -> переиспользует classifier + RawMessage/Entry persistence
  -> сохраняет RawMessage.source=app
  -> не сохраняет raw audio
```

В Web App добавлен compact composer:

```text
textarea -> POST /api/intake inputType=text
Record/Stop -> MediaRecorder -> POST /api/intake inputType=voice
после успешного ввода dashboard перечитывает entries/finance summary
```

Последствие для модели пользователя:

```text
User.telegramId остаётся nullable.
Telegram-created intake продолжает создавать/поддерживать AuthIdentity(provider=telegram).
Web-created intake использует session userId и не требует Telegram identity.
```

UI должен показывать текущий способ сессии и не предлагать unlink там, где это
оставит пользователя без доступного способа входа. На текущем этапе unlink
экспонируется для Google; Telegram остаётся основным bot/link каналом.

### Вариант C — Passkeys / WebAuthn как passwordless вход

```text
Плюсы:
- не нужен email provider;
- хорошо подходит для PWA и mobile-first UX;
- нет паролей и одноразовых кодов;
- может работать через Face ID / Touch ID / device unlock.

Минусы:
- сложнее реализация и тестирование;
- нужен UX для регистрации, восстановления и добавления второго устройства;
- для первого входа всё равно нужен bootstrap: Telegram или Google.
```

Рекомендуемая роль: не первый независимый provider, а второй шаг после Telegram
или Google. Например: пользователь вошёл через Telegram/Google, затем включает
passkey для быстрого повторного входа в PWA.

### Вариант D — Email magic link / one-time code позже

```text
Плюсы:
- универсальный способ входа;
- не зависит от Google/Telegram;
- удобно для будущих public users.

Минусы:
- сейчас нет email service;
- нужны deliverability, rate limits, abuse protection, шаблоны писем;
- добавляет privacy/security поверхность.
```

Не брать в ближайший срез, пока нет выбранного email provider.

### Вариант E — Device-local quick unlock только поверх session

```text
Плюсы:
- упрощает повторное открытие PWA;
- можно сделать после обычного login;
- не требует внешнего provider.

Минусы:
- это не самостоятельная авторизация;
- при потере/очистке session пользователь должен снова войти через provider.
```

Использовать только как UX-ускоритель, не как замену auth.

## Рекомендованная последовательность auth

```text
1. Оставить Telegram Login primary.
2. Добавить Google Sign-In как первый независимый provider.
3. Добавить account linking:
   - logged-in Telegram user can connect Google;
   - logged-in Google user can connect Telegram bot.
4. После стабилизации добавить passkeys для быстрого повторного входа.
5. Email magic link отложить до появления email service и public launch нужды.
```

Главный риск следующего среза: accidental duplicate users. Перед публичным PWA
нужно явно решить linking UX:

```text
Если пользователь уже пользуется ботом:
  -> предложить войти через Telegram и подключить Google.

Если пользователь впервые пришёл через Google:
  -> создать User + PERSONAL Workspace.
  -> позже предложить подключить Telegram для reminders.

Если Google email совпадает с чем-то в профиле:
  -> не auto-merge по email без подтверждения.
  -> email может быть не authoritative для всех Google accounts.
```

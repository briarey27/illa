# 01 — Workflow разработки в Codex

## Цель workflow

Свести разработку MVP к серии небольших задач, которые Codex может делать последовательно и проверяемо.

Главное правило: **Codex не должен “угадывать архитектуру”**. Он должен читать документы, искать код через grepai, брать актуальную документацию через Context7 и затем вносить PR-sized изменения.

## Общий порядок работы

```text
0. Открыть проект в WebStorm.
1. Проверить локальные инструменты.
2. Запустить Postgres/Redis через Docker.
3. Запустить grepai indexing daemon.
4. Подключить MCP servers: Context7, grepai, опционально WebStorm MCP.
5. Запустить Codex в WebStorm или Codex CLI.
6. Отправить prompts/00_master-start.prompt.md.
7. Выполнять task cards из docs/06_CODEX_TASK_CARDS.md по одному.
8. После каждой задачи запускать проверки.
9. Фиксировать результат в git.
10. Перед деплоем пройти docs/09_QA_CHECKLIST.md.
```

## Проверка инструментов

```bash
./scripts/verify-local-tools.sh
```

Минимально нужны:

```text
node
pnpm
docker
git
codex
grepai
ollama или совместимый local llama runtime
npx/ctx7 для Context7
```

## Как ставить задачу Codex

Каждый prompt должен содержать:

```text
Контекст:
- что строим
- какой кусок MVP

Перед работой:
- прочитай AGENTS.md
- проверь grepai_index_status
- используй Context7 для актуальной документации

Задача:
- конкретный результат

Ограничения:
- не менять стек
- не логировать секреты
- не расширять scope

Acceptance criteria:
- какие файлы/эндпоинты/тесты должны появиться

Проверка:
- pnpm typecheck
- pnpm test
- pnpm lint
```

## Когда использовать Context7

Используй Context7 перед написанием или изменением кода, который зависит от актуальных API:

```text
OpenAI SDK / Responses / Structured Outputs / Audio transcription
Telegram Bot API / WebApp initData validation
Fastify routes/hooks/plugins
Prisma migrations/client
Next.js/React/Vite details
Zod schema syntax
Deployment provider config
```

Пример формулировки в Codex:

```text
Перед реализацией проверь через Context7 актуальную документацию Fastify, Prisma и Telegram Bot API. Не используй устаревшие API.
```

## Когда использовать grepai

Используй grepai, когда надо найти код по смыслу:

```bash
grepai search "telegram webhook handler" --json --compact
grepai search "where entries are persisted" --json --compact
grepai trace callers "classifyMessage" --json --compact
```

Не надо использовать grepai для точного поиска строки `TELEGRAM_BOT_TOKEN`; для этого достаточно `rg`.

## Правило маленьких шагов

Одна задача Codex = один логический PR:

```text
Хорошо:
- добавить Telegram webhook route
- добавить Prisma schema + migration
- добавить classifier contract + tests

Плохо:
- построить весь backend, frontend, деплой и платежи одним prompt
```

## После каждой задачи

Codex должен вернуть:

```text
1. Что изменено.
2. Затронутые файлы.
3. Как проверить.
4. Риски/что осталось.
```

Разработчик должен выполнить:

```bash
pnpm typecheck
pnpm test
pnpm lint
git diff --stat
git diff
git status --short
git ls-files --others --exclude-standard
```

Codex обязан в конце каждой задачи проверить git-состояние. Все новые файлы, относящиеся к задаче, должны быть добавлены в git index. Если остаются untracked files, Codex должен перечислить их в ответе и объяснить, почему они не добавлены.

## Рабочий цикл с git

```bash
git checkout -b feature/<task-name>
# Codex делает изменения
pnpm typecheck && pnpm test && pnpm lint
git status --short
git add .
git status --short
git commit -m "feat: <short task result>"
```

## Что делать, если Codex застрял

1. Попросить его вывести список прочитанных файлов.
2. Попросить его сделать grepai search по нужной области.
3. Сузить задачу до одного файла/эндпоинта.
4. Попросить сначала написать план патча, затем применить.
5. Если Context7 недоступен, явно дать ссылку/локальную выдержку из docs.

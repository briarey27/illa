Выполни Task 01 из docs/06_CODEX_TASK_CARDS.md.

Перед работой:

- прочитай AGENTS.md;
- проверь текущую структуру проекта;
- используй grepai, если в проекте уже есть код;
- используй Context7 для актуальных details выбранного stack.

Цель:

Создать минимальный TypeScript scaffold для Nuqora MVP.

Ограничения:

- не добавляй auth, payments, complex queues;
- не добавляй лишние зависимости;
- backend: Fastify;
- DB: Prisma/Postgres;
- frontend: минимальный Web/Mini App scaffold.

Acceptance criteria из Task 01.

После изменений запусти:

```bash
pnpm typecheck
pnpm test
pnpm lint
git status --short
git ls-files --others --exclude-standard
```

Добавь созданные файлы в git index, если они относятся к scaffold. Верни: что изменено, файлы, как проверить, git status, риски.

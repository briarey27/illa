# 10 — Prompting guide для Codex

## Универсальный стартовый prompt

Используй:

```text
Прочитай AGENTS.md и docs/01_CODEX_WORKFLOW.md. Проверь MCP через /mcp, если доступно. Проверь grepai index status. Для актуальных API используй Context7. Затем выполни <TASK>. Не расширяй scope. После изменений запусти pnpm typecheck/test/lint и верни: что изменено, файлы, как проверить, риски.
```

## Prompt для поиска кода

```text
Найди через grepai, где в проекте обрабатываются Telegram webhook, сохраняются RawMessage/Entry и вызывается classifier. Не меняй код. Верни карту файлов и краткое описание потока данных.
```

## Prompt для реализации

```text
Выполни Task XX из docs/06_CODEX_TASK_CARDS.md. Перед кодом найди существующие файлы через grepai. Для библиотечных/API деталей используй Context7. Делай минимальный патч. Не меняй стек и не добавляй лишние зависимости без необходимости.
```

## Prompt для review

```text
Проведи review последних изменений. Проверь соответствие AGENTS.md, privacy rules, type safety, tests, idempotency, timezone handling. Используй grepai для поиска связанных участков. Верни список проблем по severity и предложи минимальные исправления.
```

## Prompt для исправления ошибки

```text
Ошибка: <paste error>. Найди причину. Сначала объясни гипотезы и какие файлы проверишь. Используй grepai. Если ошибка связана с library API, используй Context7. Затем предложи минимальный fix и примени его.
```

## Prompt для деплоя

```text
Подготовь production deploy по docs/05_DEPLOYMENT.md. Не добавляй реальные секреты. Создай/обнови deploy config, scripts для migration deploy и Telegram webhook setup. Проверь, что /health есть и production start command не использует migrate dev.
```

## Чего избегать

Плохой prompt:

```text
Сделай всё приложение полностью.
```

Хороший prompt:

```text
Выполни Task 04: Telegram webhook text intake. Acceptance criteria из docs/06_CODEX_TASK_CARDS.md. Не трогай frontend и voice intake.
```

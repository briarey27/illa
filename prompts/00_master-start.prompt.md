Ты работаешь в репозитории Nuqora MVP.

Сначала прочитай:

- AGENTS.md
- README.md
- docs/01_CODEX_WORKFLOW.md
- docs/03_MCP_CONTEXT7_GREPAI_SETUP.md
- docs/06_CODEX_TASK_CARDS.md
- docs/07_ARCHITECTURE.md

Проверь MCP servers через `/mcp`, если доступно. Должны быть Context7 и grepai. Если MCP недоступен, используй fallback CLI:

```bash
grepai status --no-ui
grepai search "project architecture entry intake" --json --compact
```

Задача:

1. Оцени текущее состояние репозитория.
2. Проверь, какие файлы/модули уже есть.
3. Составь краткий план ближайших 3 task cards.
4. Ничего не меняй без явной необходимости.

Формат ответа:

```text
1. Что найдено.
2. Что отсутствует.
3. MCP/grepai статус.
4. Рекомендуемые следующие 3 задачи.
5. Git status: tracked/staged/untracked.
6. Риски.
```

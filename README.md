# Nuqora MVP — Codex/WebStorm Development Pack

Этот набор файлов можно скопировать в корень репозитория проекта **Nuqora**.

Цель: дать Codex понятную пошаговую документацию для разработки MVP:

- Telegram Bot как основной вход для текста и голосовых.
- Telegram Mini App / Web App как интерфейс просмотра базы, таблиц, отчётов и правок.
- Backend API + Postgres как source of truth.
- OpenAI для транскрибации и structured parsing.
- Context7 для актуальной документации библиотек/API.
- grepai + локальный llama/Ollama runtime для семантического поиска по коду.
- WebStorm как основная IDE.
## Что читать в первую очередь

```text
1. docs/01_CODEX_WORKFLOW.md
2. docs/02_WEBSTORM_SETUP.md
3. docs/03_MCP_CONTEXT7_GREPAI_SETUP.md
4. docs/04_LOCAL_DEVELOPMENT.md
5. docs/05_DEPLOYMENT.md
6. docs/06_CODEX_TASK_CARDS.md
```

## Быстрый старт для разработчика

```bash
# 1. Проверить инструменты
./scripts/verify-local-tools.sh

# 2. Поднять локальную инфраструктуру
cp .env.example .env
docker compose up -d

# 3. Инициализировать grepai индекс
./scripts/grepai-index.sh

# 4. Открыть проект в WebStorm
# 5. Подключить MCP servers по docs/03_MCP_CONTEXT7_GREPAI_SETUP.md
# 6. В Codex отправить prompt:
cat prompts/00_master-start.prompt.md
```

## Основная идея архитектуры

```text
Telegram Bot = быстрый ввод, подтверждения, напоминания, короткие команды.
Mini App/Web App = таблицы, фильтры, фин-отчёты, inbox/review, редактирование.
Backend + Postgres = единая база и source of truth.
AI Parser = одно сообщение превращает в одну или несколько строгих сущностей.
```

## MVP-границы

В MVP входит:

- текстовые Telegram-сообщения;
- голосовые Telegram-сообщения;
- классификация в task, reminder, expense, income, note, idea, watchlist, shopping_item, link;
- watchlist в MVP покрывает контент и места "на потом": книги, статьи, фильмы, сериалы, видео, подкасты, рестораны и музеи;
- подтверждение результата в Telegram;
- напоминания;
- Mini App/Web App с Today, All Entries, Finance, Entry Detail, Settings;
- базовый экспорт CSV;
- удаление данных пользователя.

В MVP не входит:

- нативное мобильное приложение;
- банковские интеграции;
- командная работа;
- сложный knowledge graph;
- автоматический импорт почты/календаря;
- бесконечный чат с длинной историей.

## Правило разработки

Каждая задача для Codex должна иметь:

```text
1. Цель.
2. Файлы, которые нужно прочитать.
3. Ограничения.
4. Acceptance criteria.
5. Команды проверки.
```

Готовые task cards лежат в `docs/06_CODEX_TASK_CARDS.md`.

# Easy — меню

[![CI and Pages](https://github.com/Gamma913/easy-menu/actions/workflows/pages.yml/badge.svg)](https://github.com/Gamma913/easy-menu/actions/workflows/pages.yml)

[Открыть сайт](https://gamma913.github.io/easy-menu/) · [Сборки и публикации](https://github.com/Gamma913/easy-menu/actions/workflows/pages.yml)

Проект публикует только основной сайт. Дополнительные версии удалены.
Меню хранится в `src/data/menu.json`, контакты и часы работы в `src/data/site.json`.

## Структура

```text
src/
  data/                 # Меню и настройки сайта
  menu/
    page.html           # Шаблон основного сайта
    render.mjs          # Карточки, категории и сборка разметки
  html.mjs              # Экранирование HTML
styles/menu.css         # Оформление
scripts/
  build.mjs             # Сборка статического сайта
  menu.js               # Поиск, фильтры, заглушки фотографий
img/                    # Фотографии блюд
index.html              # Готовая страница, хранится в Git
tests/                  # Проверки сборки и разметки
dist/                   # Артефакт публикации, не хранится в Git
.github/workflows/      # CI/CD
```

## Локальная работа

Node.js 24 (`nvm use`). Сторонних npm-зависимостей нет, установка пакетов не нужна.

```sh
npm run build
npm test
npm run check
python3 -m http.server 8000
```

Откройте `http://localhost:8000/`. После изменения исходников или фотографий
запускайте сборку и коммитьте обновлённый `index.html`. Сборка создаёт `dist/`
только со страницей, стилями, скриптом и фотографиями. Устаревшие версии не публикуются.
`.nojekyll` сохраняет обычную статическую главную страницу при публикации из ветки.

## CI/CD

Workflow `.github/workflows/pages.yml` запускается на push, pull request и вручную.
**Test and build** выполняет тесты, проверку актуальности HTML и сборку.
После успешных проверок из `main` запускается **Deploy to GitHub Pages**.
Pull request не публикуется на основной сайт.
Dependabot еженедельно предлагает обновления GitHub Actions.

Для изменений создавайте ветку `codex/...`, запускайте локальные проверки,
отправляйте pull request в `main`. После merge сайт обновится автоматически.
Откат через revert также запускает новую публикацию.

Владелец репозитория может выбрать **GitHub Actions** в
[Settings → Pages](https://github.com/Gamma913/easy-menu/settings/pages)
и включить защиту `main` с обязательной проверкой **Test and build**.
Workflow не изменяет настройки защиты ветки.

## Изменение меню

Категория содержит `id` (постоянный якорь), `name` и массив `items`.
Каждое блюдо содержит `name` и `image`, например `img/16.jpg`.
Чтобы добавить фото, положите файл в `img/` и выполните `npm run build`.
Для отсутствующих или не загрузившихся фотографий предусмотрены заглушки.

Все блюда присутствуют в HTML и доступны без JavaScript. Скрипт добавляет
поиск, фильтры категорий и обработку ошибок загрузки фотографий.

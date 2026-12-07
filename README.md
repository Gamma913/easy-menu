# Easy — меню

[![CI and Pages](https://github.com/Gamma913/easy-menu/actions/workflows/pages.yml/badge.svg)](https://github.com/Gamma913/easy-menu/actions/workflows/pages.yml)

[Сайт](https://gamma913.github.io/easy-menu/) · [Сборки и публикации](https://github.com/Gamma913/easy-menu/actions/workflows/pages.yml)

Основной сайт использует вторую версию оформления.
Старое меню сохранено по ссылке **[Easy_menu.html](https://gamma913.github.io/easy-menu/Easy_menu.html)**.
Адрес **[/2/](https://gamma913.github.io/easy-menu/2/)** также остаётся рабочим.
Обе версии используют общее меню
из `src/data/menu.json`; сборка и CI публикуют их вместе.

Новая версия: шаблон и компоненты в `src/v2/`, стили в `styles/v2.css`,
поиск и категории в `scripts/menu-v2.js`, готовые страницы в `index.html` и `2/index.html`.
После изменения исходников или добавления фотографий запускайте `npm run build`
и коммитьте готовые `index.html`, `Easy_menu.html` и `2/index.html`.
Без JavaScript весь каталог остаётся доступным.

Корневой `index.html` показывает вторую версию меню, а `.nojekyll`
отключает обработку Jekyll. Это также сохраняет правильную главную страницу,
пока в настройках Pages ещё включена публикация из ветки. README остаётся
документацией репозитория и не используется как главная страница сайта.

Статический сайт меню. Данные, шаблон, компоненты, стили и поведение
разделены; сборка работает на Node.js 20+ без сторонних зависимостей.

## Структура

```text
src/
  data/
    menu.json          # Категории, блюда и пути к фотографиям
    site.json          # Название, контакты, время работы и подписи
  components/
    menu.mjs           # Карточки, разделы и навигация
  templates/
    page.html          # Каркас страницы
  html.mjs             # Экранирование HTML
  render-page.mjs      # Объединение данных и шаблона
styles/menu.css        # Оформление сайта
scripts/
  build.mjs            # Генерация готовой страницы
  image-fallback.js    # Заглушки при ошибке загрузки фото
img/                   # Фотографии блюд
tests/                 # Проверки сборки и поведения
index.html             # Основное меню (вторая версия)
2/index.html           # Вторая версия по прежнему адресу
Easy_menu.html         # Старая версия, сохранённая отдельно
dist/                  # Готовый сайт для Pages, не хранится в Git
.github/workflows/     # Проверки и автоматическая публикация
```

## Работа с проектом

Используйте Node.js 24 (`nvm use`, если установлен nvm). Установка npm-пакетов
не требуется: у проекта нет сторонних зависимостей.

1. Измените данные в `src/data/`, оформление в `styles/v2.css`
   или разметку в `src/v2/`. Файлы `src/templates/page.html` и `styles/menu.css`
   относятся к старой версии.
2. Выполните `npm run build` после изменения данных, шаблона или компонентов.
3. Откройте `index.html` в браузере.

Для просмотра через локальный сервер можно выполнить `python3 -m http.server 8000`
и открыть `http://localhost:8000/`.

Проверки:

```sh
npm test
npm run check
```

`check` проверяет, что готовый HTML соответствует исходникам. Коммитите
обновлённый `Easy_menu.html` вместе с исходниками. Сборка также создаёт `dist/`
с главной страницей `index.html`, копией `Easy_menu.html`, стилями, скриптом
заглушек и фотографиями. В публикацию попадает только `dist/`.

## CI/CD и GitHub Pages

Workflow `.github/workflows/pages.yml` запускается на push в любую ветку,
на pull request и вручную через Actions → CI and Pages → Run workflow.

- **Test and build**: тесты, проверка актуальности HTML, сборка сайта.
- **Deploy to GitHub Pages**: публикация после успешных проверок только из `main`.
  Pull request никогда не публикуется на основной сайт.
- Dependabot еженедельно предлагает обновления GitHub Actions через pull request.

Однократная настройка владельцем или администратором репозитория:

1. Открыть [Settings → Pages](https://github.com/Gamma913/easy-menu/settings/pages).
2. Очистить **Custom domain**, если там осталось `easy_menu.html` — это имя
   файла, случайно записанное как домен.
3. В **Build and deployment → Source** выбрать **GitHub Actions**.
4. Запустить workflow вручную или отправить следующий коммит в `main`.

Настоящий пользовательский домен можно подключить позднее через настройки Pages.
Для текущего адреса `github.io` файл `CNAME` не нужен.

Обычная работа над изменениями:

```sh
git switch -c codex/update-menu
# Измените меню, фотографии, стили или шаблон.
npm run build
npm test
npm run check
git add .
git commit -m "Update menu"
git push -u origin codex/update-menu
```

Откройте pull request в `main`, дождитесь успешного **Test and build** и выполните
merge. После merge сайт обновится автоматически; ссылку и результат публикации
можно посмотреть в Actions. Предыдущую версию можно вернуть через revert коммита:
он также запустит проверки и новую публикацию.

При необходимости администратор может включить защиту `main`: требовать pull request
и успешный **Test and build** перед merge. Защита ветки не включается самим workflow.

Настройка публикации основана на [документации GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

## Изменение меню

Категория в `menu.json` содержит `id` (постоянный якорь для ссылок), `name`,
`emoji`, `color` (HEX-цвет) и массив `items`. Каждое блюдо содержит `name`
и `image` — путь от корня сайта, например `img/16.jpg`.

Чтобы добавить блюдо, добавьте его в `items` нужной категории и положите
фотографию в `img/`. Навигация и карточки генерируются из одних данных.
Если фотография недоступна, появится заглушка. Сейчас в репозитории есть
фотографии `1.jpg`–`15.jpg`, остальные блюда используют заглушки.

В браузере нет генерации меню: все блюда сразу присутствуют в HTML.
JavaScript отвечает только за заглушки фотографий.

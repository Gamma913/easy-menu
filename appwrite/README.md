# Перенос Easy Menu в Appwrite

1. Создайте проект Appwrite Cloud и зарегистрируйте веб-платформу
   `gamma913.github.io`. Создайте команду `menu-admins`, базу `easy-menu`
   и bucket `menu-photos` с лимитом 5 МБ и форматами JPG, PNG, WebP.
   Команде нужны права на чтение и изменение таблиц, а также на загрузку,
   замену и удаление файлов. Фотографии доступны публично по ссылке.
2. В базе создайте таблицы `categories` и `dishes` с включённым Row Security.
   В `categories` нужны `name` и `slug` (строки до 100 символов), `sort_order` (целое)
   и `is_visible` (булево). В `dishes` нужны `category_id` (строка до 100),
   `name` (строка до 160), `sort_order` (целое) и `is_visible` (булево).
   Необязательные поля: `description` (строка до 2000), `image_path`
   (строка до 100), `price_kopecks` (целое), `archived_at` (дата и время).
   Публичное чтение включайте только для отдельных видимых строк.
3. В Supabase SQL Editor выгрузите рабочий каталог вместе со скрытыми блюдами
   и корзиной. Запишите значение `catalogue` в отдельный JSON-файл вне репозитория.

```sql
select jsonb_build_object(
  'categories', (select coalesce(jsonb_agg(c), '[]'::jsonb) from public.categories c),
  'dishes', (select coalesce(jsonb_agg(d), '[]'::jsonb) from public.dishes d)
) as catalogue;
```

4. Импортируйте каталог с временным серверным ключом Appwrite, которому
   разрешено читать и записывать строки и файлы. Установите ключ в переменную
   окружения `EASY_MENU_APPWRITE_API_KEY`; после импорта отзовите его.

```sh
node scripts/import-appwrite-menu.mjs /path/to/catalogue.json PROJECT_ID https://fra.cloud.appwrite.io/v1
```

5. Создайте аккаунты администраторов в Appwrite и добавьте их в команду
   `menu-admins`. Экспорт каталога не включает аккаунты и пароли.
6. В базе `easy-menu` создайте таблицу `menu-updates` с правом чтения
   `Any` и выключенными правами на уровне строк. Добавьте обязательное
   строковое поле `version` длиной 36 и строку `current` с UUID в этом поле.
   Разверните `publish-menu/main.mjs` как Node.js
   Function с закрытым HTTP-вызовом и событиями
   `tablesdb.easy-menu.tables.dishes.rows.*.create`,
   `tablesdb.easy-menu.tables.dishes.rows.*.update` и
   `tablesdb.easy-menu.tables.dishes.rows.*.delete`. Добавьте секрет
   `EASY_MENU_GITHUB_ACTIONS_TOKEN` с правом Actions write в GitHub-репозитории.
   Добавьте функции разрешение `rows.write` для записи уведомления после сохранения.
7. Перед переключением рабочей админки проверьте вход, сохранение, права гостя,
   загрузку фото и вызов публикации на временном блюде. Затем добавьте секцию
   `appwrite` с полями `endpoint`, `projectId` и `instantPublication` в
   `config/public.json`, выполните экспорт и пересоберите сайт. Включайте
   `instantPublication` только после успешной проверки функции.
   Для отката удалите секцию `appwrite` и повторно соберите сайт.

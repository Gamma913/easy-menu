import { getClient, imageUrl, check } from "../backend/client.mjs";
import { validateDish, formatPrice } from "../backend/dish.mjs";
import { escapeHtml as html } from "../html.mjs";

const assetBase = new URL("../", document.currentScript.src);
const $ = (selector) => document.querySelector(selector);
const form = $("#dish-form");
const dialog = $("#editor");
const status = $("#status");
let draftId = null;
let client,
  categories = [],
  dishes = [],
  editing = null,
  saving = false,
  dirty = false,
  previewUrl = null,
  authGeneration = 0;

function message(text, error = false) {
  status.textContent = text;
  status.classList.toggle("error", error);
}
function friendly(
  error,
  fallback = "Не удалось выполнить действие. Проверьте соединение и попробуйте ещё раз.",
) {
  if (error?.code === '23505') return 'Блюдо с этим идентификатором уже сохранено. Обновите список перед следующим изменением.';
  if (error?.code === "PGRST116")
    return "Блюдо уже изменено в другом окне. Обновите список и повторите изменение.";
  if (error?.code === "42501")
    return "Нет прав для изменения меню. Войдите с аккаунтом администратора.";
  if (error?.code === "23514")
    return "Проверьте длину названия, описание, цену и порядок блюда.";
  return /[а-яё]/i.test(error?.message || "") ? error.message : fallback;
}
function formError(error) {
  $("#form-error").textContent = friendly(error);
  $("#form-error").hidden = false;
}
function options() {
  return categories
    .map(
      (category) =>
        `<option value="${html(category.id)}">${html(category.name)}</option>`,
    )
    .join("");
}

function draw() {
  const query = $("#admin-search")
    .value.toLocaleLowerCase("ru")
    .replaceAll("ё", "е")
    .trim();
  const category = $("#category-filter").value;
  const state = $("#state-filter").value;
  const filtered = dishes.filter((dish) => {
    if (Boolean(dish.archived_at) !== (state === "trash")) return false;
    return (
      (!category || dish.category_id === category) &&
      (state !== "visible" || dish.is_visible) &&
      (state !== "hidden" || !dish.is_visible) &&
      dish.name.toLocaleLowerCase("ru").replaceAll("ё", "е").includes(query)
    );
  });
  $("#summary").textContent =
    `Блюд в меню: ${dishes.filter((dish) => dish.is_visible && !dish.archived_at).length}. Всего: ${dishes.filter((dish) => !dish.archived_at).length}.`;
  $("#empty-list").hidden = filtered.length !== 0;
  $("#empty-list").textContent =
    query || category
      ? "По вашему запросу ничего не нашлось."
      : state === "trash"
        ? "Корзина пуста."
        : "Блюд пока нет.";
  $("#dish-list").innerHTML = filtered
    .map((dish) => {
      const photo = imageUrl(client, dish.image_path, assetBase);
      const categoryName =
        categories.find((category) => category.id === dish.category_id)?.name ||
        "";
      return `<article class="admin-dish">
      ${photo ? `<img class="thumb" src="${html(photo)}" alt="${html(dish.name)}" loading="lazy">` : ""}
      <span class="badge${!dish.is_visible || dish.archived_at ? " hidden" : ""}">${dish.archived_at ? "В корзине" : dish.is_visible ? "В меню" : "Скрыто"}</span>
      <h2>${html(dish.name)}</h2><p>${html(categoryName)}</p><p class="price">${html(formatPrice(dish.price_kopecks) || "Цена не указана")}</p>
      <div class="card-actions">${
        dish.archived_at
          ? `<button class="quiet" type="button" data-action="restore" data-id="${html(dish.id)}">Восстановить</button>`
          : `<button class="quiet" type="button" data-action="edit" data-id="${html(dish.id)}">Изменить</button><button class="quiet" type="button" data-action="toggle" data-id="${html(dish.id)}">${dish.is_visible ? "Скрыть" : "Показать"}</button><button class="danger" type="button" data-action="archive" data-id="${html(dish.id)}">В корзину</button>`
      }</div>
    </article>`;
    })
    .join("");
  document.querySelectorAll(".thumb").forEach((image) =>
    image.addEventListener("error", () => {
      image.hidden = true;
    }),
  );
}

async function refresh() {
  const generation = authGeneration;
  if (!check(await client.rpc("is_menu_admin")))
    throw new Error("Нет доступа к управлению меню.");
  const [categoryResult, dishResult] = await Promise.all([
    client.from("categories").select("*").order("sort_order").order("id"),
    client.from("dishes").select("*").order("sort_order").order("id"),
  ]);
  const nextCategories = check(categoryResult);
  const nextDishes = check(dishResult);
  if (generation !== authGeneration) return;
  categories = nextCategories;
  dishes = nextDishes;
  const filter = $("#category-filter");
  const previous = filter.value;
  filter.innerHTML = '<option value="">Все категории</option>' + options();
  if (categories.some((category) => category.id === previous))
    filter.value = previous;
  form.elements.category_id.innerHTML = options();
  $("#add-dish").disabled = !categories.length;
  draw();
}

async function openSession(session) {
  const generation = ++authGeneration;
  $("#login").hidden = Boolean(session);
  $("#workspace").hidden = true;
  $("#logout").hidden = !session;
  if (!session) {
    dishes = [];
    categories = [];
    $("#dish-list").replaceChildren();
    if (dialog.open) {
      dirty = false;
      dialog.close();
    }
    message("");
    return;
  }
  message("Загружаем меню…");
  try {
    await refresh();
    if (generation !== authGeneration) return;
    $("#workspace").hidden = false;
    message("");
  } catch (error) {
    if (generation !== authGeneration) return;
    message(
      friendly(
        error,
        "Не удалось загрузить меню. Проверьте подключение и настройку доступа.",
      ),
      true,
    );
  }
}

function releasePreview() {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = null;
}
function showEditor(dish = null) {
  draftId = dish?.id || crypto.randomUUID();
  editing = dish ? { ...dish } : null;
  dirty = false;
  releasePreview();
  form.reset();
  form.elements.category_id.innerHTML = options();
  form.elements.name.value = dish?.name || "";
  const categoryId =
    dish?.category_id || $("#category-filter").value || categories[0]?.id || "";
  form.elements.category_id.value = categoryId;
  form.elements.price.value =
    dish?.price_kopecks === null || dish?.price_kopecks === undefined
      ? ""
      : String(dish.price_kopecks / 100);
  form.elements.description.value = dish?.description || "";
  form.elements.sort_order.value =
    dish?.sort_order ??
    Math.min(
      100000,
      Math.max(
        -1,
        ...dishes
          .filter(
            (item) => item.category_id === categoryId && !item.archived_at,
          )
          .map((item) => item.sort_order),
      ) + 1,
    );
  form.elements.is_visible.checked = dish?.is_visible ?? true;
  const photo = imageUrl(client, dish?.image_path, assetBase);
  $("#photo-preview").hidden = !photo;
  if (photo) $("#photo-preview").src = photo;
  else $("#photo-preview").removeAttribute("src");
  $("#form-error").hidden = true;
  $("#editor-title").textContent = dish ? "Изменить блюдо" : "Новое блюдо";
  dialog.showModal();
}
function closeEditor() {
  if (
    saving ||
    (dirty && !confirm("Закрыть редактор без сохранения изменений?"))
  )
    return;
  dialog.close();
}
dialog.addEventListener("close", releasePreview);
$("#photo-preview").addEventListener("error", () => {
  $("#photo-preview").hidden = true;
});
dialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  closeEditor();
});
document
  .querySelectorAll("[data-close]")
  .forEach((button) => button.addEventListener("click", closeEditor));
form.addEventListener("input", () => {
  dirty = true;
});
$("#photo-file").addEventListener("change", () => {
  releasePreview();
  const file = $("#photo-file").files[0];
  if (!file) return;
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  ) {
    formError(new Error("Выберите JPG, PNG или WebP размером до 5 МБ."));
    $("#photo-file").value = "";
    return;
  }
  form.elements.remove_photo.checked = false;
  previewUrl = URL.createObjectURL(file);
  $("#photo-preview").src = previewUrl;
  $("#photo-preview").hidden = false;
});
form.elements.remove_photo.addEventListener("change", () => {
  if (form.elements.remove_photo.checked) {
    $("#photo-file").value = "";
    releasePreview();
    $("#photo-preview").hidden = true;
  }
});

async function preparePhoto(file) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  )
    throw new Error("Выберите JPG, PNG или WebP размером до 5 МБ.");
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(
      "Файл не удалось открыть как фотографию. Выберите другое изображение.",
    );
  }
  if (bitmap.width * bitmap.height > 40000000) {
    bitmap.close();
    throw new Error(
      "Фотография слишком большая. Уменьшите её до 40 мегапикселей.",
    );
  }
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/webp", 0.86),
  );
  if (!blob)
    throw new Error(
      "Не удалось подготовить фотографию. Попробуйте другое изображение.",
    );
  return blob;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (saving) return;
  let uploaded = null;
  const id = draftId;
  try {
    const values = validateDish({
      name: form.elements.name.value,
      description: form.elements.description.value,
      category_id: form.elements.category_id.value,
      price: form.elements.price.value,
      sort_order: form.elements.sort_order.value,
      is_visible: form.elements.is_visible.checked,
    });
    const file = $("#photo-file").files[0];
    let path = form.elements.remove_photo.checked
      ? null
      : editing?.image_path || null;
    saving = true;
    $("#form-error").hidden = true;
    [...form.elements].forEach((element) => {
      element.disabled = true;
    });
    $("#save-dish").textContent = file ? "Загружаем фото…" : "Сохраняем…";
    if (file) {
      const photo = await preparePhoto(file);
      path = `dishes/${id}/${crypto.randomUUID()}.webp`;
      check(
        await client.storage
          .from("menu-photos")
          .upload(path, photo, {
            contentType: "image/webp",
            cacheControl: "31536000",
            upsert: false,
          }),
      );
      uploaded = path;
    }
    const payload = { ...values, image_path: path };
    if (editing)
      check(
        await client
          .from("dishes")
          .update(payload)
          .eq("id", id)
          .eq("updated_at", editing.updated_at)
          .select()
          .single(),
      );
    else
      check(
        await client
          .from("dishes")
          .insert({ id, ...payload })
          .select()
          .single(),
      );
    uploaded = null;
    if (
      editing?.image_path?.startsWith("dishes/") &&
      editing.image_path !== path
    ) {
      try {
        await client.storage.from("menu-photos").remove([editing.image_path]);
      } catch {
        /* Saved dish remains valid if old-photo cleanup is unavailable. */
      }
    }
    dirty = false;
    dialog.close();
    try {
      await refresh();
      message(
        "Сохранено. Сайт публикуется автоматически: проверка изменений каждые 5 минут, затем сборка. Иногда GitHub задерживает публикацию.",
      );
    } catch {
      message(
        "Блюдо сохранено, но список не обновился. Нажмите «Обновить».",
        true,
      );
    }
  } catch (error) {
    // Do not remove the photo after an ambiguous network error: the database
    // may already have committed a record referencing it.
    if (uploaded && error?.code) {
      try { await client.storage.from("menu-photos").remove([uploaded]); } catch { /* Leave an orphan rather than break a saved dish. */ }
    }
    if (dialog.open) formError(error);
    else message(friendly(error), true);
  } finally {
    saving = false;
    [...form.elements].forEach((element) => {
      element.disabled = false;
    });
    $("#save-dish").textContent = "Сохранить";
  }
});

$("#dish-list").addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const dish = dishes.find((dish) => dish.id === button.dataset.id);
  if (!dish) return;
  const action = button.dataset.action;
  if (action === "edit") {
    showEditor(dish);
    return;
  }
  if (
    action === "archive" &&
    !confirm(
      `Переместить «${dish.name}» в корзину? Блюдо можно будет восстановить.`,
    )
  )
    return;
  button.disabled = true;
  try {
    const payload =
      action === "toggle"
        ? { is_visible: !dish.is_visible }
        : {
            archived_at: action === "restore" ? null : new Date().toISOString(),
          };
    check(
      await client
        .from("dishes")
        .update(payload)
        .eq("id", dish.id)
        .eq("updated_at", dish.updated_at)
        .select()
        .single(),
    );
    await refresh();
    message(
      action === "archive"
        ? "Блюдо перемещено в корзину."
        : action === "restore"
          ? "Блюдо восстановлено."
          : "Видимость блюда изменена. Сайт обновится после автоматической публикации.",
    );
  } catch (error) {
    message(friendly(error), true);
    button.disabled = false;
  }
});
$("#admin-search").addEventListener("input", draw);
$("#category-filter").addEventListener("change", draw);
$("#state-filter").addEventListener("change", draw);
$("#add-dish").addEventListener("click", () => showEditor());
$("#refresh").addEventListener("click", async () => {
  $("#refresh").disabled = true;
  try {
    await refresh();
    message("Список обновлён.");
  } catch (error) {
    message(friendly(error), true);
  } finally {
    $("#refresh").disabled = false;
  }
});
$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = event.target.querySelector("button");
  button.disabled = true;
  try {
    check(
      await client.auth.signInWithPassword({
        email: event.target.elements.email.value.trim(),
        password: event.target.elements.password.value,
      }),
    );
    event.target.elements.password.value = "";
  } catch {
    message("Не удалось войти. Проверьте почту и пароль.", true);
  } finally {
    button.disabled = false;
  }
});
$("#logout").addEventListener("click", async () => {
  if (saving) return;
  if (dialog.open) {
    if (dirty && !confirm("Выйти без сохранения изменений?")) return;
    dirty = false;
    dialog.close();
  }
  try {
    check(await client.auth.signOut());
  } catch {
    message("Не удалось выйти. Попробуйте ещё раз.", true);
  }
});

try {
  client = getClient({ admin: true });
  if (!client) {
    $("#setup").hidden = false;
    message("");
  } else {
    client.auth.onAuthStateChange((event, session) => {
      if (event !== "TOKEN_REFRESHED")
        setTimeout(() => openSession(session), 0);
    });
    client.auth
      .getSession()
      .then(({ data, error }) => {
        if (error) throw error;
        return openSession(data.session);
      })
      .catch(() =>
        message("Не удалось восстановить вход. Обновите страницу.", true),
      );
  }
} catch {
  $("#setup").hidden = false;
  message("");
}

import { getClient, imageUrl, check } from "../backend/client.mjs";
import { renderCategoryFilters, renderMenuSections } from "../menu/render.mjs";

const assetBase = new URL("../", document.currentScript.src);
const status = document.querySelector(".remote-status");
const retry = status.querySelector("button");
let client;
let loading = false;

async function load() {
  if (loading) return;
  loading = true;
  status.hidden = false;
  status.querySelector("p").textContent = "Обновляем меню…";
  retry.hidden = true;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const [categoriesResult, dishesResult] = await Promise.all([
      client
        .from("categories")
        .select("id,name,sort_order")
        .eq("is_visible", true)
        .order("sort_order")
        .order("id")
        .abortSignal(controller.signal),
      client
        .from("dishes")
        .select(
          "id,category_id,name,description,price_kopecks,image_path,sort_order",
        )
        .eq("is_visible", true)
        .is("archived_at", null)
        .order("sort_order")
        .order("id")
        .abortSignal(controller.signal),
    ]);
    const categories = check(categoriesResult);
    const dishes = check(dishesResult);
    const menu = categories
      .map((category) => ({
        ...category,
        items: dishes
          .filter((dish) => dish.category_id === category.id)
          .map((dish) => ({
            ...dish,
            image: dish.image_path || "",
            photo_url: imageUrl(client, dish.image_path, assetBase),
          })),
      }))
      .filter((category) => category.items.length);
    document.querySelector(".menu-sections").innerHTML =
      renderMenuSections(menu);
    const filters = document.querySelector(".category-scroll");
    const all = filters.querySelector('[data-category="all"]').outerHTML;
    filters.innerHTML = all + renderCategoryFilters(menu);
    document.body.dataset.menuReady = "true";
    status.hidden = true;
    document.dispatchEvent(new CustomEvent("menu:updated"));
  } catch {
    status.querySelector("p").textContent = document.body.dataset.menuReady
      ? "Не удалось обновить меню. Показаны ранее загруженные блюда."
      : "Не удалось загрузить меню. Попробуйте ещё раз или позвоните нам.";
    retry.hidden = false;
  } finally {
    clearTimeout(timeout);
    loading = false;
  }
}

try {
  client = getClient();
  if (client) {
    document.body.dataset.menuSource = "live";
    retry.addEventListener("click", load);
    load();
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) load();
    });
    setInterval(() => {
      if (!document.hidden) load();
    }, 60000);
  }
} catch {
  status.hidden = false;
  status.querySelector("p").textContent =
    "Не удалось подключиться к меню. Позвоните нам для заказа.";
}

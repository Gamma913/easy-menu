import { renderCategoryFilters, renderMenuSections } from "./render.mjs";

const config = EASY_MENU_PREVIEW_CONFIG;

async function getRows(path, signal) {
  const rows = [];
  for (let offset = 0; offset < 10000; offset += 500) {
    const response = await fetch(`${config.supabaseUrl}/rest/v1/${path}&limit=500&offset=${offset}`, {
      headers: { apikey: config.supabasePublishableKey },
      cache: "no-store",
      signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const batch = await response.json();
    if (!Array.isArray(batch)) throw new Error("Invalid menu response");
    rows.push(...batch);
    if (batch.length < 500) return rows;
  }
  throw new Error("Menu exceeds preview limit");
}

function photoUrl(path) {
  if (/^img\/[0-9]+\.(jpg|jpeg|png|webp)$/.test(path)) return "./" + path;
  if (/^dishes\/[a-f0-9-]+\/[a-f0-9-]+\.(jpg|jpeg|png|webp)$/.test(path))
    return `${config.supabaseUrl}/storage/v1/object/public/menu-photos/${path}`;
  return null;
}

export async function showLiveMenu() {
  if (!config.supabaseUrl) throw new Error("Live preview is not configured");
  const signal = AbortSignal.timeout(6000);
  const start = performance.now();
  const [categories, dishes] = await Promise.all([
    getRows("categories?select=id,name&is_visible=eq.true&order=sort_order,id", signal),
    getRows("dishes?select=id,category_id,name,description,price_kopecks,image_path&is_visible=eq.true&archived_at=is.null&order=sort_order,id", signal),
  ]);
  const items = new Map(categories.map(({ id }) => [id, []]));
  for (const dish of dishes) {
    items.get(dish.category_id)?.push({
      ...dish,
      image: dish.image_path || "",
      photo_url: photoUrl(dish.image_path),
    });
  }
  const menu = categories.map(category => ({ ...category, items: items.get(category.id) }))
    .filter(category => category.items.length);
  const filters = document.querySelector(".category-scroll");
  filters.querySelectorAll('[data-category]:not([data-category="all"])').forEach(button => button.remove());
  filters.insertAdjacentHTML("beforeend", renderCategoryFilters(menu));
  document.querySelector(".menu-sections").innerHTML = renderMenuSections(menu);
  return {
    elapsed: Math.round(performance.now() - start),
    count: dishes.length,
    samplePhoto: menu.flatMap(category => category.items).find(dish => dish.photo_url?.startsWith("https://"))?.photo_url,
  };
}

export async function checkLivePhoto(url) {
  if (!url) return "В меню нет фото из Supabase Storage.";
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error();
    await response.blob();
    return "Проверочное фото из Supabase загрузилось.";
  } catch {
    return "Проверочное фото из Supabase не загрузилось.";
  }
}

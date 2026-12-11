import { renderCategoryFilters, renderMenuSections } from "./render.mjs";
import { appwritePhotoPath, readAppwriteCatalogue } from "../backend/appwrite-menu.mjs";

const config = EASY_MENU_PREVIEW_CONFIG;
let cachedPhotos;
let renderedSections;
let renderedFilters;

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
  if (/^dishes\/[a-f0-9-]+\/[a-f0-9-]+\.(jpg|jpeg|png|webp)$/.test(path)) {
    if (config.appwrite) return `${config.appwrite.endpoint}${appwritePhotoPath(path)}?project=${config.appwrite.projectId}`;
    return `${config.supabaseUrl}/storage/v1/object/public/menu-photos/${path}`;
  }
  return null;
}

async function catalogue(signal) {
  if (config.appwrite) {
    return readAppwriteCatalogue(async path => {
      const response = await fetch(config.appwrite.endpoint + path, {
        headers: { "X-Appwrite-Project": config.appwrite.projectId }, cache: "no-store", signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    });
  }
  const [categories, dishes] = await Promise.all([
    getRows("categories?select=id,name&is_visible=eq.true&order=sort_order,id", signal),
    getRows("dishes?select=id,category_id,name,description,price_kopecks,image_path&is_visible=eq.true&archived_at=is.null&order=sort_order,id", signal),
  ]);
  return { categories, dishes };
}

export async function showLiveMenu() {
  if (!config.supabaseUrl && !config.appwrite) throw new Error("Live preview is not configured");
  cachedPhotos ??= new Map([...document.querySelectorAll(".dish-photo img[data-photo-source]")]
    .map(image => [image.dataset.photoSource, image.getAttribute("src")]));
  const signal = AbortSignal.timeout(6000);
  const start = performance.now();
  const { categories, dishes } = await catalogue(signal);
  const items = new Map(categories.map(({ id }) => [id, []]));
  for (const dish of dishes) {
    items.get(dish.category_id)?.push({
      ...dish,
      image: dish.image_path || "",
      photo_url: cachedPhotos.get(dish.image_path) ?? photoUrl(dish.image_path),
    });
  }
  const menu = categories.map(category => ({ ...category, items: items.get(category.id) }))
    .filter(category => category.items.length);
  const filtersMarkup = renderCategoryFilters(menu);
  const sectionsMarkup = renderMenuSections(menu);
  const changed = filtersMarkup !== renderedFilters || sectionsMarkup !== renderedSections;
  const focusedCategory = document.activeElement?.dataset.category;
  if (filtersMarkup !== renderedFilters) {
    const filters = document.querySelector(".category-scroll");
    filters.querySelectorAll('[data-category]:not([data-category="all"])').forEach(button => button.remove());
    filters.insertAdjacentHTML("beforeend", filtersMarkup);
    renderedFilters = filtersMarkup;
  }
  if (sectionsMarkup !== renderedSections) {
    document.querySelector(".menu-sections").innerHTML = sectionsMarkup;
    renderedSections = sectionsMarkup;
  }
  return {
    changed,
    focusedCategory,
    elapsed: Math.round(performance.now() - start),
    backend: config.appwrite ? "Appwrite" : "Supabase",
    count: dishes.length,
    samplePhoto: dishes.map(dish => photoUrl(dish.image_path)).find(url => url?.startsWith("https://")),
  };
}

export async function checkLivePhoto(url) {
  if (!url) return "В меню нет фото из облачного хранилища.";
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error();
    await response.blob();
    return "Проверочное фото загрузилось.";
  } catch {
    return "Проверочное фото не загрузилось.";
  }
}

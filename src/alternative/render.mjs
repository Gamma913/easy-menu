import { escapeHtml as html } from "../html.mjs";

const plate =
  '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="33" cy="32" r="17"/><circle cx="33" cy="32" r="12"/><path d="M8 16v12m-4-12v8c0 6 8 6 8 0v-8M8 29v19m49 0V16c-5 3-6 10-6 16h6"/></svg>';

function renderDish(item, availableImages) {
  const hasPhoto = availableImages.has(item.image);
  return `<article class="dish" data-name="${html(item.name)}">
    <div class="dish-photo${item.image === "img/7.jpg" ? " dish-photo--bowl" : ""}">
      ${hasPhoto ? `<img src="../${html(item.image)}" alt="${html(item.name)}" width="320" height="320" loading="lazy">` : ""}
      <div class="photo-skeleton" aria-hidden="true"><span></span></div>
      <div class="dish-placeholder"${hasPhoto ? " hidden" : ""}>${plate}<span class="photo-message">Пока без фото</span>${hasPhoto ? `<button type="button" class="photo-retry" aria-label="Повторить загрузку фото: ${html(item.name)}" hidden>Повторить</button>` : ""}</div>
    </div>
    <div class="dish-info"><h3>${html(item.name)}</h3></div>
  </article>`;
}

export function renderAlternative(
  template,
  site,
  categories,
  availableImages,
  assetVersion = "dev",
) {
  const values = {
    ...Object.fromEntries(
      Object.entries(site).map(([key, value]) => [key, html(value)]),
    ),
    assetVersion: html(assetVersion),
    dishCount: categories.reduce(
      (total, category) => total + category.items.length,
      0,
    ),
    categoryCount: categories.length,
    categoryFilters: categories
      .map(
        (category) =>
          `<button class="category-button" type="button" data-category="${html(category.id)}" aria-pressed="false"><span>${html(category.name)}</span><span class="category-count">${category.items.length}</span></button>`,
      )
      .join("\n"),
    menuSections: categories
      .map(
        (
          category,
        ) => `<section class="menu-section" id="${html(category.id)}" data-category="${html(category.id)}" aria-labelledby="heading-${html(category.id)}">
      <div class="section-heading"><h2 id="heading-${html(category.id)}">${html(category.name)}</h2><span>${category.items.length} в меню</span></div>
      <div class="dish-grid">${category.items.map((item) => renderDish(item, availableImages)).join("\n")}</div>
    </section>`,
      )
      .join("\n"),
  };
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!Object.hasOwn(values, key))
      throw new Error(`Unknown alternative template field: ${key}`);
    return values[key];
  });
}

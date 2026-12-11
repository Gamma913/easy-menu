import { escapeHtml as html } from "../html.mjs";
import { formatPrice } from "../backend/dish.mjs";

function renderDish(item, availableImages, assetPrefix) {
  const imageExists =
    Boolean(item.photo_url) || availableImages.has(item.image);
  const imageNumber = Number(item.image.match(/(\d+)\.jpg$/)?.[1]);
  const bowlClass = imageNumber === 7 ? " dish-photo--bowl" : "";
  const details = [
    `<h3>${html(item.name)}</h3>`,
    item.description ? `<p class="dish-description">${html(item.description)}</p>` : '',
    item.price_kopecks !== null && item.price_kopecks !== undefined ? `<p class="dish-price">${html(formatPrice(item.price_kopecks))}</p>` : '',
  ].filter(Boolean).join('\n            ');
  const photoSource = item.image_source ? ` data-photo-source="${html(item.image_source)}"` : "";
  return `        <article class="dish" data-name="${html(item.name)}">
          <div class="dish-photo${bowlClass}">
${imageExists ? `            <img src="${html(item.photo_url || assetPrefix + item.image)}" alt="${html(item.name)}" loading="lazy" width="640" height="480"${photoSource}>` : ""}
            <div class="dish-placeholder"${imageExists ? " hidden" : ""}>
              <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="33" cy="32" r="17"/><circle cx="33" cy="32" r="12"/><path d="M8 16v12m-4-12v8c0 6 8 6 8 0v-8M8 29v19m49 0V16c-5 3-6 10-6 16h6"/></svg>
              <span>Пока без фото</span>
            </div>
          </div>
          <div class="dish-info">
            ${details}
          </div>
        </article>`;
}

export function renderCategoryFilters(categories) {
  return categories
    .map(
      (category) =>
        `<button class="category-button" type="button" data-category="${html(category.id)}" aria-pressed="false">${html(category.name)} <span>${category.items.length}</span></button>`,
    )
    .join("\n");
}

export function renderMenuSections(
  categories,
  availableImages = new Set(),
  assetPrefix = "./",
) {
  return categories
    .map(
      (
        category,
      ) => `<section class="menu-section" id="${html(category.id)}" data-category="${html(category.id)}" aria-labelledby="heading-${html(category.id)}">
    <div class="section-heading"><h2 id="heading-${html(category.id)}">${html(category.name)}</h2><span>${category.items.length}</span></div>
    <div class="dish-grid">${category.items.map((item) => renderDish(item, availableImages, assetPrefix)).join("\n")}</div>
  </section>`,
    )
    .join("\n");
}

export function renderMenuPage(
  template,
  site,
  categories,
  availableImages,
  assetVersion = "dev",
  assetPrefix = "./",
) {
  const values = {
    assetVersion: html(assetVersion),
    assetPrefix: html(assetPrefix),
    menuSource: "static",
    ...Object.fromEntries(
      Object.entries(site).map(([key, value]) => [key, html(value)]),
    ),
    categoryFilters: renderCategoryFilters(categories),
    menuSections: renderMenuSections(categories, availableImages, assetPrefix),
  };
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!Object.hasOwn(values, key))
      throw new Error(`Unknown menu template field: ${key}`);
    return values[key];
  });
}

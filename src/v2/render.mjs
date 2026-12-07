import { escapeHtml as html } from "../html.mjs";

const introductions = {
  супы: "Тёплое начало",
  боулы: "Всё хорошее в одной тарелке",
  горячее: "Когда хочется основательно",
  салаты: "Немного свежести",
  "роллы-и-закуски": "Маленькие радости",
  фастфуд: "Для большого аппетита",
};

function renderDish(item, category, availableImages) {
  const imageExists = availableImages.has(item.image);
  const imageNumber = Number(item.image.match(/(\d+)\.jpg$/)?.[1]);
  const bowlClass = imageNumber === 7 ? " dish-photo--bowl" : "";
  return `        <article class="dish${imageExists ? "" : " dish--text"}" data-name="${html(item.name)}">
${imageExists ? `          <div class="dish-photo${bowlClass}"><img src="../${html(item.image)}" alt="${html(item.name)}" loading="lazy" width="640" height="480"></div>` : ""}
          <div class="dish-info">
            <span class="dish-category">${html(category.name)}</span>
            <h3>${html(item.name)}</h3>
          </div>
        </article>`;
}

export function renderVersionTwo(template, site, categories, availableImages) {
  const values = {
    ...Object.fromEntries(
      Object.entries(site).map(([key, value]) => [key, html(value)]),
    ),
    categoryFilters: categories
      .map(
        (category) =>
          `          <button class="category-button" type="button" data-category="${html(category.id)}" aria-pressed="false">${html(category.name)} <span>${category.items.length}</span></button>`,
      )
      .join("\n"),
    menuSections: categories
      .map(
        (
          category,
        ) => `      <section class="menu-section" id="${html(category.id)}" data-category="${html(category.id)}" aria-labelledby="heading-${html(category.id)}">
        <div class="section-heading"><h3 id="heading-${html(category.id)}">${html(category.name)}</h3><span>${html(introductions[category.id] || "")}</span></div>
        <div class="dish-grid">
${category.items.map((item) => renderDish(item, category, availableImages)).join("\n")}
        </div>
      </section>`,
      )
      .join("\n"),
  };
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!Object.hasOwn(values, key))
      throw new Error(`Unknown v2 template field: ${key}`);
    return values[key];
  });
}

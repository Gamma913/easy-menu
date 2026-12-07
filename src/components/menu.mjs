import { escapeHtml as html } from '../html.mjs';

export function renderCard(item, emoji) {
  return `      <div class="card">
        <img src="${html(item.image)}" alt="${html(item.name)}">
        <div class="ph" hidden><span>${html(emoji)} фото блюда</span></div>
        <h3>${html(item.name)}</h3>
      </div>`;
}

export function renderNavigation(categories) {
  return categories.map((category) =>
    `    <a href="#${html(category.id)}" style="--category-color:${html(category.color)}">${html(category.name)}</a>`
  ).join('\n');
}

export function renderMenu(categories) {
  return categories.map((category) => `  <section id="${html(category.id)}" style="--category-color:${html(category.color)}">
    <h2>${html(category.name)} ${html(category.emoji)}</h2>
    <div class="grid">
${category.items.map((item) => renderCard(item, category.emoji)).join('\n')}
    </div>
  </section>`).join('\n');
}

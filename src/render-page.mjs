import { escapeHtml } from './html.mjs';
import { renderMenu, renderNavigation } from './components/menu.mjs';

/** Templates own the page layout; components own repeated menu markup. */
export function renderPage(template, site, categories) {
  const values = {
    ...Object.fromEntries(Object.entries(site).map(([key, value]) => [key, escapeHtml(value)])),
    navigation: renderNavigation(categories),
    menu: renderMenu(categories),
  };

  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!Object.hasOwn(values, key)) throw new Error(`Unknown template field: ${key}`);
    return values[key];
  });
}

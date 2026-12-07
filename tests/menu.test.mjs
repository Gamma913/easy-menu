import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { renderPage } from '../src/render-page.mjs';
import { renderCard } from '../src/components/menu.mjs';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');
const menu = JSON.parse(await read('src/data/menu.json'));
const site = JSON.parse(await read('src/data/site.json'));
const template = await read('src/templates/page.html');

test('every category has a unique anchor and every dish renders in order', () => {
  const page = renderPage(template, site, menu);
  assert.equal(new Set(menu.map(({ id }) => id)).size, menu.length);
  let previousPosition = -1;

  for (const category of menu) {
    assert.match(category.color, /^#[\da-f]{6}$/i);
    assert.ok(page.includes(`href="#${category.id}"`));
    assert.ok(page.includes(`id="${category.id}"`));
    for (const item of category.items) {
      const position = page.indexOf(`<h3>${item.name}</h3>`);
      assert.ok(position > previousPosition, `${item.name} should render in menu order`);
      previousPosition = position;
    }
  }
  assert.equal((page.match(/class="card"/g) || []).length, menu.flatMap(({ items }) => items).length);
  assert.ok(!page.includes('{{'));
  assert.ok(!page.includes('onerror='));
});

test('rendering escapes data in text and attributes', () => {
  const card = renderCard({ name: '<script>"&', image: '" onerror="bad' }, '<svg>');
  assert.ok(card.includes('&lt;script&gt;&quot;&amp;'));
  assert.ok(card.includes('src="&quot; onerror=&quot;bad"'));
  assert.ok(card.includes('&lt;svg&gt;'));
  const page = renderPage('{{brand}} {{menu}}', { brand: '<img>' }, []);
  assert.equal(page, '&lt;img&gt; ');
  assert.throws(() => renderPage('{{missing}}', {}, []), /Unknown template field/);
});

test('photo fallback handles cached failures and later errors while keeping loaded photos', async () => {
  function image(complete, naturalWidth) {
    return {
      complete, naturalWidth, hidden: false,
      nextElementSibling: { hidden: true },
      addEventListener(event, callback) { this[event] = callback; },
    };
  }
  const loaded = image(true, 400);
  const cachedFailure = image(true, 0);
  const pending = image(false, 0);
  vm.runInNewContext(await read('scripts/image-fallback.js'), {
    document: { querySelectorAll: () => [loaded, cachedFailure, pending] },
  });
  assert.equal(loaded.hidden, false);
  assert.equal(loaded.nextElementSibling.hidden, true);
  assert.equal(cachedFailure.hidden, true);
  assert.equal(cachedFailure.nextElementSibling.hidden, false);
  assert.equal(pending.hidden, false);
  pending.error();
  assert.equal(pending.hidden, true);
  assert.equal(pending.nextElementSibling.hidden, false);
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { renderMenuPage } from "../src/menu/render.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const template = await read("../src/menu/page.html");
const menu = JSON.parse(await read("../src/data/menu.json"));
const site = JSON.parse(await read("../src/data/site.json"));

test("menu keeps photo space for every dish and skips unavailable image requests", () => {
  const page = renderMenuPage(template, site, menu, new Set(["img/1.jpg"]));
  assert.equal((page.match(/data-name=/g) || []).length, 56);
  assert.equal((page.match(/loading="lazy"/g) || []).length, 1);
  assert.equal((page.match(/class="dish-photo/g) || []).length, 56);
  assert.equal((page.match(/class="dish-placeholder"/g) || []).length, 56);
  assert.equal((page.match(/class="dish-placeholder" hidden/g) || []).length, 1);
  assert.ok(!page.includes('src="./img/2.jpg"'));
  assert.ok(!page.includes('Easy_menu.html'));
  assert.ok(!page.includes("{{"));
  for (const category of menu) {
    assert.ok(page.includes(`id="${category.id}"`));
    for (const item of category.items)
      assert.ok(page.includes(`data-name="${item.name}"`));
  }
});

test("menu escapes data and rejects unknown template fields", () => {
  const categories = [
    {
      id: "test",
      name: "<food>",
      items: [{ name: '<img>"', image: "img/test.jpg" }],
    },
  ];
  const page = renderMenuPage(
    template,
    site,
    categories,
    new Set(["img/test.jpg"]),
  );
  assert.ok(page.includes("&lt;food&gt;"));
  assert.ok(page.includes('data-name="&lt;img&gt;&quot;"'));
  assert.throws(
    () => renderMenuPage("{{missing}}", site, [], new Set()),
    /Unknown menu template field/,
  );
});

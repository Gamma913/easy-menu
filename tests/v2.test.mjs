import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { renderVersionTwo } from "../src/v2/render.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const template = await read("../src/v2/page.html");
const menu = JSON.parse(await read("../src/data/menu.json"));
const site = JSON.parse(await read("../src/data/site.json"));

test("version two keeps all menu items and renders photos only when present", () => {
  const page = renderVersionTwo(template, site, menu, new Set(["img/1.jpg"]));
  assert.equal((page.match(/data-name=/g) || []).length, 56);
  assert.equal((page.match(/loading="lazy"/g) || []).length, 1);
  assert.equal((page.match(/class="dish dish--text"/g) || []).length, 55);
  assert.ok(page.includes('href="../Easy_menu.html"'));
  assert.ok(!page.includes("{{"));
  for (const category of menu) {
    assert.ok(page.includes(`id="${category.id}"`));
    for (const item of category.items)
      assert.ok(page.includes(`data-name="${item.name}"`));
  }
});

test("version two escapes menu data and rejects unknown template fields", () => {
  const categories = [
    {
      id: "test",
      name: "<food>",
      items: [{ name: '<img>"', image: "img/test.jpg" }],
    },
  ];
  const page = renderVersionTwo(
    template,
    site,
    categories,
    new Set(["img/test.jpg"]),
  );
  assert.ok(page.includes("&lt;food&gt;"));
  assert.ok(page.includes('data-name="&lt;img&gt;&quot;"'));
  assert.throws(
    () => renderVersionTwo("{{missing}}", site, [], new Set()),
    /Unknown v2 template field/,
  );
});

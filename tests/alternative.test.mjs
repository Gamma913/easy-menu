import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { renderAlternative } from "../src/alternative/render.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const template = await read("../src/alternative/page.html");
const site = JSON.parse(await read("../src/data/site.json"));
const menu = JSON.parse(await read("../src/data/menu.json"));

test("alternative menu keeps every dish, reserves photo space, and provides real failure controls", () => {
  const page = renderAlternative(template, site, menu, new Set(["img/1.jpg"]));
  assert.equal((page.match(/data-name=/g) || []).length, 56);
  assert.equal((page.match(/class="dish-placeholder"/g) || []).length, 56);
  assert.equal((page.match(/class="photo-skeleton"/g) || []).length, 56);
  assert.equal((page.match(/class="photo-retry"/g) || []).length, 1);
  assert.equal((page.match(/loading="lazy"/g) || []).length, 1);
  assert.ok(page.includes("56 блюд в 6 разделах"));
  assert.ok(page.includes('href="../"'));
  assert.ok(!page.includes('src="../img/2.jpg"'));
  assert.ok(!page.includes("{{"));
  const escaped = renderAlternative(
    "{{brand}} {{menuSections}}",
    { brand: "<brand>" },
    [
      {
        id: "<test>",
        name: "<food>",
        items: [{ name: '<dish>"', image: "img/test.jpg" }],
      },
    ],
    new Set(),
  );
  assert.ok(escaped.includes("&lt;brand&gt;"));
  assert.ok(escaped.includes('data-name="&lt;dish&gt;&quot;"'));
  assert.throws(
    () => renderAlternative("{{missing}}", {}, [], new Set()),
    /Unknown alternative template field/,
  );
});

test("alternative text color pairs satisfy the WCAG AA minimum of 4.5:1", async () => {
  const css = await read("../styles/alternative.css");
  const tokens = Object.fromEntries(
    [...css.matchAll(/--([\w-]+):\s*(#[\da-f]{6})/gi)].map((match) => [
      match[1],
      match[2],
    ]),
  );
  function luminance(hex) {
    const channels = hex
      .slice(1)
      .match(/../g)
      .map((value) => parseInt(value, 16) / 255)
      .map((value) =>
        value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
      );
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  }
  for (const [foreground, background] of [
    ["ink", "canvas"],
    ["ink", "surface"],
    ["muted", "canvas"],
    ["muted", "surface"],
    ["brand", "canvas"],
    ["brand", "surface"],
    ["surface", "brand"],
    ["surface", "accent"],
    ["accent", "surface"],
  ]) {
    const values = [
      luminance(tokens[foreground]),
      luminance(tokens[background]),
    ].sort((a, b) => b - a);
    const ratio = (values[0] + 0.05) / (values[1] + 0.05);
    assert.ok(
      ratio >= 4.5,
      `${foreground} on ${background}: ${ratio.toFixed(2)}:1`,
    );
  }
  assert.ok(css.includes("prefers-reduced-motion"));
  assert.ok(!css.includes("box-shadow"));
  assert.ok(!css.includes("gradient"));
});

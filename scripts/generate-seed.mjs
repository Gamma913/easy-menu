import { readFile, readdir, writeFile } from "node:fs/promises";
const root = new URL("../", import.meta.url);
const menu = JSON.parse(
  await readFile(new URL("src/data/menu.json", root), "utf8"),
);
const photos = new Set(
  (await readdir(new URL("img/", root))).map((name) => `img/${name}`),
);
const quote = (value) =>
  value === null ? "null" : `'${String(value).replaceAll("'", "''")}'`;
let index = 0;
const categories = menu.map(
  (category, order) =>
    `(${quote(category.id)}, ${quote(category.name)}, ${order})`,
);
const dishes = menu.flatMap((category) =>
  category.items.map((item, order) => {
    const id = `00000000-0000-4000-8000-${String(++index).padStart(12, "0")}`;
    return `(${quote(id)}, ${quote(category.id)}, ${quote(item.name)}, ${quote(photos.has(item.image) ? item.image : null)}, ${order})`;
  }),
);
const sql = `-- Initial import only. Existing records are never overwritten.\nbegin;\ninsert into public.categories (id,name,sort_order) values\n${categories.join(",\n")}\non conflict (id) do nothing;\ninsert into public.dishes (id,category_id,name,image_path,sort_order) values\n${dishes.join(",\n")}\non conflict (id) do nothing;\ncommit;\n`;
await writeFile(new URL("supabase/seed.sql", root), sql);
console.log(
  `Prepared ${categories.length} categories and ${dishes.length} dishes.`,
);

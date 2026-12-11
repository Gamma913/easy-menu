import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { validateAppwriteConfig, validatePublicConfig } from "../src/backend/config.mjs";
import { appwritePhotoPath, readAppwriteCatalogue } from "../src/backend/appwrite-menu.mjs";

const defaultRoot = new URL("../", import.meta.url);
const json = (value) => JSON.stringify(value, null, 2) + "\n";

// Only the anonymous, publicly visible catalogue is exported. No admin token.
export async function syncMenu({ root = defaultRoot, fetcher = fetch } = {}) {
  const rawConfig = JSON.parse(await readFile(new URL("config/public.json", root), "utf8"));
  const config = validatePublicConfig(rawConfig);
  const appwrite = validateAppwriteConfig(rawConfig);
  const endpoint = appwrite?.endpoint ?? config.supabaseUrl;
  if (!endpoint) throw new Error("The menu backend is not configured.");
  const headers = appwrite ? { "X-Appwrite-Project": appwrite.projectId } : { apikey: config.supabasePublishableKey };
  async function request(path, photo = false) {
    const response = await fetcher(endpoint + path, {
      headers,
      signal: AbortSignal.timeout(30000),
      redirect: "error",
    });
    if (!response.ok) throw new Error(`Menu export failed: HTTP ${response.status}`);
    const limit = photo ? 5242880 : 10485760;
    if (Number(response.headers.get("content-length")) > limit) throw new Error("Export response too large.");
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > limit) throw new Error("Export response too large.");
    return photo ? bytes : JSON.parse(bytes.toString("utf8"));
  }
  async function rows(table, query) {
    const result = [];
    for (let offset = 0; ; offset += 500) {
      const batch = await request(`/rest/v1/${table}?${query}&limit=500&offset=${offset}`);
      if (!Array.isArray(batch)) throw new Error("Invalid catalogue response.");
      result.push(...batch);
      if (batch.length < 500) return result;
      if (result.length >= 10000) throw new Error("Catalogue exceeds export limit.");
    }
  }
  async function catalogue() {
    if (appwrite) return readAppwriteCatalogue(request);
    const categories = await rows("categories", "select=id,name,sort_order&is_visible=eq.true&order=sort_order,id");
    const dishes = await rows("dishes", "select=id,category_id,name,description,price_kopecks,image_path,sort_order&is_visible=eq.true&archived_at=is.null&order=sort_order,id");
    return { categories, dishes };
  }
  const first = await catalogue();
  const photos = new Map();
  const paths = new Map();
  for (const dish of first.dishes) {
    const path = dish.image_path;
    if (!path || paths.has(path)) continue;
    if (/^img\/[0-9]+\.(jpg|jpeg|png|webp)$/.test(path)) {
      await readFile(new URL(path, root)); // Missing photos fail the export, preserving the previous release.
      paths.set(path, path);
    } else {
      if (!/^dishes\/[a-f0-9-]+\/[a-f0-9-]+\.(jpg|jpeg|png|webp)$/.test(path)) throw new Error("Unsafe photo path.");
      const photoPath = appwrite ? appwritePhotoPath(path) : `/storage/v1/object/public/menu-photos/${path}`;
      const bytes = await request(photoPath, true);
      const extension = bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ? "jpg"
        : bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? "png"
        : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP" ? "webp" : null;
      if (!extension) throw new Error("Invalid photo bytes.");
      const local = `img/published/${createHash("sha256").update(bytes).digest("hex")}.${extension}`;
      photos.set(local, bytes);
      paths.set(path, local);
    }
  }
  // Avoid publishing a mixture if an administrator changed the menu during export.
  if (json(first) !== json(await catalogue())) throw new Error("Menu changed during export; retry on the next run.");
  const menu = first.categories.map((category) => ({
    id: category.id,
    name: category.name,
    items: first.dishes.filter((dish) => dish.category_id === category.id).map((dish) => ({
      id: dish.id,
      name: dish.name,
      description: dish.description,
      price_kopecks: dish.price_kopecks,
      image: paths.get(dish.image_path) || "",
      ...(paths.get(dish.image_path)?.startsWith("img/published/") ? { image_source: dish.image_path } : {}),
    })),
  })).filter((category) => category.items.length);
  const snapshot = new URL("src/data/published-menu.json", root);
  const output = json(menu);
  const previous = await readFile(snapshot, "utf8").catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  await mkdir(new URL("img/published/", root), { recursive: true });
  for (const [path, bytes] of photos) await writeFile(new URL(path, root), bytes);
  if (previous !== output) {
    await writeFile(new URL("src/data/published-menu.json.tmp", root), output);
    await rename(new URL("src/data/published-menu.json.tmp", root), snapshot);
  }
  // Keep old photo files for cached pages and rollback; never remove a live asset here.
  return { changed: previous !== output, dishes: first.dishes.length, photos: photos.size };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(await syncMenu());
}

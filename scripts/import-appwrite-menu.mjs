import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { validateAppwriteConfig, validatePublicConfig } from "../src/backend/config.mjs";
import { appwritePhotoId, appwritePhotoPath, menuDatabase, menuPhotos } from "../src/backend/appwrite-menu.mjs";

const [snapshotFile, projectId, endpoint] = process.argv.slice(2);
const target = validateAppwriteConfig({ appwrite: { endpoint, projectId } });
const key = process.env.EASY_MENU_APPWRITE_API_KEY;
if (!snapshotFile || !key) throw new Error("Provide a snapshot file, project ID, endpoint and EASY_MENU_APPWRITE_API_KEY.");
const snapshot = JSON.parse(await readFile(snapshotFile, "utf8"));
const source = validatePublicConfig(JSON.parse(await readFile(new URL("../config/public.json", import.meta.url), "utf8")));

const categories = new Map(snapshot.categories.map(row => [row.id, row]));
const dishes = new Set(snapshot.dishes.map(row => row.id));
if (categories.size !== snapshot.categories.length || dishes.size !== snapshot.dishes.length ||
    snapshot.dishes.some(row => !categories.has(row.category_id)))
  throw new Error("The snapshot has duplicate IDs or missing categories.");
for (const { id } of snapshot.dishes) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/.test(id)) throw new Error("Invalid catalogue ID.");
}
const categoryRowId = slug => "cat-" + createHash("sha256").update(slug).digest("hex").slice(0, 32);

async function appwrite(path, { method = "GET", data, expected = [200] } = {}) {
  const headers = { "X-Appwrite-Project": target.projectId, "X-Appwrite-Key": key };
  if (data && !(data instanceof FormData)) headers["Content-Type"] = "application/json";
  const response = await fetch(target.endpoint + path, {
    method,
    headers,
    body: data instanceof FormData ? data : JSON.stringify(data),
    signal: AbortSignal.timeout(30000),
    redirect: "error",
  });
  if (!expected.includes(response.status)) throw new Error(`${method} ${path}: HTTP ${response.status}.`);
  return response;
}

async function uploadPhoto(path) {
  const fileId = appwritePhotoId(path);
  if (!fileId) throw new Error("Invalid source photo path.");
  const original = await fetch(`${source.supabaseUrl}/storage/v1/object/public/menu-photos/${path}`, {
    headers: { apikey: source.supabasePublishableKey },
    signal: AbortSignal.timeout(30000),
    redirect: "error",
  });
  if (!original.ok) throw new Error(`Source photo: HTTP ${original.status}.`);
  if (Number(original.headers.get("content-length")) > 5242880) throw new Error("Source photo is too large.");
  const bytes = Buffer.from(await original.arrayBuffer());
  if (bytes.length > 5242880) throw new Error("Source photo is too large.");
  const form = new FormData();
  form.set("fileId", fileId);
  form.set("file", new Blob([bytes], { type: original.headers.get("content-type") ?? "" }), path.split("/").at(-1));
  const uploaded = await appwrite(`/storage/buckets/${menuPhotos}/files`, {
    method: "POST", data: form, expected: [201, 409],
  });
  if (uploaded.status === 409) {
    const existing = await appwrite(appwritePhotoPath(path));
    if (!bytes.equals(Buffer.from(await existing.arrayBuffer()))) throw new Error("Existing photo differs from source.");
  }
}

async function writeRow(table, id, data, visible) {
  await appwrite(`/tablesdb/${menuDatabase}/tables/${table}/rows/${id}`, {
    method: "PUT",
    data: { data, permissions: visible ? ['read("any")'] : [] },
    expected: [200, 201],
  });
}

const photos = new Set();
for (const { image_path } of snapshot.dishes) {
  if (image_path && !/^img\/[0-9]+\.(?:jpe?g|png|webp)$/.test(image_path)) photos.add(image_path);
}
for (const path of photos) await uploadPhoto(path);
for (const { id, name, sort_order, is_visible } of snapshot.categories)
  await writeRow("categories", categoryRowId(id), { slug: id, name, sort_order, is_visible }, is_visible);
for (const row of snapshot.dishes) {
  const { id, name, description, category_id, sort_order, is_visible, image_path, price_kopecks, archived_at } = row;
  const visible = is_visible && !archived_at && categories.get(category_id).is_visible;
  await writeRow("dishes", id, {
    name, description, category_id, sort_order, is_visible, image_path, price_kopecks,
    archived_at: archived_at ? new Date(archived_at).toISOString() : null,
  }, visible);
}
console.log(`Imported ${categories.size} categories, ${dishes.size} dishes and ${photos.size} photos.`);

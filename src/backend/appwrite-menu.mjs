export const menuDatabase = "easy-menu";
export const menuTeam = "menu-admins";
export const menuPhotos = "menu-photos";

export function appwritePhotoId(path) {
  return /^dishes\/[a-f0-9-]+\/([a-f0-9-]+)\.(?:jpe?g|png|webp)$/i.exec(path)?.[1];
}

export function appwritePhotoPath(path) {
  const fileId = appwritePhotoId(path);
  if (!fileId) throw new Error("Invalid Appwrite photo path.");
  return `/storage/buckets/${menuPhotos}/files/${fileId}/view`;
}

export function normalizeAppwriteRow({ $id, $updatedAt, $permissions, $tableId, $databaseId, $createdAt, $sequence, slug, ...fields }) {
  return { ...fields, id: slug ?? $id, updated_at: $updatedAt };
}

export function menuOrder(first, second) {
  return first.sort_order - second.sort_order || first.id.localeCompare(second.id);
}

export async function readAppwriteCatalogue(request) {
  async function readTable(table) {
    const result = [];
    for (let offset = 0; offset < 10000; offset += 100) {
      const queries = new URLSearchParams([
        ["queries[]", JSON.stringify({ method: "limit", values: [100] })],
        ["queries[]", JSON.stringify({ method: "offset", values: [offset] })],
        ["queries[]", JSON.stringify({ method: "orderAsc", attribute: "$id" })],
      ]);
      const { rows } = await request(`/tablesdb/${menuDatabase}/tables/${table}/rows?${queries}`);
      if (!Array.isArray(rows)) throw new Error("Invalid catalogue response.");
      result.push(...rows.map(normalizeAppwriteRow));
      if (rows.length < 100) return result.sort(menuOrder);
    }
    throw new Error("Catalogue exceeds export limit.");
  }
  const [allCategories, allDishes] = await Promise.all([readTable("categories"), readTable("dishes")]);
  const categories = allCategories.filter(category => category.is_visible);
  const visibleCategories = new Set(categories.map(category => category.id));
  const dishes = allDishes.filter(dish => dish.is_visible && !dish.archived_at && visibleCategories.has(dish.category_id));
  return { categories, dishes };
}

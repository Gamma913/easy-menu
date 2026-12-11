import { Account, Client, Permission, Query, Role, Storage, TablesDB, Teams } from "appwrite";
import {
  appwritePhotoId, menuDatabase, menuOrder, menuPhotos, menuTeam, normalizeAppwriteRow,
} from "./appwrite-menu.mjs";

const publicRead = visible => visible ? [Permission.read(Role.any())] : [];
const conflict = () => Object.assign(new Error("Dish was not updated"), { code: "PGRST116" });

export function getAppwriteAdmin({ endpoint, projectId, instantPublication }, assetBase) {
  const client = new Client().setEndpoint(endpoint).setProject(projectId);
  const account = new Account(client);
  const teams = new Teams(client);
  const tables = new TablesDB(client);
  const storage = new Storage(client);
  const dishTable = { databaseId: menuDatabase, tableId: "dishes" };
  let onSessionChange;

  async function getSession() {
    try { return await account.get(); }
    catch (error) {
      if (error.code === 401) return null;
      throw error;
    }
  }

  async function dishPermissions(dish) {
    if (!dish.is_visible || dish.archived_at) return [];
    const categories = await tables.listRows({
      databaseId: menuDatabase,
      tableId: "categories",
      queries: [Query.equal("slug", dish.category_id), Query.limit(1)],
      total: false,
    });
    const category = categories.rows[0];
    if (!category) throw new Error("Категория блюда не найдена. Обновите список и попробуйте ещё раз.");
    return publicRead(category.is_visible);
  }

  return {
    name: "Appwrite",
    getSession,
    onSessionChange(listener) { onSessionChange = listener; },
    async signIn(credentials) {
      await account.createEmailPasswordSession(credentials);
      onSessionChange(await getSession());
    },
    async signOut() {
      await account.deleteSession({ sessionId: "current" });
      onSessionChange(null);
    },
    async isAdmin() {
      try {
        await teams.get({ teamId: menuTeam });
        return true;
      } catch (error) {
        if ([401, 403, 404].includes(error.code)) return false;
        throw error;
      }
    },
    async publicationStatus() {
      return { enabled: instantPublication };
    },
    async list(tableId, signal) {
      const rows = [];
      for (let offset = 0; offset < 10000; offset += 100) {
        signal.throwIfAborted();
        const page = await tables.listRows({
          databaseId: menuDatabase,
          tableId,
          queries: [Query.limit(100), Query.offset(offset), Query.orderAsc("$id")],
          total: false,
        });
        rows.push(...page.rows.map(normalizeAppwriteRow));
        if (page.rows.length < 100) return rows.sort(menuOrder);
      }
      throw new Error("Catalogue exceeds the limit.");
    },
    async updateDish(dish, data) {
      const target = { ...dishTable, rowId: dish.id };
      const permissions = await dishPermissions({ ...dish, ...data });
      const { $id: transactionId } = await tables.createTransaction();
      try {
        await tables.updateRow({
          ...target, data, transactionId, permissions,
        });
        const current = await tables.getRow(target);
        if (current.$updatedAt !== dish.updated_at) throw conflict();
        await tables.updateTransaction({ transactionId, commit: true });
      } catch (error) {
        await tables.updateTransaction({ transactionId, rollback: true }).catch(() => {});
        if (error.type === "transaction_conflict" || error.code === 404) throw conflict();
        throw error;
      }
    },
    async addDish(rowId, data) {
      await tables.createRow({ ...dishTable, rowId, data, permissions: await dishPermissions(data) });
    },
    async uploadPhoto(path, photo) {
      const fileId = appwritePhotoId(path);
      if (!fileId) throw new Error("Invalid Appwrite photo path.");
      const file = new File([photo], path.split("/").at(-1), { type: photo.type });
      await storage.createFile({ bucketId: menuPhotos, fileId, file, permissions: [] });
    },
    async removePhoto(path) {
      const fileId = appwritePhotoId(path);
      if (fileId) await storage.deleteFile({ bucketId: menuPhotos, fileId });
    },
    photoUrl(path) {
      if (/^img\/[\w.-]+\.(jpg|jpeg|png|webp)$/i.test(path)) return new URL(path, assetBase).href;
      const fileId = appwritePhotoId(path);
      return fileId ? storage.getFileView({ bucketId: menuPhotos, fileId }) : null;
    },
  };
}

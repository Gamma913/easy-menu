import { getClient, imageUrl, check } from "./client.mjs";

export function getSupabaseAdmin(assetBase) {
  const client = getClient({ admin: true });
  if (!client) return null;
  const photos = client.storage.from("menu-photos");
  return {
    name: "Supabase",
    async getSession() {
      return check(await client.auth.getSession()).session;
    },
    onSessionChange(listener) {
      client.auth.onAuthStateChange((event, session) => {
        if (event !== "TOKEN_REFRESHED" && event !== "INITIAL_SESSION")
          setTimeout(() => listener(session), 0);
      });
    },
    async signIn(credentials) {
      check(await client.auth.signInWithPassword(credentials));
    },
    async signOut() {
      check(await client.auth.signOut());
    },
    isAdmin: async signal => check(await client.rpc("is_menu_admin", {}, { get: true }).abortSignal(signal)),
    async publicationStatus() {
      return check(await client.rpc("menu_publication_status", {}, { get: true }).abortSignal(AbortSignal.timeout(5000)));
    },
    list: (table, signal) =>
      client.from(table).select("*").order("sort_order").order("id").abortSignal(signal).then(check),
    async updateDish(dish, changes) {
      const rows = check(await client.rpc("update_menu_dish", {
        dish_id: dish.id,
        expected_updated_at: dish.updated_at,
        changes,
      }));
      if (!rows.length)
        throw Object.assign(new Error("Dish was not updated"), { code: "PGRST116" });
    },
    async addDish(id, payload) {
      check(await client.from("dishes").insert({ id, ...payload }).select().single());
    },
    async uploadPhoto(path, photo) {
      check(await photos.upload(path, photo, {
        contentType: "image/webp",
        cacheControl: "31536000",
        upsert: false,
      }));
    },
    removePhoto: path => photos.remove([path]),
    photoUrl: path => imageUrl(client, path, assetBase),
  };
}

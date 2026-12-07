import { createClient } from "@supabase/supabase-js";
import { validatePublicConfig } from "./config.mjs";

export function getClient({ admin = false } = {}) {
  const config = validatePublicConfig(window.EASY_MENU_CONFIG);
  if (!config.supabaseUrl) return null;
  return createClient(config.supabaseUrl, config.supabasePublishableKey, {
    auth: {
      persistSession: admin,
      autoRefreshToken: admin,
      detectSessionInUrl: false,
      storageKey: "easy-menu-admin-session",
    },
  });
}

export function imageUrl(client, path, assetBase) {
  if (!path) return null;
  if (/^img\/[\w.-]+\.(jpg|jpeg|png|webp)$/i.test(path))
    return new URL(path, assetBase).href;
  if (!/^dishes\/[\w-]+\/[\w-]+\.(jpg|jpeg|png|webp)$/i.test(path)) return null;
  return client.storage.from("menu-photos").getPublicUrl(path).data.publicUrl;
}

export function check(result) {
  if (result.error) throw result.error;
  return result.data;
}

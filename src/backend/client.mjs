import { createClient } from "@supabase/supabase-js";
import { validatePublicConfig } from "./config.mjs";

function adminFetch(input, init) {
  const { pathname } = new URL(input instanceof Request ? input.url : input);
  if (pathname.startsWith("/auth/v1/")) {
    const timeout = AbortSignal.timeout(10000);
    const callerSignal = init?.signal ?? (input instanceof Request ? input.signal : null);
    const signal = callerSignal ? AbortSignal.any([callerSignal, timeout]) : timeout;
    return fetch(input, { ...init, signal });
  }
  if (pathname.startsWith("/rest/v1/") && init?.method === "GET") {
    return fetch(input, { ...init, cache: "no-store" });
  }
  return fetch(input, init);
}

export function getClient({ admin = false } = {}) {
  const config = validatePublicConfig(window.EASY_MENU_CONFIG);
  if (!config.supabaseUrl) return null;
  const apiUrl = admin ? config.adminApiUrl ?? config.supabaseUrl : config.supabaseUrl;
  return createClient(apiUrl, config.supabasePublishableKey, {
    ...(admin ? { global: { fetch: adminFetch } } : {}),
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

export function validateAppwriteConfig(config) {
  if (!config?.appwrite) return null;
  const { endpoint, projectId } = config.appwrite;
  if (!/^https:\/\/[a-z0-9-]+\.cloud\.appwrite\.io\/v1$/.test(endpoint) ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/.test(projectId))
    throw new Error("Укажите региональный HTTPS-адрес API и ID проекта Appwrite.");
  return { endpoint, projectId, instantPublication: config.appwrite.instantPublication === true };
}

export function validatePublicConfig(config) {
  const url = String(config?.supabaseUrl || "").trim();
  const key = String(config?.supabasePublishableKey || "").trim();
  if (!url && !key) return { supabaseUrl: "", supabasePublishableKey: "" };
  if (!url || !key)
    throw new Error("Укажите URL проекта и публичный ключ Supabase.");
  const parsed = new URL(url);
  if (
    parsed.protocol !== "https:" &&
    !(
      parsed.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(parsed.hostname)
    )
  ) {
    throw new Error("Для Supabase требуется HTTPS.");
  }
  if (key.startsWith("sb_secret_"))
    throw new Error(
      "Секретный ключ нельзя публиковать. Используйте publishable key.",
    );
  if (!key.startsWith("sb_publishable_")) {
    try {
      const payload = JSON.parse(
        atob(key.split(".")[1].replaceAll("-", "+").replaceAll("_", "/")),
      );
      if (payload.role !== "anon") throw new Error();
    } catch {
      throw new Error(
        "Нужен публичный publishable или anon ключ. Секретные ключи запрещены.",
      );
    }
  }
  return { supabaseUrl: parsed.origin, supabasePublishableKey: key };
}

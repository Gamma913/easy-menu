export default async ({ req, res, log, error }) => {
  const event = req.headers["x-appwrite-event"] ?? "";
  const dishChanged = /^tablesdb\.easy-menu\.tables\.dishes\.rows\.[^.]+\.(?:create|update|delete)$/.test(event);
  if (req.headers["x-appwrite-trigger"] !== "event" || !dishChanged)
    return res.json({ dispatched: false });

  const token = process.env.EASY_MENU_GITHUB_ACTIONS_TOKEN;
  if (!token) {
    error("GitHub Actions token is missing.");
    return res.json({ dispatched: false }, 503);
  }
  try {
    const response = await fetch("https://api.github.com/repos/Gamma913/easy-menu/actions/workflows/pages.yml/dispatches", {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": "Easy-Menu-Publication",
      },
      body: JSON.stringify({ ref: "main" }),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      error(`GitHub dispatch returned HTTP ${response.status}.`);
      return res.json({ dispatched: false }, 502);
    }
    log("Queued menu publication.");
    return res.json({ dispatched: true });
  } catch {
    error("GitHub dispatch request did not complete.");
    return res.json({ dispatched: false }, 502);
  }
};

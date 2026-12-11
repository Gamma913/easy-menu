import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { renderMenuPage } from "../src/menu/render.mjs";
import { validateAppwriteConfig, validatePublicConfig } from "../src/backend/config.mjs";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");
const [
  template,
  siteText,
  menuText,
  images,
  css,
  script,
  adminTemplate,
  adminCss,
  configText,
] = await Promise.all([
  read("src/menu/page.html"),
  read("src/data/site.json"),
  read("src/data/published-menu.json"),
  readdir(new URL("img/", root), { recursive: true }),
  read("styles/menu.css"),
  read("scripts/menu.js"),
  read("src/admin/page.html"),
  read("styles/admin.css"),
  read("config/public.json"),
]);
const rawConfig = JSON.parse(configText);
const config = validatePublicConfig(rawConfig);
const appwrite = validateAppwriteConfig(rawConfig);
const siteConfig = appwrite ? { ...config, appwrite } : config;
const configScript = `window.EASY_MENU_CONFIG = ${JSON.stringify(siteConfig)};\n`;
async function bundle(entry, options = {}) {
  const result = await build({
    absWorkingDir: fileURLToPath(root),
    entryPoints: [entry],
    bundle: true,
    minify: true,
    format: "iife",
    platform: "browser",
    target: "es2022",
    write: false,
    legalComments: "eof",
    ...options,
  });
  return result.outputFiles[0].text;
}
const adminBundle = await bundle("src/admin/app.mjs");
const livePreview = await bundle("src/menu/live-preview.mjs", {
  format: "esm",
  define: { EASY_MENU_PREVIEW_CONFIG: JSON.stringify(siteConfig) },
});
const realtime = await bundle("src/menu/realtime.mjs", {
  format: "esm",
  define: { EASY_MENU_PREVIEW_CONFIG: JSON.stringify({ appwrite }) },
});
const version = (values) =>
  createHash("sha256").update(values.join("")).digest("hex").slice(0, 12);
const assetVersion = version([css, script, menuText, livePreview, realtime]);
const publishedMenu = JSON.parse(menuText);
const availableImages = new Set(images.map((name) => `img/${name.replaceAll('\\', '/')}`));
for (const category of publishedMenu) {
  for (const dish of category.items) {
    if (dish.photo_url || (dish.image && (!/^img\/(?:[0-9]+\.(?:jpg|jpeg|png|webp)|published\/[a-f0-9]{64}\.(?:jpg|png|webp))$/.test(dish.image) || !availableImages.has(dish.image))))
      throw new Error(`Missing or unsafe published photo: ${dish.image}`);
  }
}
const output = renderMenuPage(
  template,
  {
    ...JSON.parse(siteText),
    menuSource: appwrite ? "live" : "static",
  },
  publishedMenu,
  availableImages,
  assetVersion,
);
const adminOutput = adminTemplate.replaceAll(
  "{{assetVersion}}",
  version([adminCss, adminBundle, configScript]),
);
const generated = {
  "index.html": output,
  "admin/index.html": adminOutput,
  "config.js": configScript,
  "scripts/admin.bundle.js": adminBundle,
  "scripts/live-preview.bundle.js": livePreview,
  "scripts/realtime.bundle.js": realtime,
};

if (process.argv.includes("--check")) {
  for (const [path, content] of Object.entries(generated)) {
    if ((await read(path)) !== content)
      throw new Error(`${path} is outdated. Run npm run build.`);
  }
  console.log("Generated site and admin files are up to date.");
} else {
  await mkdir(new URL("admin/", root), { recursive: true });
  await Promise.all(
    Object.entries(generated).map(([path, content]) =>
      writeFile(new URL(path, root), content),
    ),
  );
  await Promise.all([
    writeFile(new URL(".nojekyll", root), ""),
    rm(new URL("2/", root), { recursive: true, force: true }),
    rm(new URL("Easy_menu.html", root), { force: true }),
    rm(new URL("scripts/menu-data.bundle.js", root), { force: true }),
  ]);
  const destination = new URL("dist/", root);
  await rm(destination, { recursive: true, force: true });
  await Promise.all(
    ["scripts/", "styles/", "admin/"].map((path) =>
      mkdir(new URL(path, destination), { recursive: true }),
    ),
  );
  await Promise.all([
    ...Object.entries(generated).map(([path, content]) =>
      writeFile(new URL(path, destination), content),
    ),
    writeFile(new URL(".nojekyll", destination), ""),
    cp(new URL("THIRD_PARTY_NOTICES.txt", root), new URL("THIRD_PARTY_NOTICES.txt", destination)),
    cp(new URL("img/", root), new URL("img/", destination), {
      recursive: true,
    }),
    ...["menu.css", "admin.css"].map((path) =>
      cp(
        new URL(`styles/${path}`, root),
        new URL(`styles/${path}`, destination),
      ),
    ),
    cp(
      new URL("scripts/menu.js", root),
      new URL("scripts/menu.js", destination),
    ),
  ]);
  console.log("Built the menu, admin panel and dist/ (GitHub Pages).");
}

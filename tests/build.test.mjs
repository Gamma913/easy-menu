import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("build publishes only the main menu and removes obsolete pages", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "easy-menu-build-"));
  try {
    const root = new URL("../", import.meta.url);
    for (const directory of ["src", "scripts", "styles", "config"]) {
      await cp(new URL(`${directory}/`, root), join(temporary, directory), {
        recursive: true,
      });
    }
    await symlink(
      new URL("node_modules/", root),
      join(temporary, "node_modules"),
      "dir",
    );
    await cp(new URL("THIRD_PARTY_NOTICES.txt", root), join(temporary, "THIRD_PARTY_NOTICES.txt"));
    await cp(new URL("img/", root), join(temporary, "img"), { recursive: true });
    await writeFile(join(temporary, "CNAME"), "example.invalid");
    await mkdir(join(temporary, "2"));
    await writeFile(join(temporary, "2/index.html"), "obsolete");
    await writeFile(join(temporary, "Easy_menu.html"), "obsolete");
    const run = (...args) =>
      execFileSync(
        process.execPath,
        [join(temporary, "scripts/build.mjs"), ...args],
        { stdio: "pipe" },
      );
    run();
    const dist = join(temporary, "dist");
    assert.deepEqual((await readdir(dist)).sort(), [
      ".nojekyll",
      "THIRD_PARTY_NOTICES.txt",
      "admin",
      "config.js",
      "img",
      "index.html",
      "scripts",
      "styles",
    ]);
    assert.deepEqual((await readdir(join(dist, "scripts"))).sort(), [
      "admin.bundle.js",
      "live-preview.bundle.js",
      "menu.js",
      "realtime.bundle.js",
    ]);
    assert.deepEqual((await readdir(join(dist, "styles"))).sort(), [
      "admin.css",
      "menu.css",
    ]);
    assert.ok(!(await readdir(temporary)).includes("2"));
    assert.ok(!(await readdir(temporary)).includes("Easy_menu.html"));
    const page = await readFile(join(dist, "index.html"), "utf8");
    assert.equal(page, await readFile(join(temporary, "index.html"), "utf8"));
    const snapshot = JSON.parse(await readFile(join(temporary, 'src/data/published-menu.json'), 'utf8'));
    assert.equal((page.match(/data-name=/g) || []).length, snapshot.reduce((count, category) => count + category.items.length, 0));
    const config = JSON.parse(await readFile(join(temporary, "config/public.json"), "utf8"));
    assert.ok(page.includes(`data-menu-source="${config.appwrite ? "live" : "static"}"`));
    assert.ok(!page.includes('supabase'));
    assert.ok(!page.includes('menu-data.bundle.js'));
    assert.ok(!page.includes('live-preview.bundle.js'));
    assert.ok(!page.includes('config.js'));
    assert.ok(!page.includes('remote-status'));
    assert.equal(await readFile(join(temporary, ".nojekyll"), "utf8"), "");
    assert.ok(!page.includes("CI and Pages"));
    assert.ok(!page.includes("Easy_menu.html"));
    assert.ok(!page.includes('href="2/"'));
    for (const asset of ["styles/menu.css", "scripts/menu.js"]) {
      assert.ok(page.includes(`"./${asset}`));
      assert.equal(
        new URL(asset, "https://gamma913.github.io/easy-menu/").pathname,
        `/easy-menu/${asset}`,
      );
      assert.ok((await readFile(join(dist, asset))).length > 0);
    }
    run("--check");
    await writeFile(join(temporary, "index.html"), "outdated");
    assert.throws(() => run("--check"), /outdated/);
    await mkdir(join(dist, "2"));
    await writeFile(join(dist, "Easy_menu.html"), "obsolete");
    run();
    assert.ok(!(await readdir(dist)).includes("2"));
    assert.ok(!(await readdir(dist)).includes("Easy_menu.html"));
    run("--check");
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

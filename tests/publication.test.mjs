import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import test from "node:test";
import { syncMenu } from "../scripts/sync-menu.mjs";

test("publication copies Storage photos locally, preserves prices and supports removals", async () => {
  const dir = await mkdtemp(join(tmpdir(), "menu-publication-"));
  const root = pathToFileURL(dir + "/");
  try {
    for (const path of ["config", "src/data", "img"]) await mkdir(join(dir, path), { recursive: true });
    await writeFile(join(dir, "config/public.json"), JSON.stringify({ supabaseUrl: "https://example.supabase.co", supabasePublishableKey: "sb_publishable_test" }));
    await writeFile(join(dir, "src/data/published-menu.json"), "[]\n");
    await writeFile(join(dir, "img/1.jpg"), "existing original");
    const bytes = Buffer.from([255,216,255,1,2,3]);
    const remotePath = "dishes/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.jpg";
    let rows = [
      {id:"one", category_id:"soups", name:"Суп", description:"<fresh>", price_kopecks:25050, image_path:remotePath},
      {id:"two", category_id:"soups", name:"Без фото", description:"", price_kopecks:0, image_path:null},
      {id:"three", category_id:"soups", name:"Исходное фото", description:"", price_kopecks:null, image_path:"img/1.jpg"},
    ];
    let mode = "ok", categoryReads = 0;
    const fetcher = async (url, options) => {
      assert.equal(options.headers.apikey, "sb_publishable_test");
      assert.equal(options.redirect, "error");
      const u = new URL(url);
      if (mode === "offline") throw new Error("offline");
      if (u.pathname === "/rest/v1/categories") {
        categoryReads++;
        assert.equal(u.searchParams.get("is_visible"), "eq.true");
        return Response.json([{id:"soups", name:mode === "race" && categoryReads % 2 === 0 ? "Changed" : "Супы"}]);
      }
      if (u.pathname === "/rest/v1/dishes") {
        assert.equal(u.searchParams.get("is_visible"), "eq.true");
        assert.equal(u.searchParams.get("archived_at"), "is.null");
        return Response.json(rows);
      }
      assert.equal(u.pathname, "/storage/v1/object/public/menu-photos/" + remotePath);
      return mode === "missing" ? new Response("missing", {status:404})
        : new Response(mode === "invalid" ? "not an image" : bytes);
    };
    const result = await syncMenu({root, fetcher});
    assert.equal(result.changed, true);
    const photo = `img/published/${createHash("sha256").update(bytes).digest("hex")}.jpg`;
    assert.deepEqual(await readFile(join(dir, photo)), bytes);
    const good = await readFile(join(dir,"src/data/published-menu.json"),"utf8");
    const menu = JSON.parse(good);
    assert.equal(menu[0].items[0].image,photo);
    assert.equal(menu[0].items[0].price_kopecks,25050);
    assert.equal(menu[0].items[1].price_kopecks,0);
    assert.equal(menu[0].items[1].image,"");
    assert.equal(menu[0].items[2].image,"img/1.jpg");
    assert.ok(!good.includes("supabase"));
    assert.equal((await syncMenu({root,fetcher})).changed,false);
    for (mode of ["offline","missing","invalid","race"]) {
      categoryReads = 0;
      await assert.rejects(syncMenu({root,fetcher}));
      assert.equal(await readFile(join(dir,"src/data/published-menu.json"),"utf8"),good);
    }
    mode="ok";rows=[];
    assert.equal((await syncMenu({root,fetcher})).changed,true);
    assert.deepEqual(JSON.parse(await readFile(join(dir,"src/data/published-menu.json"),"utf8")),[]);
    assert.deepEqual(await readFile(join(dir,photo)),bytes); // Cached pages retain their photos.
  } finally { await rm(dir,{recursive:true,force:true}); }
});

test("Appwrite publication exports only visible dishes with local photo copies", async () => {
  const dir = await mkdtemp(join(tmpdir(), "appwrite-publication-"));
  const root = pathToFileURL(dir + "/");
  try {
    for (const path of ["config", "src/data"]) await mkdir(join(dir, path), { recursive: true });
    await writeFile(join(dir, "config/public.json"), JSON.stringify({
      appwrite: { endpoint: "https://fra.cloud.appwrite.io/v1", projectId: "test-menu" },
    }));
    const bytes = Buffer.from([255, 216, 255, 1, 2, 3]);
    const photoId = "22222222-2222-4222-8222-222222222222";
    const photoPath = `dishes/11111111-1111-4111-8111-111111111111/${photoId}.jpg`;
    const category = { $id: "cat-123", slug: "супы", name: "Супы", is_visible: true, sort_order: 0 };
    const dish = { $id: "visible", category_id: "супы", name: "Суп", is_visible: true,
      sort_order: 1, image_path: photoPath, price_kopecks: 25000, archived_at: null };
    const fetcher = async (url, options) => {
      assert.deepEqual(options.headers, { "X-Appwrite-Project": "test-menu" });
      const { pathname } = new URL(url);
      if (pathname.endsWith("/categories/rows")) return Response.json({ rows: [category] });
      if (pathname.endsWith("/dishes/rows")) return Response.json({ rows: [
        { ...dish, $id: "archived", archived_at: "2026-12-11T00:00:00Z" },
        { ...dish, $id: "hidden", is_visible: false },
        dish,
      ] });
      assert.equal(pathname, `/v1/storage/buckets/menu-photos/files/${photoId}/view`);
      return new Response(bytes);
    };
    const result = await syncMenu({ root, fetcher });
    assert.deepEqual(result, { changed: true, dishes: 1, photos: 1 });
    const [group] = JSON.parse(await readFile(join(dir, "src/data/published-menu.json"), "utf8"));
    assert.equal(group.id, "супы");
    assert.deepEqual(group.items.map(row => row.id), ["visible"]);
    assert.equal(group.items[0].price_kopecks, 25000);
    assert.equal(group.items[0].image_source, photoPath);
    assert.deepEqual(await readFile(join(dir, group.items[0].image)), bytes);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

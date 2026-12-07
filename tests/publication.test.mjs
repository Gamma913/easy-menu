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

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { validatePublicConfig } from "../src/backend/config.mjs";
import { parsePrice, formatPrice, validateDish } from "../src/backend/dish.mjs";

test("public configuration rejects secret keys and incomplete setup", () => {
  assert.deepEqual(validatePublicConfig({}), {
    supabaseUrl: "",
    supabasePublishableKey: "",
  });
  assert.throws(() =>
    validatePublicConfig({ supabaseUrl: "https://test.supabase.co" }),
  );
  assert.throws(
    () =>
      validatePublicConfig({
        supabaseUrl: "https://test.supabase.co",
        supabasePublishableKey: "sb_secret_example",
      }),
    /Секретный/,
  );
  const jwt = (role) => `header.${btoa(JSON.stringify({ role }))}.signature`;
  assert.throws(() =>
    validatePublicConfig({
      supabaseUrl: "https://test.supabase.co",
      supabasePublishableKey: jwt("service_role"),
    }),
  );
  assert.equal(
    validatePublicConfig({
      supabaseUrl: "https://test.supabase.co",
      supabasePublishableKey: jwt("anon"),
    }).supabaseUrl,
    "https://test.supabase.co",
  );
});

test("prices use integer kopecks, empty price stays absent, and invalid input is rejected", () => {
  assert.equal(parsePrice(""), null);
  assert.equal(parsePrice("250,50"), 25050);
  assert.equal(parsePrice("0"), 0);
  assert.equal(parsePrice("999999.99"), 99999999);
  for (const invalid of ["-1", "1.999", "1e3", "NaN", "1000000"])
    assert.throws(() => parsePrice(invalid));
  assert.equal(formatPrice(null), "");
  assert.ok(formatPrice(25050).includes("250,50"));
  assert.throws(() =>
    validateDish({
      name: " ",
      description: "",
      category_id: "супы",
      price: "",
      sort_order: "0",
    }),
  );
});

test("database RLS protects edits, hidden dishes, admin membership and photo uploads", async () => {
  const db = new PGlite();
  const admin = "11111111-1111-4111-8111-111111111111";
  const guest = "22222222-2222-4222-8222-222222222222";
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid; $$;
      grant usage on schema auth to anon, authenticated;
      grant execute on function auth.uid() to anon, authenticated;
      create schema storage;
      create table storage.buckets (id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects (id uuid primary key default gen_random_uuid(),bucket_id text,name text);
      alter table storage.objects enable row level security;
      grant usage on schema storage to anon, authenticated;
      grant select,insert,update,delete on storage.objects to anon, authenticated;
    `);
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/202612070001_menu.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    const seed = await readFile(
      new URL("../supabase/seed.sql", import.meta.url),
      "utf8",
    );
    await db.exec(seed);
    await db.query("insert into auth.users(id) values ($1),($2)", [
      admin,
      guest,
    ]);
    await db.query("insert into private.menu_admins(user_id) values ($1)", [
      admin,
    ]);
    const count = async () =>
      Number(
        (await db.query("select count(*) as count from public.dishes")).rows[0]
          .count,
      );
    const role = async (name, uid = "") => {
      await db.exec("reset role");
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [
        uid,
      ]);
      await db.exec(`set role ${name}`);
    };
    await role("anon");
    assert.equal(await count(), 56);
    assert.equal(
      (await db.query("select public.is_menu_admin() as allowed")).rows[0]
        .allowed,
      false,
    );
    await assert.rejects(
      db.query(
        "insert into public.dishes(category_id,name) values ('супы','hack')",
      ),
    );
    await assert.rejects(db.query("select * from private.menu_admins"));
    await role("authenticated", guest);
    assert.equal(
      (await db.query("update public.dishes set name='hack' returning id")).rows
        .length,
      0,
    );
    await assert.rejects(
      db.query(
        "insert into public.dishes(category_id,name) values ('супы','hack')",
      ),
    );
    await assert.rejects(
      db.query(
        "insert into storage.objects(bucket_id,name) values ('menu-photos','dishes/11111111/22222222.webp')",
      ),
    );
    await role("authenticated", admin);
    assert.equal(
      (await db.query("select public.is_menu_admin() as allowed")).rows[0]
        .allowed,
      true,
    );
    const original = (
      await db.query(
        "select * from public.dishes where id='00000000-0000-4000-8000-000000000001'",
      )
    ).rows[0];
    await db.query(
      "update public.dishes set is_visible=false,description='Новая порция',price_kopecks=25050 where id=$1",
      [original.id],
    );
    assert.equal(
      (
        await db.query(
          "update public.dishes set name=$1 where id=$2 and updated_at=$3 returning id",
          ["Stale edit", original.id, original.updated_at],
        )
      ).rows.length,
      0,
    );
    await db.query(
      "update public.dishes set archived_at=now() where id='00000000-0000-4000-8000-000000000002'",
    );
    await db.query(
      "update public.categories set is_visible=false where id='боулы'",
    );
    assert.equal(await count(), 56);
    await db.query(
      "insert into storage.objects(bucket_id,name) values ('menu-photos','dishes/11111111/22222222.webp')",
    );
    await assert.rejects(
      db.query(
        "insert into storage.objects(bucket_id,name) values ('another-bucket','dishes/11111111/22222222.webp')",
      ),
    );
    await assert.rejects(
      db.query(
        "insert into public.dishes(category_id,name,price_kopecks) values ('супы','invalid',-1)",
      ),
    );
    await assert.rejects(db.query("delete from private.menu_admins"));
    await role("anon");
    assert.equal(await count(), 50);
    await role("authenticated", guest);
    assert.equal(await count(), 50);
    assert.equal(
      (await db.query("select * from storage.objects")).rows.length,
      0,
    );
    await role("authenticated", admin);
    await db.query(
      "update public.dishes set name='Сохранённое изменение' where id=$1",
      [original.id],
    );
    await db.exec("reset role");
    await db.exec(seed);
    assert.equal(
      (
        await db.query("select name from public.dishes where id=$1", [
          original.id,
        ])
      ).rows[0].name,
      "Сохранённое изменение",
    );
  } finally {
    await db.close();
  }
});

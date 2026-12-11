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

    await db.exec(await readFile(new URL('../supabase/migrations/202612110001_update_dish.sql', import.meta.url), 'utf8'));
    const revision = (await db.query('select updated_at::text from public.dishes where id=$1', [original.id])).rows[0].updated_at;
    const saveDish = (version, changes) => db.query(
      'select * from public.update_menu_dish($1, $2, $3)',
      [original.id, version, changes],
    );
    await role('anon');
    await assert.rejects(saveDish(revision, {name: 'No access'}));
    await role('authenticated', guest);
    assert.equal((await saveDish(revision, {name: 'No access'})).rows.length, 0);
    await role('authenticated', admin);
    const saved = (await saveDish(revision, {price_kopecks: null, is_visible: true})).rows[0];
    assert.equal(saved.price_kopecks, null);
    assert.equal(saved.is_visible, true);
    assert.equal(saved.name, 'Сохранённое изменение');
    assert.equal((await saveDish(revision, {name: 'Stale'})).rows.length, 0);
    await role('postgres');

    // Run the real trigger and access rules with a local pg_net/Vault transport stub.
    await db.exec(`
      create schema vault; create schema net;
      create table vault.decrypted_secrets(name text unique, decrypted_secret text);
      create table net.requests(id bigserial primary key, url text, body jsonb, headers jsonb);
      create table net._http_response(id bigint primary key, status_code integer, timed_out boolean, error_msg text);
      create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 1000)
      returns bigint language sql as $$ insert into net.requests(url,body,headers) values(url,body,headers) returning id; $$;
    `);
    const publication = await readFile(new URL('../supabase/migrations/202612090001_publish_menu.sql', import.meta.url), 'utf8');
    await db.exec(publication.replace('create extension if not exists pg_net with schema extensions;', ''));
    await db.exec(await readFile(new URL('../supabase/migrations/202612110002_scope_publication_status.sql', import.meta.url), 'utf8'));
    const publicationState = async () => (await db.query('select public.menu_publication_status() as status')).rows[0].status;
    await role('anon');
    await assert.rejects(publicationState());
    await role('authenticated', guest);
    await assert.rejects(publicationState());
    await assert.rejects(db.exec('select private.dispatch_menu_publication()'));
    await role('authenticated', admin);
    assert.equal((await publicationState()).state, 'fallback');
    await db.exec("update public.dishes set description='Без токена' where id='00000000-0000-4000-8000-000000000001'");
    await role('postgres');
    assert.equal((await db.query('select count(*)::int as n from net.requests')).rows[0].n,0);
    await db.exec("insert into vault.decrypted_secrets values ('easy_menu_github_actions_token','test_token')");
    await role('authenticated',guest);
    await db.exec("update public.dishes set description='No access' where id='00000000-0000-4000-8000-000000000001'");
    await role('postgres');
    assert.equal((await db.query('select count(*)::int as n from net.requests')).rows[0].n,0);
    await role('authenticated',admin);
    await db.exec("update public.dishes set description='Публикуем' where id='00000000-0000-4000-8000-000000000001'");
    assert.equal((await publicationState()).state,'queued');
    assert.ok(!JSON.stringify(await publicationState()).includes('test_token'));
    await assert.rejects(db.exec('select * from private.menu_publication'));
    await assert.rejects(db.exec('select * from vault.decrypted_secrets'));
    await role('postgres');
    const request = (await db.query('select * from net.requests')).rows[0];
    assert.equal(request.url,'https://api.github.com/repos/Gamma913/easy-menu/actions/workflows/pages.yml/dispatches');
    assert.deepEqual(request.body,{ref:'main'});
    assert.equal(request.headers.Authorization,'Bearer test_token');
    await db.query('insert into net._http_response(id,status_code) values ($1,204)',[request.id]);
    await role('authenticated',admin);
    assert.equal((await publicationState()).state,'accepted');
    await role('postgres');
    await db.exec('update net._http_response set status_code=401');
    await role('authenticated',admin);
    assert.equal((await publicationState()).state,'failed');
    await role('postgres');
    await db.exec("create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 1000) returns bigint language plpgsql as $$ begin raise exception 'offline'; end $$;");
    await role('authenticated',admin);
    await db.exec("update public.dishes set description='Сохраняется при сбое' where id='00000000-0000-4000-8000-000000000001'");
    assert.equal((await publicationState()).state,'failed');
    assert.equal((await db.query("select description from public.dishes where id='00000000-0000-4000-8000-000000000001'")).rows[0].description,'Сохраняется при сбое');
  } finally {
    await db.close();
  }
});

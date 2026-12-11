import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createAdminGateway } from "../scripts/admin-gateway.mjs";

test("admin gateway forwards only menu operations, with original credentials and photo bytes", async (t) => {
  const adminOrigin = "https://gamma913.github.io";
  const upstreamOrigin = "https://example.supabase.co";
  const calls = [];
  const server = createAdminGateway({
    adminOrigin,
    supabaseUrl: upstreamOrigin,
    supabasePublishableKey: "sb_publishable_test",
    fetcher: async (url, options) => {
      calls.push({ url, ...options });
      if (url.pathname.endsWith("/dishes")) {
        return Response.json([], { headers: { "content-range": "0-0/0" } });
      }
      if (url.pathname.includes("/public/")) {
        return new Response(new Uint8Array([0, 1, 255]), { headers: { "content-type": "image/webp" } });
      }
      return Response.json({ ok: true }, { status: 201 });
    },
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const gateway = `http://127.0.0.1:${server.address().port}`;
  const headers = { origin: adminOrigin, authorization: "Bearer test-token" };
  const dishes = "/rest/v1/dishes?select=*&order=sort_order";
  const upload = "/storage/v1/object/menu-photos/dishes/dish-id/photo-id.webp";
  const photo = upload.replace("/object/", "/object/public/");
  const read = await fetch(gateway + dishes, { headers });
  assert.equal(read.status, 200);
  assert.equal(read.headers.get("access-control-allow-origin"), adminOrigin);
  assert.equal(read.headers.get("cache-control"), "no-store");
  assert.equal(read.headers.get("content-range"), "0-0/0");
  assert.equal(calls[0].url.href, upstreamOrigin + dishes);
  assert.equal(calls[0].headers.get("authorization"), headers.authorization);
  assert.equal(calls[0].headers.get("apikey"), "sb_publishable_test");

  const preflight = await fetch(gateway + upload, {
    method: "OPTIONS",
    headers: { origin: adminOrigin, "access-control-request-method": "POST" },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-methods"), "POST");
  const body = new Uint8Array([0, 1, 255]);
  const uploaded = await fetch(gateway + upload, {
    method: "POST",
    headers: { ...headers, "content-type": "image/webp" },
    body,
  });
  assert.equal(uploaded.status, 201);
  assert.deepEqual(calls[1].body, Buffer.from(body));
  assert.equal(calls[1].redirect, "manual");
  const downloaded = await fetch(gateway + photo);
  assert.deepEqual(new Uint8Array(await downloaded.arrayBuffer()), body);

  const forbidden = await fetch(gateway + dishes, { headers: { origin: "https://other.example" } });
  assert.equal(forbidden.status, 403);
  assert.equal(forbidden.headers.get("access-control-allow-origin"), null);
  const unsupported = await fetch(gateway + "/auth/v1/signup", { method: "POST", headers });
  assert.equal(unsupported.status, 404);
  assert.equal(calls.length, 3);
});

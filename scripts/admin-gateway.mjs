import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { validatePublicConfig } from "../src/backend/config.mjs";

const requestHeaders = [
  "accept", "accept-profile", "apikey", "authorization", "cache-control",
  "content-profile", "content-type", "prefer", "range", "range-unit",
  "x-client-info", "x-supabase-api-version", "x-upsert",
];
const responseHeaders = ["content-type", "content-range", "preference-applied", "retry-after", "x-supabase-api-version"];
const fixedRoutes = new Map([
  ["/auth/v1/token", ["POST"]],
  ["/auth/v1/logout", ["POST"]],
  ["/auth/v1/user", ["GET"]],
  ["/rest/v1/categories", ["GET"]],
  ["/rest/v1/dishes", ["GET", "POST"]],
  ["/rest/v1/rpc/is_menu_admin", ["GET"]],
  ["/rest/v1/rpc/menu_publication_status", ["GET"]],
  ["/rest/v1/rpc/update_menu_dish", ["POST"]],
  ["/storage/v1/object/menu-photos", ["DELETE"]],
]);
const photoRoute = /^\/storage\/v1\/object\/(public\/)?menu-photos\/dishes\/[\w-]+\/[\w-]+\.(?:jpe?g|png|webp)$/i;

function accepts(method, url, photo) {
  if (photo) return photo[1] ? method === "GET" || method === "HEAD" : method === "POST";
  if (url.pathname === "/auth/v1/token" &&
      !["password", "refresh_token"].includes(url.searchParams.get("grant_type"))) return false;
  return fixedRoutes.get(url.pathname)?.includes(method);
}

function fail(response, status, message) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify({ message }));
}

export function createAdminGateway({ supabaseUrl, supabasePublishableKey, adminOrigin, fetcher = fetch }) {
  const upstreamOrigin = new URL(supabaseUrl).origin;
  return createServer(async (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Vary", "Origin");
    if (request.headers.origin === adminOrigin) {
      response.setHeader("Access-Control-Allow-Origin", adminOrigin);
      response.setHeader("Access-Control-Expose-Headers", responseHeaders.join(", "));
    }

    try {
      const url = new URL(request.url, upstreamOrigin);
      if (url.origin !== upstreamOrigin) return fail(response, 404, "Unknown route");
      if (url.pathname === "/health" && request.method === "GET") return response.writeHead(204).end();

      const photo = url.pathname.match(photoRoute);
      const publicPhoto = photo?.[1] && ["GET", "HEAD"].includes(request.method);
      if (request.headers.origin !== adminOrigin && !(publicPhoto && !request.headers.origin)) {
        return fail(response, 403, "Origin is not allowed");
      }

      const method = request.method === "OPTIONS" ? request.headers["access-control-request-method"] : request.method;
      if (!accepts(method, url, photo)) return fail(response, 404, "Unknown route");
      if (request.method === "OPTIONS") {
        return response.writeHead(204, {
          "Access-Control-Allow-Methods": method,
          "Access-Control-Allow-Headers": requestHeaders.join(", "),
          "Access-Control-Max-Age": "600",
        }).end();
      }

      const signal = AbortSignal.timeout(20000);
      const headers = new Headers({ apikey: supabasePublishableKey });
      for (const name of requestHeaders) {
        if (name !== "apikey" && request.headers[name]) headers.set(name, request.headers[name]);
      }
      let body;
      if (method === "POST" || method === "DELETE") {
        const maxBytes = photo ? 5 * 1024 * 1024 + 64 * 1024 : 64 * 1024;
        if (Number(request.headers["content-length"]) > maxBytes) {
          request.resume();
          return fail(response, 413, "Request is too large");
        }
        const chunks = [];
        let bytes = 0;
        for await (const chunk of request.iterator({ destroyOnReturn: false })) {
          bytes += chunk.length;
          if (bytes > maxBytes) {
            request.resume();
            return fail(response, 413, "Request is too large");
          }
          chunks.push(chunk);
        }
        body = Buffer.concat(chunks, bytes);
      }

      const upstream = await fetcher(url, { method, headers, body, redirect: "manual", signal });
      const redirect = upstream.status >= 300 && upstream.status < 400;
      const invalidPhoto = publicPhoto && upstream.ok &&
        !/^image\/(?:jpeg|png|webp)(?:;|$)/i.test(upstream.headers.get("content-type") ?? "");
      if (redirect || invalidPhoto) {
        await upstream.body?.cancel();
        return fail(response, 502, "Unexpected response from Supabase");
      }
      for (const name of responseHeaders) {
        const value = upstream.headers.get(name);
        if (value) response.setHeader(name, value);
      }
      response.writeHead(upstream.status);
      if (upstream.body) await pipeline(Readable.fromWeb(upstream.body), response);
      else response.end();
    } catch (error) {
      if (response.headersSent || response.destroyed) {
        response.destroy();
      } else {
        fail(response, error.name === "TimeoutError" ? 504 : 502, "Supabase is unavailable");
      }
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const config = validatePublicConfig(JSON.parse(await readFile(new URL("../config/public.json", import.meta.url), "utf8")));
  const adminOrigin = process.env.EASY_MENU_ADMIN_ORIGIN || "https://gamma913.github.io";
  createAdminGateway({ ...config, adminOrigin }).listen(Number(process.env.PORT ?? 8080));
}

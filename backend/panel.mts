import Fastify from "fastify";
import { readFile } from "node:fs/promises";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  reviewPage,
  restriction,
  visibility,
  page,
  path,
  resolution, supportReply,
} from "./validation.mts";

const port = z.coerce.number().int().min(1).max(65535);
const env = z
  .object({
    APP_ORIGIN: z.url(),
    API_PORT: port.default(3100),
    PANEL_PORT: port.default(3190),
    ADMIN_TOKEN: z.string().min(32),
  })
  .parse(process.env);
const host = "127.0.0.1:" + env.PANEL_PORT;
const key = randomBytes(24).toString("base64url");
const auth = Buffer.from("Bearer " + key);
const panel = Fastify({ bodyLimit: 4096 });
panel.addHook("onRequest", async (req, res) => {
  res
    .header("Cache-Control", "no-store")
    .header("X-Content-Type-Options", "nosniff")
    .header(
      "Content-Security-Policy",
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
  if (
    req.headers.host !== host ||
    (req.method !== "GET" && req.headers.origin !== "http://" + host)
  )
    return res.code(403).send();
  if (req.routeOptions.url?.startsWith("/panel/")) {
    const token = Buffer.from(req.headers.authorization ?? "");
    if (token.length !== auth.length || !timingSafeEqual(auth, token))
      return res.code(401).send();
  }
});
panel.setErrorHandler((error, _, res) =>
  res
    .code(error instanceof z.ZodError ? 400 : 502)
    .send({ error: "درخواست انجام نشد." }),
);
for (const [route, file, type] of [
  ["/", "panel/index.html", "text/html; charset=utf-8"],
  ["/panel.js", "panel/panel.js", "text/javascript; charset=utf-8"],
  ["/panel.css", "panel/panel.css", "text/css"],
  ["/icon.svg", "../public/icon.svg", "image/svg+xml"],
  [
    "/font.woff2",
    "../node_modules/@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2",
    "font/woff2",
  ],
]) {
  const content = await readFile(new URL(file, import.meta.url));
  panel.get(route, async (_, res) => res.type(type).send(content));
}
async function request(endpoint: string, body?: object) {
  const response = await fetch(
    "http://127.0.0.1:" + env.API_PORT + "/api/admin/" + endpoint,
    {
      headers: {
        origin: env.APP_ORIGIN,
        authorization: "Bearer " + env.ADMIN_TOKEN,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      method: body ? "PUT" : "GET",
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok) throw new Error("Admin API unavailable");
  return response.json();
}
panel.get("/panel/overview", async () => request("overview"));
panel.get("/panel/traffic", async () => request("traffic"));
panel.get("/panel/support", async req => {
  const { cursor } = page.parse(req.query);
  return request("support?limit=10" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""));
});
panel.put("/panel/support/:id", async req =>
  request("support/" + path.parse(req.params).id, supportReply.parse(req.body)),
);
panel.get("/panel/reports", async (req) => {
  const { cursor } = page.parse(req.query);
  return request(
    "reports?limit=10" +
      (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""),
  );
});
panel.put("/panel/reports/:id", async (req) =>
  request("reports/" + path.parse(req.params).id, resolution.parse(req.body)),
);
for (const list of ["users", "blocked", "content", "hidden", "history"]) {
  panel.get("/panel/" + list, async (req) => {
    const { q, cursor } = reviewPage.parse(req.query);
    return request(
      list +
        "?" +
        new URLSearchParams({ limit: "10", q, ...(cursor ? { cursor } : {}) }),
    );
  });
}
for (const kind of ["users", "authors", "content"]) {
  panel.put("/panel/" + kind + "/:id", async (req) =>
    request(
      kind + "/" + path.parse(req.params).id,
      kind === "content"
        ? visibility.parse(req.body)
        : restriction.parse(req.body),
    ),
  );
}
await panel.listen({ host: "127.0.0.1", port: env.PANEL_PORT });
console.log("http://" + host + "\nLocal panel code: " + key);

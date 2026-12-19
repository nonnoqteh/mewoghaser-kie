import { support } from "./support.mts";
import { traffic, SpamError, recordSpam } from "./traffic.mts";
import { notifications } from "./notifications.mts";
import { activity } from "./activity.mts";
import { metrics } from "./metrics.mts";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import { z } from "zod";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { ApiError } from "./validation.mts";
import type { DB } from "./db.mts";
import { directory } from "./directory.mts";
import { social } from "./social.mts";
import { reads } from "./read.mts";
import { writes } from "./write.mts";
import { moderation } from "./moderation.mts";

import { sessions } from "./identity.mts";
import { privacy } from "./privacy.mts";

const settings = z.object({
  APP_ORIGIN: z
    .url({ protocol: /^https?$/ })
    .refine((url) => new URL(url).origin === url),
  SESSION_SECRET: z.string().min(32),
  METRICS_TOKEN: z.union([z.literal(""), z.string().min(32)]).optional(),
  ADMIN_TOKEN: z.string().min(32),
  MAX_IN_FLIGHT: z.coerce.number().int().min(1).max(10000).default(200),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  NODE_ENV: z.string().optional(),
});

const limits = new Map([
  ["/api/support", 5],
  ["/api/visit", 60],
  ["/api/stories/:id/view", 90],
  ["/api/stories", 5],
  ["/api/stories/:id/comments", 30],
  ["/api/people/:id", 40],
  ["/api/reports", 10],
  ["/api/me/profile", 10],
  ["/api/me/recovery", 5],
  ["/api/recover", 5],
  ["/api/me", 3],
  ["/api/logout", 5],
]);

export async function buildApp(db: DB, env: NodeJS.ProcessEnv = process.env) {
  const config = settings.parse(env);
  const secure = config.APP_ORIGIN.startsWith("https:");
  if (!secure && config.NODE_ENV === "production")
    throw new Error("Production requires HTTPS");
  if (config.SESSION_SECRET === config.ADMIN_TOKEN)
    throw new Error("Use independent secrets");
  const cookies = sessions(db, secure);
  const admin = Buffer.from("Bearer " + config.ADMIN_TOKEN);
  const app = Fastify({
    genReqId: () => randomUUID(),
    requestIdHeader: false,
    trustProxy: config.TRUST_PROXY_HOPS
      ? (_, hop) => hop < config.TRUST_PROXY_HOPS
      : false,
    bodyLimit: 65536,
    requestTimeout: 15000,
    connectionTimeout: 20000,
    maxRequestsPerSocket: 1000,
    logger: env.NODE_ENV !== "test",
    logController: new Fastify.LogController({ disableRequestLogging: true }),
  });
  app.decorateRequest("owner", "");
  app.decorateRequest("generation", 0);
  app.decorateRequest("established", false);
  await app.register(cookie, { secret: config.SESSION_SECRET });
  app.addHook("onRequest", async (request, res) => {
    res
      .header("X-Request-Id", request.id)
      .header("Cache-Control", "private, no-store")
      .header("X-Content-Type-Options", "nosniff");
  });
  await app.register(rateLimit, {
    max: 600,
    timeWindow: "1 minute",
    cache: 50000,
  });
  app.setErrorHandler(
    async (error: Error & { statusCode?: number; code?: string }, req, res) => {
      let e: ApiError;
      if (error instanceof ApiError) e = error;
      else if (error instanceof z.ZodError)
        e = new ApiError(422, "INVALID_INPUT", "اطلاعات واردشده معتبر نیست.");
      else if (error.statusCode === 429)
        e = new ApiError(
          429,
          "RATE_LIMITED",
          "کمی صبر کنید و دوباره تلاش کنید.",
        );
      else if (
        [
          "40P01",
          "55P03",
          "57014",
          "53300",
          "ECONNREFUSED",
          "CONNECT_TIMEOUT",
        ].includes(error.code ?? "")
      ) {
        res.header("Retry-After", 2);
        e = new ApiError(503, "UNAVAILABLE", "سرویس موقتاً در دسترس نیست.");
      } else if (
        error.statusCode &&
        error.statusCode >= 400 &&
        error.statusCode < 500
      )
        e = new ApiError(
          error.statusCode,
          "BAD_REQUEST",
          "درخواست معتبر نیست.",
        );
      else {
        e = new ApiError(500, "INTERNAL", "خطای داخلی سرور.");
      }
      if (e.status >= 500) {
        req.log.error(
          { requestId: req.id, route: req.routeOptions.url, code: e.code },
          "API request failed",
        );
      }
      if (e instanceof SpamError)
        await recordSpam(db, e).catch(() =>
          req.log.error("Spam counter unavailable"),
        );
      return res
        .code(e.status)
        .send({ error: { code: e.code, message: e.message } });
    },
  );
  app.setNotFoundHandler((_, res) =>
    res
      .code(404)
      .send({ error: { code: "NOT_FOUND", message: "مسیر پیدا نشد." } }),
  );

  let active = 0;
  app.addHook("onRequest", async (req, res) => {
    const route = req.routeOptions.url;
    if (!route?.startsWith("/api/")) return;
    if (active >= config.MAX_IN_FLIGHT) {
      res.header("Retry-After", 1);
      throw new ApiError(503, "BUSY", "سرور مشغول است. کمی بعد تلاش کنید.");
    }
    active++;
    res.raw.once("close", () => {
      active--;
    });
    const write = !["GET", "HEAD"].includes(req.method);
    if (write && req.headers.origin !== config.APP_ORIGIN)
      throw new ApiError(403, "ORIGIN", "مبدأ درخواست معتبر نیست.");
    if (route.startsWith("/api/admin/")) {
      const provided = Buffer.from(req.headers.authorization ?? "");
      if (provided.length !== admin.length || !timingSafeEqual(admin, provided))
        throw new ApiError(401, "ADMIN_REQUIRED", "دسترسی مدیر لازم است.");
      return;
    }

    await cookies.identify(req, res);
    if (!write) return;

    // Fixed windows shared by all API instances. Neither IP nor cookie is stored here.
    const group = limits.has(route) ? route : "interactions";
    const bucket = createHmac("sha256", config.SESSION_SECRET)
      .update("rate:" + group + ":" + req.ip)
      .digest("hex");
    const [usage] = await db`
      INSERT INTO rate_limits AS l VALUES (${bucket},now()+interval '1 minute',1)
      ON CONFLICT (bucket) DO UPDATE SET
        hits=CASE WHEN l.expires_at<=now() THEN 1 ELSE l.hits+1 END,
        expires_at=CASE WHEN l.expires_at<=now() THEN excluded.expires_at ELSE l.expires_at END
      RETURNING hits,ceil(extract(epoch FROM expires_at-now()))::int AS retry`;
    if (usage.hits > (limits.get(route) ?? 120)) {
      res.header("Retry-After", Math.max(1, usage.retry));
      throw new ApiError(
        429,
        "RATE_LIMITED",
        "کمی صبر کنید و دوباره تلاش کنید.",
      );
    }
  });

  const onboarding = new Set(["/api/me", "/api/me/profile", "/api/recover", "/api/logout"]);
  app.addHook("preHandler", async req => {
    const route = req.routeOptions.url;
    if (!route?.startsWith("/api/") || route.startsWith("/api/admin/") || onboarding.has(route)) return;
    const [registered] = req.owner ? await db`
      SELECT 1 FROM profiles WHERE owner_id=${req.owner}
      AND nickname IS NOT NULL AND rules_accepted_at IS NOT NULL` : [];
    if (!registered)
      throw new ApiError(403, "PROFILE_REQUIRED", "اول پروفایل پیشی رو تکمیل کن و قوانین رو بپذیر.");
  });

  if (config.METRICS_TOKEN) {
    if (
      [config.SESSION_SECRET, config.ADMIN_TOKEN].includes(config.METRICS_TOKEN)
    )
      throw new Error("Use an independent metrics token");
    metrics(app, config.METRICS_TOKEN, () => active);
  }
  app.get("/health/live", async () => ({ ok: true }));
  app.get("/health/ready", async () => {
    const [version] =
      await db`SELECT 1 FROM migrations WHERE name='015_directory.sql'`;
    if (!version)
      throw new ApiError(503, "NOT_READY", "پایگاه داده آماده نیست.");
    await db`SELECT 1 FROM posts,account_state,submissions LIMIT 0`;
    return { ok: true };
  });
  traffic(app, db, config.SESSION_SECRET);
  support(app, db, config.SESSION_SECRET);
  notifications(app, db);
  activity(app, db);
  reads(app, db, config.SESSION_SECRET);
  directory(app, db, config.SESSION_SECRET);
  social(app, db, config.SESSION_SECRET);
  writes(app, db);
  privacy(app, db, cookies);
  moderation(app, db, config.SESSION_SECRET);
  return app;
}

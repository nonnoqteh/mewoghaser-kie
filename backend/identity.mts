import type { FastifyReply, FastifyRequest } from "fastify";
import type { DB, Tx } from "./db.mts";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { ApiError } from "./validation.mts";

declare module "fastify" {
  interface FastifyRequest {
    owner: string;
    generation: number;
    established: boolean;
  }
}

const lifetime = 90 * 24 * 3600;
const sessionExpired = () =>
  new ApiError(
    401,
    "SESSION_EXPIRED",
    "نشست به پایان رسیده است. صفحه را تازه کنید.",
  );

export function sessions(db: DB, secure: boolean) {
  const name = secure ? "__Host-mewo" : "mewo";
  const options = {
    path: "/",
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
  };
  function issue(res: FastifyReply, owner: string, generation: number) {
    res.setCookie(
      name,
      [owner, Date.now() + lifetime * 1000, generation].join(":"),
      {
        ...options,
        signed: true,
        maxAge: lifetime,
      },
    );
  }
  function clear(res: FastifyReply) {
    res.clearCookie(name, options);
  }
  async function identify(req: FastifyRequest, res: FastifyReply) {
    const token = req.cookies[name];
    const verified = token && req.unsignCookie(token);
    const [id, expires, version = "0"] =
      verified && verified.valid ? verified.value.split(":") : [];
    if (id && z.uuid().safeParse(id).success && Number(expires) > Date.now()) {
      const [row] =
        await db`SELECT generation,erased_at FROM account_state WHERE owner_id=${id}`;
      if (!row?.erased_at && Number(version) === (row?.generation ?? 0)) {
        req.owner = id;
        req.generation = Number(version);
        req.established = true;
        return;
      }
    }
    if (
      req.routeOptions.url === "/api/recover" ||
      req.routeOptions.url === "/api/visit"
    )
      return;
    if (token && !["GET", "HEAD"].includes(req.method)) {
      clear(res);
      throw sessionExpired();
    }
    req.owner = randomUUID();
    issue(res, req.owner, 0);
  }
  return { issue, clear, identify };
}

export async function lockOwner(tx: Tx, owner: string) {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${owner}::text, 713))`;
}

// Validate again inside the write transaction, after any concurrent logout or erasure.
export function withOwner<T>(
  db: DB,
  req: FastifyRequest,
  work: (tx: Tx) => Promise<T>,
) {
  return db.begin(async (tx) => {
    await lockOwner(tx, req.owner);
    const [row] =
      await tx`SELECT generation,erased_at FROM account_state WHERE owner_id=${req.owner}`;
    if (row?.erased_at || req.generation !== (row?.generation ?? 0))
      throw sessionExpired();
    const route = req.routeOptions.url;
    const privateAction =
      req.method === "DELETE" ||
      route === "/api/support" ||
      route === "/api/logout" ||
      route === "/api/me/recovery" ||
      route === "/api/me/notifications/read" ||
      route === "/api/stories/:id/saved";
    if (!privateAction) {
      const [block] =
        await tx`SELECT 1 FROM moderation_blocks WHERE owner_id=${req.owner}`;
      // Blocked legacy accounts still need to accept the rules to reach support.
      if (block && route === "/api/me/profile") {
        const [complete] = await tx`SELECT 1 FROM profiles WHERE owner_id=${req.owner} AND rules_accepted_at IS NOT NULL`;
        if (!complete) return work(tx);
      }
      if (block)
        throw new ApiError(
          403,
          "ACCOUNT_BLOCKED",
          "فعالیت این حساب محدود شده. برای پیگیری با پشتیبانی تماس بگیر.",
        );
    }
    return work(tx);
  });
}

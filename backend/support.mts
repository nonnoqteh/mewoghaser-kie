import type { FastifyInstance } from "fastify";
import type { DB } from "./db.mts";
import { z } from "zod";
import { withOwner } from "./identity.mts";
import { pagination } from "./pages.mts";
import { ApiError, missing, page, path, supportReply } from "./validation.mts";

const message = z.strictObject({
  topic: z.enum(["idea", "bug", "other"]),
  body: z.string().trim().min(1).max(1500).refine(v => v.isWellFormed() && !v.includes("\0")),
});

export function support(app: FastifyInstance, db: DB, secret: string) {
  app.post("/api/support", async (req, res) => {
    const key = z.uuid().parse(req.headers["idempotency-key"]);
    const { topic, body } = message.parse(req.body);
    const id = await withOwner(db, req, async tx => {
      const [old] = await tx`SELECT id,topic,body FROM support_messages
        WHERE owner_id=${req.owner} AND request_key=${key}`;
      if (old) {
        if (old.topic !== topic || old.body !== body)
          throw new ApiError(409, "KEY_REUSED", "شناسهٔ پیام تکراریه.");
        return old.id;
      }
      const [recent] = await tx`SELECT count(*)::int AS total FROM support_messages
        WHERE owner_id=${req.owner} AND created_at>now()-interval '1 day'`;
      if (recent.total >= 5)
        throw new ApiError(429, "SUPPORT_LIMIT", "در ۲۴ ساعت پنج پیام فرستادی. بعداً دوباره امتحان کن.");
      const [row] = await tx`INSERT INTO support_messages(owner_id,request_key,topic,body)
        VALUES (${req.owner},${key},${topic},${body}) RETURNING id`;
      return row.id;
    });
    return res.code(201).send({ id });
  });

  for (const admin of [false, true]) {
    app.get(admin ? "/api/admin/support" : "/api/support", async req => {
      const q = page.parse(req.query);
      const { after, finish } = pagination(secret, ["support", admin ? "queue" : req.owner], q);
      const rows = await db<{ id: string; created_at: Date; rank: number; topic: string; body: string; reply: string | null; replied_at: Date | null }[]>`SELECT id,topic,body,created_at,reply,replied_at,0 AS rank
        FROM support_messages WHERE created_at>now()-interval '30 days'
        AND ${admin ? db`reply IS NULL` : db`owner_id=${req.owner}`}
        ${!after ? db`` : admin
          ? db`AND (created_at,id)>(${after.created_at},${after.id})`
          : db`AND (created_at,id)<(${after.created_at},${after.id})`}
        ORDER BY ${admin ? db`created_at,id` : db`created_at DESC,id DESC`}
        LIMIT ${q.limit + 1}`;
      return finish(rows, row => ({
        id: row.id, topic: row.topic, body: row.body, createdAt: row.created_at,
        reply: row.reply, repliedAt: row.replied_at,
      }));
    });
  }

  app.put("/api/admin/support/:id", async req => {
    const { id } = path.parse(req.params);
    const { reply } = supportReply.parse(req.body);
    const [row] = await db`UPDATE support_messages SET reply=${reply},replied_at=COALESCE(replied_at,now())
      WHERE id=${id} AND (reply IS NULL OR reply=${reply})
      AND created_at>now()-interval '30 days' RETURNING id`;
    return row ?? missing();
  });
}

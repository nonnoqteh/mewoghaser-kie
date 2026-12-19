import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { DB, Tx } from "./db.mts";
import { withOwner } from "./identity.mts";

export async function notify(
  tx: Tx,
  actor: string,
  kind: "like" | "comment" | "reply",
  post: string,
  target: string,
) {
  await tx`INSERT INTO notifications(recipient,actor,kind,post_id)
 SELECT owner_id,${actor},${kind},${post} FROM posts WHERE id=${target} AND owner_id<>${actor}
 ON CONFLICT DO NOTHING`;
}

export function notifications(app: FastifyInstance, db: DB) {
  app.get("/api/me/notifications", async (req) => {
    const items = await db`
 SELECT n.id,n.kind,n.seen,n.created_at AS "createdAt",s.id AS "storyId",s.title,
 (p.story_id IS NOT NULL) AS discussion
 FROM notifications n JOIN posts p ON p.id=n.post_id AND NOT p.hidden
 JOIN posts s ON s.id=coalesce(p.story_id,p.id) AND NOT s.hidden
 WHERE NOT separated(n.recipient,n.actor) AND NOT separated(n.recipient,s.owner_id) AND n.recipient=${req.owner} AND n.created_at>now()-interval '30 days'
 AND (p.parent_id IS NULL OR EXISTS (SELECT 1 FROM posts c WHERE c.id=p.parent_id AND NOT c.hidden AND NOT separated(n.recipient,c.owner_id)))
 ORDER BY n.created_at DESC,n.id DESC LIMIT 30`;
    return { items };
  });
  app.put("/api/me/notifications/read", async (req, res) => {
    const { ids } = z
      .strictObject({ ids: z.array(z.uuid()).min(1).max(30) })
      .parse(req.body);
    await withOwner(db, req, async (tx) => {
      await tx`UPDATE notifications SET seen=true WHERE recipient=${req.owner} AND id IN ${tx(ids)}`;
    });
    return res.code(204).send();
  });
}

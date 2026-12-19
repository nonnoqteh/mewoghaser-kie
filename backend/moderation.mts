import { withOwner } from "./identity.mts";
import type { FastifyInstance } from "fastify";
import type { DB } from "./db.mts";
import {
  ApiError,
  report,
  resolution,
  page,
  path,
  missing,
} from "./validation.mts";
import { pagination } from "./pages.mts";
import { visibleTarget } from "./write.mts";

import { review, setHidden } from "./review.mts";
export function moderation(app: FastifyInstance, sql: DB, secret: string) {
  review(app, sql, secret);
  app.post("/api/reports", async (req, res) => {
    const { targetId, targetType, reason, account } = report.parse(req.body);
    const result = await withOwner(sql, req, async (tx) => {
      const post = await visibleTarget(tx, targetId, targetType === "story", req.owner);
      if (account && (!post.profile_id || post.profile_id === req.owner)) missing();
      const [row] = await tx`INSERT INTO reports(post_id,reporter_id,reason,account_report)
        VALUES (${targetId},${req.owner},${reason},${account})
        ON CONFLICT (post_id,reporter_id,account_report) DO UPDATE SET reason=reports.reason RETURNING id`;
      return row;
    });
    return res.code(202).send(result);
  });

  app.get("/api/admin/overview", async () => {
    const [stats] = await sql`SELECT
      (SELECT count(*)::int FROM profiles) AS profiles,
      (SELECT count(*)::int FROM support_messages WHERE reply IS NULL AND created_at>now()-interval '30 days') AS support,
      (SELECT count(*)::int FROM reports WHERE decision IS NULL) AS pending,
      (SELECT count(*)::int FROM reports WHERE decision IS NOT NULL) AS reviewed,
      count(*)::int AS stories,
      coalesce(sum(child_count),0)::int AS comments,
      coalesce(sum(votes),0)::int AS votes
      FROM posts WHERE story_id IS NULL AND NOT hidden`;
    return stats;
  });
  app.get("/api/admin/reports", async (req) => {
    const q = page.parse(req.query);
    const { after, finish } = pagination(secret, ["reports"], q);
    const rows = await sql<
      {
        id: string;
        created_at: Date;
        rank: number;
        reason: string;
        account_report: boolean;
        post_id: string;
        story_id: string | null;
        title: string | null;
        body: string;
        hidden: boolean;
        blocked: boolean;
        moderated: boolean;
      }[]
    >`SELECT r.id,r.created_at,0 AS rank,r.reason,r.account_report,r.post_id,p.story_id,p.title,p.body,p.hidden,p.moderated,EXISTS(SELECT 1 FROM moderation_blocks b WHERE b.owner_id=p.owner_id) AS blocked
      FROM reports r JOIN posts p ON p.id=r.post_id WHERE r.decision IS NULL
      ${after ? sql`AND (r.created_at,r.id)>(${after.created_at},${after.id})` : sql``}
      ORDER BY r.created_at,r.id LIMIT ${q.limit + 1}`;
    return finish(rows, (row) => ({
      id: row.id,
      createdAt: row.created_at,
      reason: row.reason,
      ...(row.account_report ? { account: true } : {}),
      targetId: row.post_id,
      targetType: row.story_id ? "comment" : "story",
      storyId: row.story_id ?? row.post_id,
      title: row.title,
      body: row.account_report ? "گزارش کاربر · " + row.body : row.body,
      hidden: row.hidden,
      blocked: row.blocked,
      removed: row.hidden && !row.moderated,
    }));
  });
  app.put("/api/admin/reports/:id", async (req) => {
    const { id } = path.parse(req.params);
    const { decision } = resolution.parse(req.body);
    return sql.begin(async (tx) => {
      const [row] =
        await tx`SELECT post_id,decision FROM reports WHERE id=${id} FOR UPDATE`;
      if (!row) missing();
      if (row.decision && row.decision !== decision)
        throw new ApiError(
          409,
          "ALREADY_REVIEWED",
          "گزارش قبلاً بررسی شده است.",
        );
      if (!row.decision) {
        if (decision === "hide") await setHidden(tx, row.post_id, true);
        else
          await tx`INSERT INTO moderation_log(action,target) VALUES ('dismiss',${id})`;
        await tx`UPDATE reports SET decision=${decision},decided_at=now() WHERE id=${id}`;
      }
      return { id, decision };
    });
  });
}

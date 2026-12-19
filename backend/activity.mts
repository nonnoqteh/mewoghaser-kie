import { guardPost } from "./traffic.mts";
import type { FastifyInstance } from "fastify";
import type { DB, Tx } from "./db.mts";
import { advance, progress, type Task } from "../src/lib/rewards.ts";
import { withOwner } from "./identity.mts";
import { path, story, comment, missing } from "./validation.mts";

function today() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tehran" }).format(
    new Date(),
  );
}
// Called inside withOwner so concurrent posts and retries cannot double-award a day.
export async function award(tx: Tx, owner: string, task: Task) {
  const [row] =
    await tx`SELECT state FROM cat_progress WHERE owner_id=${owner}`;
  const old = progress(row?.state, today());
  const state = advance(old, task);
  if (state !== old)
    await tx`INSERT INTO cat_progress(owner_id,state) VALUES (${owner},${tx.json(state)})
 ON CONFLICT (owner_id) DO UPDATE SET state=excluded.state`;
}
const editStory = story.pick({ title: true, body: true });
const editComment = comment.pick({ text: true });
export function activity(app: FastifyInstance, db: DB) {
  app.get("/api/me/progress", async (req) => {
    const [row] =
      await db`SELECT state FROM cat_progress WHERE owner_id=${req.owner}`;
    return progress(row?.state, today());
  });
  app.get("/api/me/stats", async (req) => {
    const [stats] = await db`
 SELECT count(*) FILTER(WHERE p.story_id IS NULL)::int AS stories,
 count(*) FILTER(WHERE p.story_id IS NOT NULL)::int AS comments,
 COALESCE(sum(p.likes - CASE WHEN r.reaction='like' THEN 1 ELSE 0 END),0)::int AS likes,
 (SELECT count(*)::int FROM ballots b JOIN posts s ON s.id=b.post_id WHERE b.owner_id=${req.owner} AND NOT s.hidden AND NOT separated(${req.owner},s.owner_id)) AS votes
 FROM posts p LEFT JOIN reactions r ON r.post_id=p.id AND r.owner_id=${req.owner}
 WHERE p.owner_id=${req.owner} AND NOT p.hidden
 AND (p.story_id IS NULL OR EXISTS (SELECT 1 FROM posts s WHERE s.id=p.story_id AND NOT s.hidden AND NOT separated(${req.owner},s.owner_id)))
 AND (p.parent_id IS NULL OR EXISTS (SELECT 1 FROM posts c WHERE c.id=p.parent_id AND NOT c.hidden AND NOT separated(${req.owner},c.owner_id)))`;
    return stats;
  });
  for (const kind of ["stories", "comments"]) {
    app.put("/api/" + kind + "/:id", async (req, res) => {
      const { id } = path.parse(req.params);
      const data =
        kind === "stories"
          ? editStory.parse(req.body)
          : editComment.parse(req.body);
      await withOwner(db, req, async (tx) => {
        await guardPost(
          tx,
          req.owner,
          "body" in data ? data.body : data.text,
          "title" in data ? data.title : "",
          id,
        );
        // Preserve the original attribution, including detached historical posts.
        const [updated] = await tx`UPDATE posts p SET
 title=${"title" in data ? data.title : null},body=${"body" in data ? data.body : data.text}
 WHERE id=${id} AND owner_id=${req.owner} AND NOT hidden
 AND (story_id IS NULL)=${kind === "stories"}
 AND (p.story_id IS NULL OR EXISTS(SELECT 1 FROM posts s WHERE s.id=p.story_id AND NOT s.hidden AND NOT separated(${req.owner},s.owner_id)))
 AND (p.parent_id IS NULL OR EXISTS(SELECT 1 FROM posts c WHERE c.id=p.parent_id AND NOT c.hidden AND NOT separated(${req.owner},c.owner_id)))
 RETURNING id`;
        if (!updated) missing();
      });
      return res.code(204).send();
    });
  }
}

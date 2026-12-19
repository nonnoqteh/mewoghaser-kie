import type { FastifyInstance, FastifyRequest } from "fastify";
import type { DB, Tx } from "./db.mts";
import { z } from "zod";
import { createHash, randomBytes } from "node:crypto";
import { ApiError, missing, path } from "./validation.mts";
import { lockOwner, withOwner, type sessions } from "./identity.mts";

function digest(code: string) {
  return createHash("sha256").update(code).digest("hex");
}

async function invalidate(tx: Tx, owner: string, erase: boolean) {
  await tx`INSERT INTO account_state(owner_id,generation) VALUES (${owner},1)
    ON CONFLICT (owner_id) DO UPDATE SET generation=account_state.generation+1`;
  if (erase)
    await tx`UPDATE account_state SET erased_at=now(),recovery_digest=null,recover_until=null
    WHERE owner_id=${owner}`;
}

// Erase only the author's content. Preserve thread keys and other authors' work.
// Lock affected stories first, in a consistent order, like comment creation.
async function erasePosts(
  tx: Tx,
  owner: string,
  one?: { id: string; story: boolean },
) {
  const filter = one
    ? tx`AND id=${one.id} AND (story_id IS NULL)=${one.story}`
    : tx``;
  const affected = await tx<{ id: string }[]>`
    SELECT id FROM posts WHERE id IN (
      SELECT coalesce(story_id,id) FROM posts WHERE owner_id=${owner} ${filter}
    ) ORDER BY id FOR UPDATE`;
  if (!affected.length) {
    if (one) missing();
    return;
  }
  // A removed root already covers all its visible replies. Subtract a
  // removed reply separately only if its root remains publicly visible.
  await tx`WITH removed AS MATERIALIZED (
    SELECT id,story_id,parent_id,child_count FROM posts
    WHERE owner_id=${owner} AND NOT hidden ${filter}
  ), deltas AS (
    SELECT parent_id AS id,1 AS amount FROM removed WHERE parent_id IS NOT NULL
    UNION ALL
    SELECT r.story_id,1+r.child_count FROM removed r
    WHERE r.story_id IS NOT NULL AND (r.parent_id IS NULL OR (
      EXISTS (SELECT 1 FROM posts p WHERE p.id=r.parent_id AND NOT p.hidden)
      AND NOT EXISTS (SELECT 1 FROM removed roots WHERE roots.id=r.parent_id)
    ))
  ), totals AS (SELECT id,sum(amount) AS amount FROM deltas GROUP BY id)
  UPDATE posts p SET child_count=p.child_count-t.amount FROM totals t WHERE p.id=t.id`;
  await tx`UPDATE posts SET hidden=true, moderated=false, owner_id=gen_random_uuid(), profile_id=null,
    body='[حذف شده]', narrator=NULL, tags='{}', title=CASE WHEN story_id IS NULL THEN '[حذف شده]' END,
    category=CASE WHEN story_id IS NULL THEN '[حذف شده]' END
    WHERE owner_id=${owner} ${filter}`;
}

async function eraseActivity(tx: Tx, owner: string) {
  // Decrement against the latest counter row under its lock, never an old snapshot.
  await tx`SELECT id FROM posts WHERE id IN (
    SELECT post_id FROM ballots WHERE owner_id=${owner}
    UNION SELECT post_id FROM reactions WHERE owner_id=${owner}
  ) ORDER BY (story_id IS NOT NULL), id FOR UPDATE`;
  await tx`WITH removed AS (DELETE FROM ballots WHERE owner_id=${owner} RETURNING post_id,choice)
    UPDATE posts p SET votes=votes-1,counts=jsonb_set(counts,ARRAY[r.choice],to_jsonb((counts->>r.choice)::int-1))
    FROM removed r WHERE p.id=r.post_id`;
  await tx`WITH removed AS (DELETE FROM reactions WHERE owner_id=${owner} RETURNING post_id,reaction)
    UPDATE posts p SET likes=likes-(r.reaction='like')::int,dislikes=dislikes-(r.reaction='dislike')::int
    FROM removed r WHERE p.id=r.post_id`;
  await tx`DELETE FROM moderation_blocks WHERE owner_id=${owner}`;
  await tx`DELETE FROM moderation_log WHERE target=${owner}`;
  await tx`DELETE FROM bookmarks WHERE owner_id=${owner}`;
  await tx`DELETE FROM support_messages WHERE owner_id=${owner}`;
  await tx`DELETE FROM submissions WHERE owner_id=${owner}`;
  await tx`UPDATE reports SET reporter_id=gen_random_uuid() WHERE reporter_id=${owner}`;
  await tx`DELETE FROM notifications WHERE actor=${owner} OR recipient=${owner}`;
  await tx`DELETE FROM cat_progress WHERE owner_id=${owner}`;
  await tx`DELETE FROM profiles WHERE owner_id=${owner}`;
}

function established(req: FastifyRequest) {
  if (!req.established)
    throw new ApiError(401, "SESSION_REQUIRED", "نشست فعال لازم است.");
}

export function privacy(
  app: FastifyInstance,
  db: DB,
  cookies: ReturnType<typeof sessions>,
) {
  app.get("/api/me/recovery", async (req) => {
    const [status] =
      await db`SELECT recover_until FROM account_state WHERE owner_id=${req.owner} AND recover_until>now()`;
    return { expiresAt: status?.recover_until ?? null };
  });
  app.post("/api/me/recovery", async (req) => {
    established(req);
    const code = randomBytes(32).toString("base64url");
    return withOwner(db, req, async (tx) => {
      const [row] =
        await tx`INSERT INTO account_state (owner_id,recovery_digest,recover_until)
        VALUES (${req.owner},${digest(code)},now()+interval '180 days')
        ON CONFLICT(owner_id) DO UPDATE SET recovery_digest=excluded.recovery_digest,recover_until=excluded.recover_until
        RETURNING recover_until`;
      return { code, expiresAt: row.recover_until };
    });
  });
  app.delete("/api/me/recovery", async (req, res) => {
    established(req);
    await withOwner(db, req, async (tx) => {
      await tx`UPDATE account_state SET recovery_digest=null,recover_until=null WHERE owner_id=${req.owner}`;
    });
    return res.code(204).send();
  });
  app.post("/api/recover", async (req, res) => {
    const { code, replaceSession } = z
      .strictObject({
        replaceSession: z.boolean().optional(),
        code: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
      })
      .parse(req.body);
    if (req.established && !replaceSession)
      throw new ApiError(
        409,
        "CONFIRM_SWITCH",
        "برای جایگزینی نشست فعلی تأیید لازم است.",
      );
    const hash = digest(code);
    const denied = new ApiError(
      401,
      "INVALID_RECOVERY",
      "کد بازیابی معتبر نیست یا منقضی شده است.",
    );
    const result = await db.begin(async (tx) => {
      const [row] =
        await tx`SELECT owner_id FROM account_state WHERE recovery_digest=${hash}`;
      if (!row) throw denied;
      await lockOwner(tx, row.owner_id);
      const [updated] =
        await tx`UPDATE account_state SET generation=generation+1,recovery_digest=null,recover_until=null
        WHERE owner_id=${row.owner_id} AND recovery_digest=${hash} AND recover_until>clock_timestamp() AND erased_at IS NULL
        RETURNING owner_id,generation`;
      if (!updated) throw denied;
      return updated;
    });
    cookies.issue(res, result.owner_id, result.generation);
    return res.code(204).send();
  });
  app.post("/api/logout", async (req, res) => {
    established(req);
    await withOwner(db, req, (tx) => invalidate(tx, req.owner, false));
    cookies.clear(res);
    return res.code(204).send();
  });

  for (const kind of ["stories", "comments"]) {
    app.delete("/api/" + kind + "/:id", async (req, res) => {
      established(req);
      const { id } = path.parse(req.params);
      await withOwner(db, req, (tx) =>
        erasePosts(tx, req.owner, { id, story: kind === "stories" }),
      );
      return res.code(204).send();
    });
  }
  app.delete("/api/me", async (req, res) => {
    established(req);
    z.strictObject({ confirm: z.literal("DELETE") }).parse(req.body);
    await withOwner(db, req, async (tx) => {
      // Two users may have interacted with one another's stories. Take all
      // affected story locks in UUID order before either user's comment locks.
      await tx`SELECT id FROM posts WHERE story_id IS NULL AND id IN (
        SELECT coalesce(story_id,id) FROM posts WHERE owner_id=${req.owner}
        UNION SELECT post_id FROM ballots WHERE owner_id=${req.owner}
        UNION SELECT coalesce(p.story_id,p.id) FROM reactions r JOIN posts p ON p.id=r.post_id WHERE r.owner_id=${req.owner}
      ) ORDER BY id FOR UPDATE`;
      await erasePosts(tx, req.owner);
      await eraseActivity(tx, req.owner);
      await invalidate(tx, req.owner, true);
    });
    cookies.clear(res);
    return res.code(204).send();
  });
}

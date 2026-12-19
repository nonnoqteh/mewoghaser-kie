import { guardPost } from "./traffic.mts";
import { notify } from "./notifications.mts";
import { progress, rank, isOutfit, outfits } from "../src/lib/rewards.ts";
import { award } from "./activity.mts";
import { withOwner } from "./identity.mts";
import { submitOnce } from "./submissions.mts";
import type { FastifyInstance } from "fastify";
import type { DB, Tx } from "./db.mts";
import type { Reaction, Poll, Profile } from "../src/lib/api.ts";
import * as input from "./validation.mts";
import { asComment, type CommentRow } from "./read.mts";

export async function visibleTarget(tx: Tx, id: string, isStory: boolean, owner: string) {
  const [target] = await tx`
    SELECT p.id,p.profile_id,p.likes,p.dislikes,p.counts FROM posts p
    WHERE p.id=${id} AND NOT separated(${owner},p.owner_id) AND NOT p.hidden AND
      ${
        isStory
          ? tx`p.story_id IS NULL`
          : tx`
        EXISTS (SELECT 1 FROM posts WHERE id=p.story_id AND NOT hidden AND NOT separated(${owner},owner_id))
        AND (p.parent_id IS NULL OR EXISTS (SELECT 1 FROM posts WHERE id=p.parent_id AND NOT hidden AND NOT separated(${owner},owner_id)))`
      }
    FOR UPDATE OF p`;
  return target ?? input.missing();
}

export function writes(app: FastifyInstance, sql: DB) {
  app.get("/api/me", async (req) => {
    const [profile] = await sql<
      Profile[]
    >`SELECT nickname,coat,extras,avatar,locked,rules_accepted_at IS NOT NULL AS "acceptedRules" FROM profiles WHERE owner_id=${req.owner}`;
    return { profile: profile ?? null };
  });
  app.put("/api/me/profile", async (req) => {
    const p = input.profile.parse(req.body);
    return withOwner(sql, req, async (tx) => {
      const outfit = p.extras.find(isOutfit);
      if (outfit) {
        const [row] =
          await tx`SELECT state FROM cat_progress WHERE owner_id=${req.owner}`;
        if (rank(progress(row?.state)).level < outfits.indexOf(outfit) + 2)
          throw new input.ApiError(
            403,
            "OUTFIT_LOCKED",
            "هنوز به سطح این لباس نرسیدی.",
          );
      }
      const [profile] = await tx<Profile[]>`
      INSERT INTO profiles(owner_id,nickname,coat,extras,avatar,locked,rules_accepted_at)
      VALUES (${req.owner},${p.nickname},${p.coat},${p.extras},${p.avatar},${p.locked ?? true},now())
      ON CONFLICT (owner_id) DO UPDATE SET nickname=excluded.nickname,coat=excluded.coat,
        extras=excluded.extras,avatar=excluded.avatar,anonymous=false,
        locked=COALESCE(${p.locked ?? null}::boolean,profiles.locked),
        rules_accepted_at=COALESCE(profiles.rules_accepted_at,excluded.rules_accepted_at)
      RETURNING nickname,coat,extras,avatar,locked,true AS "acceptedRules"`;
      return profile;
    });
  });
  app.post("/api/stories", async (req, res) => {
    const data = input.story.parse(req.body);
    const id = await withOwner(sql, req, (tx) =>
      submitOnce(tx, req, data, async () => {
        await guardPost(tx, req.owner, data.body, data.title);
        const [story] = await tx`
      INSERT INTO posts(owner_id,profile_id,title,body,category,tags,narrator)
      VALUES (${req.owner},${req.owner},
        ${data.title},${data.body},${data.category},${data.tags},${data.narrator}) RETURNING id`;
        await award(tx, req.owner, "story");
        return story.id as string;
      }),
    );
    return res.code(201).send({ id });
  });

  app.put("/api/stories/:id/narrator", async (req) => {
    const { id } = input.path.parse(req.params);
    const { narrator } = input.role.parse(req.body);
    return withOwner(sql, req, async (tx) => {
      const [post] = await tx`
        SELECT narrator FROM posts WHERE id=${id} AND owner_id=${req.owner}
          AND story_id IS NULL AND NOT hidden FOR UPDATE`;
      if (!post) return input.missing();
      if (post.narrator && post.narrator !== narrator)
        throw new input.ApiError(409, "ROLE_SET", "نقش راوی قبلاً ثبت شده.");
      if (!post.narrator)
        await tx`UPDATE posts SET narrator=${narrator} WHERE id=${id}`;
      return { narrator };
    });
  });

  app.put("/api/stories/:id/vote", async (req) => {
    const { id } = input.path.parse(req.params);
    const { choice } = input.vote.parse(req.body);
    return withOwner(sql, req, async (tx) => {
      // Lock the counter row before reading the previous choice, even for first votes.
      const story = await visibleTarget(tx, id, true, req.owner);
      const [old] = await tx<{ choice: keyof Poll["counts"] }[]>`
        SELECT choice FROM ballots WHERE post_id=${id} AND owner_id=${req.owner}`;
      const counts: Poll["counts"] = story.counts;
      if (old?.choice !== choice) {
        await award(tx, req.owner, "vote");
        if (old) counts[old.choice]--;
        counts[choice]++;
        await tx`INSERT INTO ballots VALUES (${id},${req.owner},${choice})
          ON CONFLICT (post_id,owner_id) DO UPDATE SET choice=excluded.choice`;
        await tx`UPDATE posts SET counts=${tx.json(counts)},votes=votes+${old ? 0 : 1} WHERE id=${id}`;
      }
      return { counts, mine: choice };
    });
  });
  for (const kind of ["stories", "comments"]) {
    app.put("/api/" + kind + "/:id/reaction", async (req) => {
      const { id } = input.path.parse(req.params);
      const { reaction } = input.reaction.parse(req.body);
      return withOwner(sql, req, async (tx) => {
        const target = await visibleTarget(tx, id, kind === "stories", req.owner);
        const [old] = await tx<{ reaction: Reaction }[]>`
          SELECT reaction FROM reactions WHERE post_id=${id} AND owner_id=${req.owner}`;
        if ((old?.reaction ?? null) === reaction)
          return {
            likes: target.likes,
            dislikes: target.dislikes,
            mine: reaction,
          };
        if (reaction === null) {
          await tx`DELETE FROM reactions WHERE post_id=${id} AND owner_id=${req.owner}`;
        } else {
          await tx`INSERT INTO reactions VALUES (${id},${req.owner},${reaction})
            ON CONFLICT (post_id,owner_id) DO UPDATE SET reaction=excluded.reaction`;
        }
        if (reaction === "like") {
          await award(tx, req.owner, "like");
          await notify(tx, req.owner, "like", id, id);
        } else if (old?.reaction === "like") {
          await tx`DELETE FROM notifications WHERE actor=${req.owner} AND post_id=${id} AND kind='like'`;
        }
        const change = (key: Reaction) =>
          Number(reaction === key) - Number(old?.reaction === key);
        const [row] =
          await tx`UPDATE posts SET likes=likes+${change("like")},dislikes=dislikes+${change("dislike")}
          WHERE id=${id} RETURNING likes,dislikes`;
        return { ...row, mine: reaction };
      });
    });
  }
  app.put("/api/stories/:id/saved", async (req) => {
    const { id } = input.path.parse(req.params);
    const { saved } = input.bookmark.parse(req.body);
    return withOwner(sql, req, async (tx) => {
      const [story] =
        await tx`SELECT 1 FROM posts WHERE id=${id} AND story_id IS NULL AND NOT hidden AND NOT separated(${req.owner},owner_id) FOR SHARE`;
      if (!story) input.missing();
      if (saved) {
        const [added] =
          await tx`INSERT INTO bookmarks VALUES (${req.owner},${id}) ON CONFLICT DO NOTHING RETURNING post_id`;
        if (added) await award(tx, req.owner, "save");
      } else
        await tx`DELETE FROM bookmarks WHERE owner_id=${req.owner} AND post_id=${id}`;
      return { saved };
    });
  });
  app.post("/api/stories/:id/comments", async (req, res) => {
    const { id } = input.path.parse(req.params);
    const { text, parentId } = input.comment.parse(req.body);
    const comment = await withOwner(sql, req, async (tx) => {
      // Always take locks in story -> root order, including during moderation.
      await visibleTarget(tx, id, true, req.owner);
      const commentId = await submitOnce(
        tx,
        req,
        { id, text, parentId },
        async () => {
          await guardPost(tx, req.owner, text);
          if (parentId) {
            const [parent] = await tx`UPDATE posts SET child_count=child_count+1
          WHERE id=${parentId} AND story_id=${id} AND parent_id IS NULL AND NOT hidden AND NOT separated(${req.owner},owner_id) RETURNING id`;
            if (!parent) input.invalid();
          }
          await tx`UPDATE posts SET child_count=child_count+1 WHERE id=${id}`;
          const [created] =
            await tx`INSERT INTO posts(owner_id,profile_id,body,story_id,parent_id)
          VALUES (${req.owner},${req.owner},
            ${text},${id},${parentId}) RETURNING id`;
          await notify(
            tx,
            req.owner,
            parentId ? "reply" : "comment",
            created.id,
            parentId ?? id,
          );
          await award(tx, req.owner, "comment");
          return created.id as string;
        },
      );
      const [row] = await tx<CommentRow[]>`
        SELECT c.id,c.body,c.story_id,c.parent_id,c.created_at,c.likes,c.dislikes,c.child_count,
          true AS is_mine,c.profile_id IS NULL AS detached,f.avatar,f.coat,f.extras,f.nickname,r.reaction FROM posts c
        LEFT JOIN profiles f ON f.owner_id=c.profile_id
        LEFT JOIN reactions r ON r.post_id=c.id AND r.owner_id=${req.owner}
        WHERE c.id=${commentId} AND c.owner_id=${req.owner} AND NOT c.hidden
        AND (c.parent_id IS NULL OR EXISTS (SELECT 1 FROM posts WHERE id=c.parent_id AND NOT hidden))`;
      return asComment(row ?? input.missing());
    });
    return res.code(201).send(comment);
  });
}

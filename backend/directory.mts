import type { FastifyInstance } from "fastify";
import type { DB } from "./db.mts";
import { z } from "zod";
import { missing, page, path } from "./validation.mts";
import { pagination } from "./pages.mts";
import { searchable } from "../src/lib/discovery.ts";
import type { Member, PublicWriting } from "../src/lib/api.ts";

const query = page.extend({
  q: z.string().trim().min(1).max(64).refine(v => v.isWellFormed() && !v.includes("\0"))
    .transform(searchable).refine(v => /[\p{L}\p{N}]/u.test(v)),
});
type Ranked<T> = T & { rank: number; created_at: Date };

export function directory(app: FastifyInstance, db: DB, secret: string) {
  const members = (me: string) => db`
    SELECT f.public_id AS id, f.nickname, f.locked,
      follows(${me},f.owner_id) AS following, follows(f.owner_id,${me}) AS "followsMe",
      'epoch'::timestamptz AS created_at, 0 AS rank
    FROM profiles f WHERE f.owner_id<>${me} AND f.nickname IS NOT NULL
      AND f.rules_accepted_at IS NOT NULL AND NOT separated(${me},f.owner_id)`;
  function publicMember({id,nickname,locked,following,followsMe}: Member) {
    return {id,nickname,locked,following,followsMe};
  }
  app.get("/api/me/code", async req => {
    const [row] = await db`SELECT left(public_id::text,6) AS code FROM profiles WHERE owner_id=${req.owner}`;
    return row ?? missing();
  });
  app.get("/api/people", async req => {
    const q = query.parse(req.query);
    const { after, finish } = pagination(secret, ["directory",req.owner,q.q], q);
    const code = /^#[a-f0-9]{6}$/.test(q.q);
    const rows = await db<Ranked<Member>[]>`${members(req.owner)}
      AND ${code ? db`left(f.public_id::text,6)=${q.q.slice(1)}`
        : Array.from(q.q).length === 1 ? db`story_fold(f.nickname)=${q.q}`
        : db`story_pairs(story_fold(f.nickname)) @> story_pairs(${q.q})
          AND strpos(story_fold(f.nickname),${q.q})>0`}
      ${after ? db`AND f.public_id>${after.id}` : db``}
      ORDER BY f.public_id LIMIT ${q.limit + 1}`;
    return finish(rows, publicMember);
  });
  app.get("/api/people/:id", async req => {
    const {id} = path.parse(req.params);
    const [row] = await db<Member[]>`${members(req.owner)} AND f.public_id=${id}`;
    return publicMember(row ?? missing());
  });
  app.get("/api/people/:id/writings", async req => {
    const {id} = path.parse(req.params);
    const q = page.extend({ kind: z.enum(["stories","comments"]) }).parse(req.query);
    const {after,finish} = pagination(secret,["writings",req.owner,id,q.kind],q);
    return db.begin("isolation level repeatable read read only", async tx => {
      const [person] = await tx`SELECT owner_id FROM profiles WHERE public_id=${id}
        AND nickname IS NOT NULL AND rules_accepted_at IS NOT NULL AND NOT locked
        AND owner_id<>${req.owner} AND NOT separated(${req.owner},owner_id)`;
      if (!person) return missing();
      const rows = await tx<Ranked<PublicWriting>[]>`
        SELECT p.id,p.created_at,0 AS rank,s.id AS "storyId",s.title,
          left(p.body,600) AS text,p.parent_id IS NOT NULL AS reply
        FROM posts p JOIN posts s ON s.id=coalesce(p.story_id,p.id) AND NOT s.hidden
        LEFT JOIN posts root ON root.id=p.parent_id
        WHERE p.owner_id=${person.owner_id} AND p.profile_id=${person.owner_id}
          AND NOT p.hidden AND (p.story_id IS NULL)=${q.kind === "stories"}
          AND NOT separated(${req.owner},s.owner_id)
          AND (p.parent_id IS NULL OR (NOT root.hidden AND NOT separated(${req.owner},root.owner_id)))
          ${after ? tx`AND (p.created_at,p.id)<(${after.created_at},${after.id})` : tx``}
        ORDER BY p.created_at DESC,p.id DESC LIMIT ${q.limit + 1}`;
      return finish(rows, ({id,storyId,title,text,reply,created_at}) =>
        ({id,storyId,title,text,reply,createdAt:created_at.toISOString()}));
    });
  });
}

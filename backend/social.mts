import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { DB } from "./db.mts";
import { withOwner } from "./identity.mts";
import { pagination } from "./pages.mts";
import { missing, page, path } from "./validation.mts";

export function social(app: FastifyInstance, db: DB, secret: string) {
  app.put("/api/people/:id", async (req, res) => {
    const { id } = path.parse(req.params);
    const { action } = z.strictObject({
      action: z.enum(["follow", "unfollow", "block", "unblock"]),
    }).parse(req.body);
    const me = req.owner;
    await withOwner(db, req, async tx => {
      const [person] = await tx`SELECT owner_id FROM profiles WHERE public_id=${id}
        AND owner_id<>${me} AND nickname IS NOT NULL`;
      if (!person) return missing();
      const other = person.owner_id;
      // Serialize opposite requests so a racing follow cannot survive a block.
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${[me,other].sort().join(":")}, 882))`;
      if (action === "block") {
        await tx`DELETE FROM connections WHERE source=${other} AND target=${me} AND kind='follow'`;
        await tx`INSERT INTO connections(source,target,kind) VALUES (${me},${other},'block')
          ON CONFLICT(source,target) DO UPDATE SET kind='block',created_at=clock_timestamp()`;
      } else if (action === "follow") {
        const [ok] = await tx`SELECT 1 WHERE NOT separated(${me},${other})`;
        if (!ok) return missing();
        await tx`INSERT INTO connections(source,target,kind) VALUES (${me},${other},'follow') ON CONFLICT DO NOTHING`;
      } else {
        await tx`DELETE FROM connections WHERE source=${me} AND target=${other}
          AND kind=${action === "unblock" ? "block" : "follow"}`;
      }
    });
    return res.code(204).send();
  });

  app.get("/api/me/people", async req => {
    const q = page.extend({ list: z.enum(["following","followers","blocked"]) }).parse(req.query);
    const { after, finish } = pagination(secret, ["people",req.owner,q.list], q);
    const incoming = q.list === "followers";
    const rows = await db<{id:string; nickname:string; following:boolean; followsMe:boolean; rank:number; created_at:Date}[]>`
      SELECT f.public_id AS id,f.nickname,c.created_at,0 AS rank,
        follows(${req.owner},f.owner_id) AS following,follows(f.owner_id,${req.owner}) AS "followsMe"
      FROM connections c JOIN profiles f ON f.owner_id=${incoming ? db`c.source` : db`c.target`}
      WHERE ${incoming ? db`c.target` : db`c.source`}=${req.owner}
        AND c.kind=${q.list === "blocked" ? "block" : "follow"}
        ${after ? db`AND (c.created_at,f.public_id)<(${after.created_at},${after.id})` : db``}
      ORDER BY c.created_at DESC,f.public_id DESC LIMIT ${q.limit+1}`;
    return finish(rows, ({id,nickname,following,followsMe}) => ({id,nickname,following,followsMe}));
  });
}

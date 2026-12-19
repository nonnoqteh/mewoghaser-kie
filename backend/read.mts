import type { FastifyInstance } from "fastify";
import type { DB } from "./db.mts";
import type { Story, StoryComment, Reaction } from "../src/lib/api.ts";
import { discussion, feed, page, path, missing } from "./validation.mts";
import { pagination } from "./pages.mts";

type CommonRow = Pick<Story, "id" | "body"> & {
  person?: Story["person"];
  is_mine: boolean;
  detached: boolean;
  avatar: boolean;
  coat: number;
  extras: string[];
  child_count: number;
  nickname: string | null;
  created_at: Date;
  reaction: Reaction | null;
  likes: number;
  dislikes: number;
};
type StoryRow = CommonRow &
  Pick<Story, "narrator" | "title" | "tags" | "category" | "saved"> & {
    views: number;
    counts: Story["poll"]["counts"];
    choice: Story["poll"]["mine"];
  };
export type CommentRow = CommonRow & {
  story_id: string;
  parent_id: string | null;
};
type Ranked<T> = T & { rank: number };

function common(row: CommonRow) {
  return {
    id: row.id,
    isMine: row.is_mine,
    ...(row.person && !row.is_mine ? { person: row.person } : {}),
    ...(row.is_mine ? { anonymous: row.detached } : {}),
    author: { nickname: row.nickname },
    createdAt: row.created_at.toISOString(),
    reactions: { likes: row.likes, dislikes: row.dislikes, mine: row.reaction },
  };
}
function asStory(row: StoryRow): Story {
  return {
    ...common(row),
    narrator: row.narrator,
    title: row.title,
    body: row.body,
    category: row.category,
    tags: row.tags,
    poll: { counts: row.counts, mine: row.choice },
    views: row.views,
    commentCount: row.child_count,
    saved: row.saved,
  };
}
export function asComment(row: CommentRow): StoryComment {
  return {
    ...common(row),
    ...(row.avatar && row.nickname
      ? { avatar: { coat: row.coat, extras: row.extras } }
      : {}),
    storyId: row.story_id,
    parentId: row.parent_id,
    text: row.body,
    replyCount: row.child_count,
  };
}

export function reads(app: FastifyInstance, sql: DB, secret: string) {
  const person = (owner: string) => sql`CASE WHEN f.owner_id IS NOT NULL AND f.owner_id<>${owner} THEN
    json_build_object('id',f.public_id,'nickname',f.nickname,'following',follows(${owner},f.owner_id),
      'followsMe',follows(f.owner_id,${owner})) END AS person`;
  const storySelect = (owner: string, rank = sql`0`) => sql`
    SELECT ${person(owner)},p.id,p.created_at,p.title,p.narrator,p.body,p.category,p.tags,p.child_count,p.counts,
      p.likes,p.dislikes,p.profile_id IS NULL AS detached,f.nickname,f.avatar,f.coat,f.extras,b.choice,r.reaction,(s.post_id IS NOT NULL) AS saved,
      p.views,${rank} AS rank,p.owner_id=${owner} AS is_mine
    FROM posts p
    LEFT JOIN profiles f ON f.owner_id=p.profile_id
    LEFT JOIN ballots b ON b.post_id=p.id AND b.owner_id=${owner}
    LEFT JOIN reactions r ON r.post_id=p.id AND r.owner_id=${owner}
    LEFT JOIN bookmarks s ON s.post_id=p.id AND s.owner_id=${owner}
    WHERE p.story_id IS NULL AND NOT p.hidden AND NOT separated(${owner},p.owner_id)`;

  app.get("/api/stories/:id", async (req) => {
    const { id } = path.parse(req.params);
    const [row] = await sql<
      Ranked<StoryRow>[]
    >`${storySelect(req.owner)} AND p.id=${id}`;
    return asStory(row ?? missing());
  });

  app.get("/api/stories", async (req) => {
    const q = feed.parse(req.query);
    const { after, finish } = pagination(
      secret,
      [
        "stories",
        q.category,
        q.sort,
        q.saved,
        q.scope,
        q.q,
        q.saved === "true" || q.scope ? req.owner : null,
      ],
      q,
    );
    const rank = {
      latest: sql`0`, trending: sql`p.child_count`, views: sql`p.views`, likes: sql`p.likes`,
    }[q.sort];
    const ranked = q.sort !== "latest";
    const rows = await sql<Ranked<StoryRow>[]>`${storySelect(req.owner, rank)}
      ${q.scope === "mutual" ? sql`AND follows(${req.owner},p.profile_id) AND follows(p.profile_id,${req.owner})` : sql``}
      ${q.scope === "mine" ? sql`AND p.owner_id=${req.owner}` : sql``}
      ${q.scope === "voted" ? sql`AND b.post_id IS NOT NULL` : sql``}
      ${q.scope === "liked" ? sql`AND r.reaction='like'` : sql``}
      ${
        q.q
          ? sql`AND p.id IN (
        SELECT post_id FROM story_search
        WHERE story_pairs(folded) @> story_pairs(${q.q})
          AND strpos(folded, ${q.q}) > 0
      )`
          : sql``
      }
      ${q.category ? sql`AND (p.category=${q.category} OR ${q.category}=ANY(p.tags))` : sql``}
      ${q.saved === "true" ? sql`AND s.post_id IS NOT NULL` : sql``}
      ${
        !after
          ? sql``
          : ranked
            ? sql`AND (${rank},p.created_at,p.id)<(${after.rank},${after.created_at},${after.id})`
            : sql`AND (p.created_at,p.id)<(${after.created_at},${after.id})`
      }
      ORDER BY ${ranked ? sql`${rank} DESC,` : sql``} p.created_at DESC,p.id DESC
      LIMIT ${q.limit + 1}`;
    return finish(rows, asStory);
  });

  app.get("/api/me/comments", async (req) => {
    const q = page.parse(req.query);
    const { after, finish } = pagination(secret, ["my-comments", req.owner], q);
    const rows = await sql<Ranked<CommentRow>[]>`
      SELECT p.id,p.story_id,p.parent_id,p.body,p.created_at,p.likes,p.dislikes,p.child_count,
        true AS is_mine,p.profile_id IS NULL AS detached,f.nickname,f.avatar,f.coat,f.extras,r.reaction,0 AS rank
      FROM posts p
      JOIN posts story ON story.id=p.story_id AND NOT story.hidden
      LEFT JOIN posts parent ON parent.id=p.parent_id
      LEFT JOIN profiles f ON f.owner_id=p.profile_id
      LEFT JOIN reactions r ON r.post_id=p.id AND r.owner_id=${req.owner}
      WHERE p.owner_id=${req.owner} AND NOT separated(${req.owner},story.owner_id) AND NOT separated(${req.owner},parent.owner_id) AND NOT p.hidden AND (p.parent_id IS NULL OR NOT parent.hidden)
      ${after ? sql`AND (p.created_at,p.id)<(${after.created_at},${after.id})` : sql``}
      ORDER BY p.created_at DESC,p.id DESC LIMIT ${q.limit + 1}`;
    return finish(rows, asComment);
  });

  for (const replies of [false, true]) {
    app.get(
      replies ? "/api/comments/:id/replies" : "/api/stories/:id/comments",
      async (req) => {
        const { id } = path.parse(req.params);
        const q = replies
          ? { ...page.parse(req.query), sort: "oldest" }
          : discussion.parse(req.query);
        const { after, finish } = pagination(
          secret,
          [replies ? "replies" : "comments", id, q.sort],
          q,
        );
        const asc = q.sort === "oldest";
        const rank =
          q.sort === "popular"
            ? sql`(p.likes-p.dislikes)`
            : q.sort === "discussed"
              ? sql`p.child_count`
              : null;
        const order = asc ? sql`ASC` : sql`DESC`;
        const rows = await sql.begin(
          "isolation level repeatable read read only",
          async (tx) => {
            const [target] = await tx`SELECT 1 FROM posts t
          WHERE t.id=${id} AND NOT separated(${req.owner},t.owner_id) AND NOT t.hidden AND t.parent_id IS NULL AND
          ${replies ? sql`EXISTS (SELECT 1 FROM posts WHERE id=t.story_id AND NOT hidden AND NOT separated(${req.owner},owner_id))` : sql`t.story_id IS NULL`}`;
            if (!target) missing();
            return tx<Ranked<CommentRow>[]>`
          SELECT ${person(req.owner)},p.id,p.story_id,p.parent_id,p.body,p.created_at,p.likes,p.dislikes,p.child_count,p.owner_id=${req.owner} AS is_mine,
            p.profile_id IS NULL AS detached,f.nickname,f.avatar,f.coat,f.extras,r.reaction,${rank ?? sql`0`} AS rank
          FROM posts p
          LEFT JOIN profiles f ON f.owner_id=p.profile_id
          LEFT JOIN reactions r ON r.post_id=p.id AND r.owner_id=${req.owner}
          WHERE NOT p.hidden AND NOT separated(${req.owner},p.owner_id) AND ${replies ? sql`p.parent_id=${id}` : sql`p.story_id=${id} AND p.parent_id IS NULL`}
          ${
            !after
              ? sql``
              : rank
                ? sql`AND (${rank},p.created_at,p.id)<(${after.rank},${after.created_at},${after.id})`
                : sql`AND (p.created_at,p.id) ${asc ? sql`>` : sql`<`} (${after.created_at},${after.id})`
          }
          ORDER BY ${rank ? sql`${rank} DESC,` : sql``} p.created_at ${order},p.id ${order}
          LIMIT ${q.limit + 1}`;
          },
        );
        return finish(rows, asComment);
      },
    );
  }
}

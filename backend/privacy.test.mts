import test, { after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { buildApp } from "./app.mts";
import { testDatabase } from "./test-db.mts";

const { db, close } = await testDatabase();
const env = {
  NODE_ENV: "test" as const,
  APP_ORIGIN: "https://example.test",
  SESSION_SECRET: randomUUID(),
  ADMIN_TOKEN: randomUUID(),
};
const app = await buildApp(db, env);
after(async () => {
  await app.close();
  await close();
});
let next = 0;
function user() {
  const ip = "192.0.2." + ++next;
  let cookie = "";
  let registration: Promise<void> | undefined;
  async function register() {
    const created = await app.inject({
      method: "PUT", url: "/api/me/profile", payload: profile,
      remoteAddress: ip, headers: { origin: env.APP_ORIGIN, cookie },
    });
    assert.equal(created.statusCode, 200, created.body);
    cookie = String(created.headers["set-cookie"] ?? cookie).split(";")[0];
  }
  return async (
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    payload?: object,
    status = 200,
    key?: string,
  ) => {
    if (!cookie && !path.startsWith("/admin/") && !["/me", "/me/profile", "/recover"].includes(path))
      await (registration ??= register());
    const res = await app.inject({
      method,
      url: "/api" + path,
      remoteAddress: ip,
      headers: {
        origin: env.APP_ORIGIN,
        cookie,
        ...(key ? { "idempotency-key": key } : {}),
      },
      payload,
    });
    assert.equal(
      res.statusCode,
      status,
      method + " " + path + " expected " + status + " got " + res.statusCode,
    );
    if (res.headers["set-cookie"])
      cookie = String(res.headers["set-cookie"]).split(";")[0];
    assert.match(String(res.headers["cache-control"]), /no-store/);
    if (status === 204) {
      assert.equal(res.body, "");
      return;
    }
    return res.json();
  };
}
const profile = { locked: false, acceptedRules: true, nickname: "بادام", coat: 1, avatar: true, extras: [] };
const story = {
  narrator: "BOY",
  title: "عنوان",
  category: "کراش",
  body: "متن آزمایشی",
  tags: ["آزمایش"],
};
const root = { text: "نظر اول", parentId: null };

test("only one recovery succeeds, preserving profile and activity and revoking the original device", async () => {
  const a = user(),
    b = user(),
    c = user();
  await a("PUT", "/me/profile", profile);
  const { id } = await a("POST", "/stories", story, 201);
  const { code, expiresAt } = await a("POST", "/me/recovery");
  assert.equal(code.length, 43);
  assert.deepEqual(await a("GET", "/me/recovery"), { expiresAt });
  assert.equal(
    (await db`SELECT 1 FROM account_state WHERE recovery_digest=${code}`)
      .length,
    0,
  );
  const results = await Promise.all(
    [b, c].map(async (who) => {
      const res = await app.inject({
        method: "POST",
        url: "/api/recover",
        headers: { origin: env.APP_ORIGIN },
        payload: { code },
      });
      if (res.statusCode === 204) {
        const cookie = String(res.headers["set-cookie"]).split(";")[0];
        const mine = await app.inject({
          url: "/api/stories?scope=mine",
          headers: { cookie },
        });
        assert.equal(mine.json().items[0].id, id);
        const me = await app.inject({ url: "/api/me", headers: { cookie } });
        assert.deepEqual(me.json().profile, profile);
      }
      await who("POST", "/recover", { code }, 401);
      return res.statusCode;
    }),
  );
  assert.deepEqual(results.sort(), [204, 401]);
  await a("PUT", "/me/profile", profile, 401);
  assert.equal((await a("GET", "/me")).profile, null);
});

test("code replacement, revocation, session switch confirmation and logout", async () => {
  const a = user(),
    b = user();
  await a("PUT", "/me/profile", profile);
  const first = await a("POST", "/me/recovery");
  const second = await a("POST", "/me/recovery");
  await b("POST", "/recover", { code: first.code }, 401);
  await a("DELETE", "/me/recovery", undefined, 204);
  await b("POST", "/recover", { code: second.code }, 401);
  const current = await a("POST", "/me/recovery");
  await a("POST", "/logout", undefined, 204);
  assert.equal((await a("GET", "/me")).profile, null);
  await b("GET", "/me");
  await b("POST", "/recover", { code: current.code }, 409);
  await b(
    "POST",
    "/recover",
    { code: current.code, replaceSession: true },
    204,
  );
  assert.deepEqual((await b("GET", "/me")).profile, profile);
  assert.equal((await b("GET", "/me/recovery")).expiresAt, null);
});

test("retrying a story or reply does not duplicate content or counters", async () => {
  const a = user(),
    b = user();
  const key = randomUUID();
  await a("GET", "/me");
  await a("POST", "/stories", story, 403, key);
  await a("PUT", "/me/profile", profile);
  const [one, two] = await Promise.all(
    [1, 2].map(() => a("POST", "/stories", story, 201, key)),
  );
  assert.equal(one.id, two.id);
  await a("POST", "/stories", { ...story, title: "نام تازه" }, 409, key);
  assert.equal((await a("GET", "/stories?scope=mine")).items.length, 1);
  await b("PUT", "/me/profile", profile);
  assert.notEqual((await b("POST", "/stories", story, 201, key)).id, one.id);
  const path = "/stories/" + one.id;
  const parent = await a("POST", path + "/comments", root, 201);
  const replyKey = randomUUID(),
    reply = { text: "پاسخ", parentId: parent.id };
  const results = await Promise.all(
    Array.from({ length: 6 }, () =>
      a("POST", path + "/comments", reply, 201, replyKey),
    ),
  );
  assert.equal(new Set(results.map((r) => r.id)).size, 1);
  assert.equal((await b("GET", path)).commentCount, 2);
  assert.equal((await b("GET", path + "/comments")).items[0].replyCount, 1);
  await a("DELETE", path, undefined, 204);
  await a("POST", "/stories", story, 410, key);
});

test("private lists and ownership flags stay scoped to the visitor", async () => {
  const a = user(),
    b = user();
  const { id } = await a("POST", "/stories", story, 201);
  await a("POST", "/stories", story, 201);
  const path = "/stories/" + id;
  const page = await a("GET", "/stories?scope=mine&limit=1");
  assert.equal(page.items[0].isMine, true);
  assert.equal((await b("GET", path)).isMine, false);
  await b(
    "GET",
    "/stories?scope=mine&cursor=" + page.nextCursor,
    undefined,
    422,
  );
  await b("PUT", path + "/vote", { choice: "BOY" });
  await b("PUT", path + "/reaction", { reaction: "like" });
  for (const scope of ["liked", "voted"]) {
    assert.equal((await b("GET", "/stories?scope=" + scope)).items[0].id, id);
    assert.equal((await a("GET", "/stories?scope=" + scope)).items.length, 0);
  }
  const comment = await b("POST", path + "/comments", root, 201);
  assert.equal(comment.isMine, true);
  assert.equal((await a("GET", path + "/comments")).items[0].isMine, false);
  assert.equal((await b("GET", "/me/comments")).items[0].id, comment.id);
  assert.equal((await a("GET", "/me/comments")).items.length, 0);
});

test("author removal respects other authors, hidden threads and reply counts", async () => {
  const a = user(),
    b = user();
  const { id } = await a("POST", "/stories", story, 201);
  const path = "/stories/" + id;
  const parent = await b("POST", path + "/comments", root, 201);
  const reply = await a(
    "POST",
    path + "/comments",
    { text: "پاسخ", parentId: parent.id },
    201,
  );
  await a("DELETE", "/comments/" + parent.id, undefined, 404);
  await b("DELETE", path, undefined, 404);
  await a("DELETE", "/stories/" + reply.id, undefined, 404);
  await a("DELETE", "/comments/" + reply.id, undefined, 204);
  assert.equal((await b("GET", path + "/comments")).items[0].replyCount, 0);
  const another = await a(
    "POST",
    path + "/comments",
    { text: "باقی بماند", parentId: parent.id },
    201,
  );
  await b("DELETE", "/comments/" + parent.id, undefined, 204);
  assert.equal((await a("GET", path)).commentCount, 0);
  assert.equal((await a("GET", "/me/comments")).items.length, 0);
  assert.equal(
    (await db`SELECT body FROM posts WHERE id=${another.id}`)[0].body,
    "باقی بماند",
  );
  await a("DELETE", path, undefined, 204);
  await b("GET", path, undefined, 404);
  const [erased] =
    await db`SELECT body,tags,profile_id FROM posts WHERE id=${id}`;
  assert.equal(erased.body, "[حذف شده]");
  assert.equal(erased.profile_id, null);
  assert.deepEqual(erased.tags, []);
});

test("account erasure revokes recovery and removes only its own activity atomically", async () => {
  const a = user(),
    b = user();
  await a("PUT", "/me/profile", profile);
  const { code } = await a("POST", "/me/recovery");
  const mine = await a("POST", "/stories", story, 201, randomUUID());
  const { id } = await b("POST", "/stories", story, 201);
  const path = "/stories/" + id;
  const parent = await b("POST", path + "/comments", root, 201);
  await a(
    "POST",
    path + "/comments",
    { text: "پاسخ", parentId: parent.id },
    201,
  );
  await a("PUT", "/comments/" + parent.id + "/reaction", {
    reaction: "dislike",
  });
  await a("PUT", path + "/reaction", { reaction: "like" });
  await a("PUT", path + "/saved", { saved: true });
  await a(
    "POST",
    "/reports",
    { targetType: "story", targetId: id, reason: "other" },
    202,
  );
  for (const who of [a, b])
    await who("PUT", path + "/vote", { choice: "GIRL" });
  const [{ owner_id: owner }] =
    await db`SELECT owner_id FROM posts WHERE id=${mine.id}`;
  await a("DELETE", "/me", {}, 422);
  assert.equal((await b("GET", path)).poll.counts.GIRL, 2);
  await a("DELETE", "/me", { confirm: "DELETE" }, 204);
  await user()("POST", "/recover", { code }, 401);
  await b("GET", "/stories/" + mine.id, undefined, 404);
  const result = await b("GET", path);
  assert.equal(result.poll.counts.GIRL, 1);
  assert.equal(result.poll.mine, "GIRL");
  assert.equal(result.reactions.likes, 0);
  assert.equal(result.commentCount, 1);
  const rootRow = (await b("GET", path + "/comments")).items[0];
  assert.equal(rootRow.replyCount, 0);
  assert.equal(rootRow.reactions.dislikes, 0);
  for (const table of [
    "profiles",
    "submissions",
    "posts",
    "ballots",
    "reactions",
    "bookmarks",
  ])
    assert.equal(
      (await db`SELECT 1 FROM ${db(table)} WHERE owner_id=${owner}`).length,
      0,
    );
  assert.equal(
    (await db`SELECT 1 FROM reports WHERE reporter_id=${owner}`).length,
    0,
  );
});

test("monitoring is opt-in and exposes route templates without user data", async (t) => {
  assert.equal((await app.inject({ url: "/metrics" })).statusCode, 404);
  const token = randomUUID();
  const observed = await buildApp(db, { ...env, METRICS_TOKEN: token });
  t.after(() => observed.close());
  const id = randomUUID();
  await observed.inject({ url: "/api/stories/" + id + "?q=private-value" });
  assert.equal((await observed.inject({ url: "/metrics" })).statusCode, 401);
  const registered = await observed.inject({ method: "PUT", url: "/api/me/profile", payload: profile, headers: { origin: env.APP_ORIGIN } });
  const search = await observed.inject({
    url: "/api/stories?q=private-query",
    headers: { cookie: String(registered.headers["set-cookie"]).split(";")[0], "x-request-id": "client-id" },
  });
  assert.equal(search.statusCode, 200);
  assert.match(String(search.headers["x-request-id"]), /^[a-f0-9-]{36}$/);
  const response = await observed.inject({
    url: "/metrics",
    headers: { authorization: "Bearer " + token },
  });
  assert.equal(response.statusCode, 200);
  assert.match(response.body, /mewo_http_requests_total/);
  assert.match(response.body, /mewo_story_search_total/);
  assert.doesNotMatch(response.body, /private-query/);
  assert.match(response.body, /mewo_http_duration_seconds_bucket/);
  assert.ok(response.body.includes("/api/stories/:id"));
  assert.ok(
    !response.body.includes(id) && !response.body.includes("private-value"),
  );
});

test("expired submissions and recovery codes are no longer usable and get cleaned up", async () => {
  const { cleanupExpired } = await import("./cleanup.mts");
  const a = user();
  await a("PUT", "/me/profile", profile);
  const key = randomUUID();
  const { id } = await a("POST", "/stories", story, 201, key);
  const { code } = await a("POST", "/me/recovery");
  const [{ owner_id: owner }] =
    await db`SELECT owner_id FROM posts WHERE id=${id}`;
  await db`UPDATE account_state SET recover_until=now()-interval '1 second' WHERE owner_id=${owner}`;
  await db`UPDATE submissions SET expires_at=now()-interval '1 second' WHERE request_key=${key}`;
  await user()("POST", "/recover", { code }, 401);
  await cleanupExpired(db);
  assert.equal(
    (
      await db`SELECT recovery_digest FROM account_state WHERE owner_id=${owner}`
    )[0].recovery_digest,
    null,
  );
  assert.equal(
    (await db`SELECT 1 FROM submissions WHERE request_key=${key}`).length,
    0,
  );
  const fresh = await a("POST", "/stories", story, 201, key);
  assert.notEqual(fresh.id, id);
});

test("a concurrent post cannot survive account erasure", async () => {
  const a = user();
  await a("PUT", "/me/profile", profile);
  const { id } = await a("POST", "/stories", story, 201);
  const [{ owner_id: owner }] =
    await db`SELECT owner_id FROM posts WHERE id=${id}`;
  const [attempt, removal] = await Promise.allSettled([
    a("POST", "/stories", { ...story, title: "هم‌زمان" }, 201),
    a("DELETE", "/me", { confirm: "DELETE" }, 204),
  ]);
  assert.equal(removal.status, "fulfilled");
  if (attempt.status === "rejected")
    assert.match(attempt.reason.message, /got 401/);
  assert.equal(
    (await db`SELECT 1 FROM posts WHERE owner_id=${owner}`).length,
    0,
  );
});

test("bulk erasure subtracts a thread only once even if the owner also replied", async () => {
  const a = user(),
    b = user();
  const { id } = await b("POST", "/stories", story, 201);
  const path = "/stories/" + id;
  const parent = await a("POST", path + "/comments", root, 201);
  await a(
    "POST",
    path + "/comments",
    { text: "پاسخ من", parentId: parent.id },
    201,
  );
  await b(
    "POST",
    path + "/comments",
    { text: "پاسخ دیگر", parentId: parent.id },
    201,
  );
  await b("POST", path + "/comments", root, 201);
  assert.equal((await b("GET", path)).commentCount, 4);
  await a("DELETE", "/me", { confirm: "DELETE" }, 204);
  assert.equal((await b("GET", path)).commentCount, 1);
  assert.equal((await b("GET", "/me/comments")).items.length, 1);
});

test("owner edits preserve detached identity and hidden content leaves stats", async () => {
  const a = user(),
    b = user();
  await a("PUT", "/me/profile", profile);
  const { id } = await a("POST", "/stories", story, 201);
  const url = "/stories/" + id;
  const edit = { title: "عنوان جدید", body: "متن تازه" };
  await b("PUT", url, edit, 404);
  await a("PUT", url, edit, 204);
  await a("PUT", url, { ...edit, anonymous: true }, 422);
  await db`UPDATE posts SET profile_id=NULL WHERE id=${id}`;
  await a("PUT", url, edit, 204);
  const result = await b("GET", url);
  assert.equal(result.title, edit.title);
  assert.equal(result.author.nickname, null);
  const note = await a("POST", url + "/comments", root, 201);
  assert.equal(note.avatar.coat, 1);
  await db`UPDATE posts SET profile_id=NULL WHERE id=${note.id}`;
  await b("PUT", "/comments/" + note.id, { text: "تغییر" }, 404);
  await a(
    "PUT",
    "/comments/" + note.id,
    { text: "تغییر" },
    204,
  );
  const updated = (await b("GET", url + "/comments")).items[0];
  assert.equal(updated.text, "تغییر");
  assert.equal(updated.avatar, undefined);
  await a("PUT", url + "/reaction", { reaction: "like" });
  await b("PUT", url + "/reaction", { reaction: "like" });
  await b("PUT", "/comments/" + note.id + "/reaction", { reaction: "like" });
  await a("PUT", url + "/vote", { choice: "GIRL" });
  assert.deepEqual(await a("GET", "/me/stats"), {
    stories: 1,
    comments: 1,
    votes: 1,
    likes: 2,
  });
  await a("DELETE", url, undefined, 204);
  assert.deepEqual(await a("GET", "/me/stats"), {
    stories: 0,
    comments: 0,
    votes: 0,
    likes: 0,
  });
});
test("daily progress follows recovery, counts distinct activities once and is erased", async () => {
  const a = user(),
    b = user();
  await a("PUT", "/me/profile", profile);
  const key = randomUUID();
  const { id } = await a("POST", "/stories", story, 201, key);
  await a("POST", "/stories", story, 201, key);
  assert.equal((await a("GET", "/me/progress")).days, 0);
  await a("PUT", "/stories/" + id + "/saved", { saved: true });
  await a("PUT", "/stories/" + id + "/vote", { choice: "BOTH" });
  const earned = await a("GET", "/me/progress");
  assert.equal(earned.days, 1);
  assert.equal(earned.today.length, 3);
  await b("PUT", "/me/profile", profile);
  assert.equal((await b("GET", "/me/progress")).days, 0);
  const { code } = await a("POST", "/me/recovery");
  await b("POST", "/recover", { code, replaceSession: true }, 204);
  assert.deepEqual(await b("GET", "/me/progress"), earned);
  await b("DELETE", "/me", { confirm: "DELETE" }, 204);
  await b("GET", "/me/progress", undefined, 403);
});

test("outfits require server-earned XP and only one can be equipped", async () => {
  const a = user();
  const save = (extras: string[], status = 200) =>
    a("PUT", "/me/profile", { ...profile, extras }, status);
  await save([]);
  await save(["شال نعناعی"], 403);
  const { id } = await a("POST", "/stories", story, 201);
  await save(["شال نعناعی", "عینک"]);
  await save(["ملوان"], 403);
  await a("PUT", "/stories/" + id + "/saved", { saved: true });
  await save(["ملوان", "شال نعناعی"], 422);
  await save(["ملوان", "تاج", "عینک", "پاپیون"]);
  assert.deepEqual((await a("GET", "/me")).profile.extras, [
    "ملوان",
    "تاج",
    "عینک",
    "پاپیون",
  ]);
  await save([]);
});

test("private notifications exclude self, duplicate and removed activity", async () => {
  const a = user(),
    b = user(),
    c = user();
  const { id } = await a("POST", "/stories", story, 201);
  const path = "/stories/" + id;
  const inbox = "/me/notifications";
  await a("POST", path + "/comments", root, 201);
  const note = await b(
    "POST",
    path + "/comments",
    root,
    201,
  );
  await c("POST", path + "/comments", { text: "پاسخ", parentId: note.id }, 201);
  await c("PUT", "/comments/" + note.id + "/reaction", { reaction: "like" });
  assert.deepEqual(
    (await b("GET", inbox)).items.map((n: { kind: string }) => n.kind),
    ["like", "reply"],
  );
  for (let i = 0; i < 2; i++)
    await b("PUT", path + "/reaction", { reaction: "like" });
  const { items } = await a("GET", inbox);
  assert.deepEqual(
    items.map((n: { kind: string }) => n.kind),
    ["like", "comment"],
  );
  assert.equal(items[1].actor, undefined);
  const ids = [items[1].id];
  await b("PUT", inbox + "/read", { ids }, 204);
  assert.equal((await a("GET", inbox)).items[1].seen, false);
  await a("PUT", inbox + "/read", { ids }, 204);
  assert.equal((await a("GET", inbox)).items[1].seen, true);
  await b("PUT", path + "/reaction", { reaction: null });
  assert.equal((await a("GET", inbox)).items.length, 1);
  await b("DELETE", "/comments/" + note.id, undefined, 204);
  assert.equal((await a("GET", inbox)).items.length, 0);
  assert.equal((await b("GET", inbox)).items.length, 0);
});

test("private support isolates senders, retries safely, permits only admin replies and erases with owner", async () => {
  const sender = user(), stranger = user();
  const post = { topic: "bug", body: "  فرم کار نمی‌کنه  " };
  const key = randomUUID();
  await sender("PUT", "/me/profile", profile);
  await sender("POST", "/support", { ...post, body: " " }, 422, key);
  const { id } = await sender("POST", "/support", post, 201, key);
  assert.equal((await sender("POST", "/support", post, 201, key)).id, id);
  await sender("POST", "/support", { ...post, topic: "idea" }, 409, key);
  assert.deepEqual((await stranger("GET", "/support")).items, []);
  const path = "/admin/support";
  await stranger("GET", path, undefined, 401);
  await sender("PUT", path + "/" + id, { reply: "test" }, 401);
  async function admin(payload?: object, status = 200) {
    const res = await app.inject({
      method: payload ? "PUT" : "GET",
      url: "/api" + path + (payload ? "/" + id : ""),
      headers: { origin: env.APP_ORIGIN, authorization: "Bearer " + env.ADMIN_TOKEN },
      payload,
    });
    assert.equal(res.statusCode, status, res.body);
    return res.json();
  }
  const [item] = (await admin()).items;
  assert.equal(item.body, post.body.trim());
  assert.equal(item.owner_id, undefined);
  await admin({ reply: " " }, 422);
  await admin({ reply: "بررسی شد" });
  await admin({ reply: "تغییر" }, 404);
  assert.deepEqual((await admin()).items, []);
  assert.equal((await sender("GET", "/support")).items[0].reply, "بررسی شد");
  await sender("DELETE", "/me", { confirm: "DELETE" }, 204);
  assert.equal((await db`SELECT id FROM support_messages WHERE id=${id}`).length, 0);
});

test("support paginates privately and limits frequent submissions", async () => {
  const a = user();
  for (let i=0; i<5; i++)
    await a("POST", "/support", { topic:"idea", body: String(i) }, 201, randomUUID());
  await a("POST", "/support", { topic:"idea", body:"extra" }, 429, randomUUID());
  const first = await a("GET", "/support?limit=3");
  const second = await a("GET", "/support?cursor=" + first.nextCursor);
  assert.equal(new Set([...first.items,...second.items].map(x => x.id)).size, 5);
  await user()("GET", "/support?cursor=" + first.nextCursor, undefined, 422);
});

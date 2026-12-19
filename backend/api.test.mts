import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { buildApp } from "./app.mts";
import { migrate } from "./db.mts";

import { testDatabase } from "./test-db.mts";
const { db, close } = await testDatabase();
const env = {
  NODE_ENV: "test" as const,
  APP_ORIGIN: "https://example.test",
  SESSION_SECRET: randomUUID(),
  ADMIN_TOKEN: randomUUID(),
};
const app = await buildApp(db, env);
before(async () => {
  await migrate(db);
});
after(async () => {
  await app.close();
  await close();
});

let next = 0;
function visitor(server = app, ip = "192.0.2." + ++next) {
  let cookie = "";
  let registration: Promise<void> | undefined;
  async function register() {
    const created = await server.inject({
      method: "PUT", url: "/api/me/profile", payload: profile,
      remoteAddress: ip, headers: { origin: env.APP_ORIGIN, cookie },
    });
    assert.equal(created.statusCode, 200, created.body);
    cookie = String(created.headers["set-cookie"] ?? cookie).split(";")[0];
  }
  return async (
    method: "GET" | "PUT" | "POST" | "DELETE",
    url: string,
    payload?: object | string,
    status = 200,
    admin = false,
  ) => {
    if (!cookie && !url.startsWith("/admin/") && !["/me", "/me/profile", "/recover"].includes(url))
      await (registration ??= register());
    const res = await server.inject({
      method,
      url: "/api" + url,
      remoteAddress: ip,
      headers: {
        origin: env.APP_ORIGIN,
        cookie,
        ...(admin ? { authorization: "Bearer " + env.ADMIN_TOKEN } : {}),
      },
      payload,
    });
    assert.equal(res.statusCode, status, method + " " + url + " " + res.body);
    assert.match(String(res.headers["cache-control"]), /no-store/);
    if (res.headers["set-cookie"])
      cookie = String(res.headers["set-cookie"]).split(";")[0];
    if (status === 204) return;
    const data = res.json();
    if (status >= 400) assert.ok(data.error.code && data.error.message);
    return data;
  };
}
const story = {
  narrator: "BOY",
  title: "  قرارمون به هم خورد ",
  body: "قرار بود همدیگه رو ببینیم ولی دیر رسیدم.",
  category: "دوراهی رابطه",
  tags: ["قرار"],
  nickname: "دارچین",
};
const profile = { locked: false, acceptedRules: true, nickname: "دارچین", coat: 0, extras: ["عینک"], avatar: true };

test("existing profile needs one acceptance and keeps its original consent date", async () => {
  const a = visitor();
  const old = { ...profile, nickname: "LegacyCat" };
  await a("PUT", "/me/profile", old);
  await db`UPDATE profiles SET rules_accepted_at=NULL WHERE nickname=${old.nickname}`;
  assert.deepEqual((await a("GET", "/me")).profile, { ...old, acceptedRules: false });
  await a("GET", "/stories", undefined, 403);
  await a("PUT", "/me/profile", old);
  await a("GET", "/stories");
  const stamp = async () => (await db`SELECT rules_accepted_at::text AS stamp FROM profiles WHERE nickname=${old.nickname}`)[0].stamp;
  const first = await stamp();
  assert.ok(first);
  await a("PUT", "/me/profile", { ...old, coat: 1 });
  assert.equal(await stamp(), first);
});

test("guest privacy, current profile names, ownership and two independent browsers", async () => {
  const a = visitor(),
    b = visitor();
  assert.deepEqual(await a("GET", "/me"), { profile: null });
  await a("POST", "/stories", story, 403);
  await a("GET", "/stories", undefined, 403);
  await a("PUT", "/me/profile", { ...profile, acceptedRules: false }, 422);
  await a("PUT", "/me/profile", { ...profile, nickname: "  " }, 422);
  assert.deepEqual(await a("PUT", "/me/profile", profile), profile);
  const guest = await a("POST", "/stories", story, 201);
  await db`UPDATE posts SET profile_id=NULL WHERE id=${guest.id}`;
  const post = await a("POST", "/stories", story, 201);
  assert.deepEqual(Object.keys(post), ["id"]);
  const item = await b("GET", "/stories/" + post.id);
  assert.equal(item.title, story.title.trim());
  assert.deepEqual(item.author, { nickname: "دارچین" });
  assert.equal(item.poll.mine, null);
  assert.equal(item.saved, false);
  assert.deepEqual(item.tags, story.tags);
  assert.deepEqual(await b("GET", "/me"), { profile });
  await a("PUT", "/me/profile", { ...profile, nickname: "پشمک" });
  await b("PUT", "/me/profile", { ...profile, nickname: "فندق" });
  assert.deepEqual((await b("GET", "/stories/" + guest.id)).author, {
    nickname: null,
  });
  assert.deepEqual((await b("GET", "/stories/" + post.id)).author, {
    nickname: "پشمک",
  });
  assert.equal((await a("GET", "/me")).profile.nickname, "پشمک");
});

test("concurrent votes, personal state, switching, repeats and bookmarks", async () => {
  const a = visitor(),
    b = visitor();
  const { id } = await a("POST", "/stories", story, 201);
  const path = "/stories/" + id;
  await Promise.all(
    Array.from({ length: 12 }, () =>
      a("PUT", path + "/vote", { choice: "BOY" }),
    ),
  );
  const users = Array.from({ length: 20 }, () => visitor());
  await Promise.all(
    users.map((v) => v("PUT", path + "/vote", { choice: "BOTH" })),
  );
  const poll = await a("PUT", path + "/vote", { choice: "NO_OPINION" });
  assert.deepEqual(poll, {
    mine: "NO_OPINION",
    counts: { BOY: 0, GIRL: 0, BOTH: 20, NOT_ENOUGH_INFO: 0, NO_OPINION: 1 },
  });
  assert.equal((await b("GET", path)).poll.mine, null);
  await b("POST", path + "/comments", { text: "نظر داغ", parentId: null }, 201);
  assert.equal(
    (await a("GET", "/stories?sort=trending&limit=1")).items[0].id,
    id,
  );
  await a("PUT", path + "/reaction", { reaction: "like" });
  await a("PUT", path + "/reaction", { reaction: "like" });
  assert.equal((await b("GET", path)).reactions.likes, 1);
  assert.deepEqual(
    await a("PUT", path + "/reaction", { reaction: "dislike" }),
    { likes: 0, dislikes: 1, mine: "dislike" },
  );
  assert.deepEqual(await a("PUT", path + "/reaction", { reaction: null }), {
    likes: 0,
    dislikes: 0,
    mine: null,
  });
  await a("PUT", path + "/saved", { saved: true });
  assert.equal((await a("GET", "/stories?saved=true")).items[0].id, id);
  assert.equal((await b("GET", "/stories?saved=true")).items.length, 0);
  await a("PUT", path + "/saved", { saved: false });
  assert.equal((await a("GET", path)).saved, false);
});

test("stable pagination, sort and filter binding", async () => {
  const a = visitor();
  for (let i = 0; i < 3; i++)
    await a(
      "POST",
      "/stories",
      { ...story, body: story.body + i, category: "کراش" },
      201,
    );
  const url = "/stories?limit=2&category=" + encodeURIComponent("کراش");
  const { items, nextCursor } = await a("GET", url);
  const last = await a("GET", url + "&cursor=" + nextCursor);
  assert.equal(last.nextCursor, null);
  assert.equal(new Set([...items, ...last.items].map((x) => x.id)).size, 3);
  await a("GET", url + "&sort=trending&cursor=" + nextCursor, undefined, 422);
  await a("GET", url + "&cursor=" + nextCursor + "x", undefined, 422);
  await a("GET", "/stories?limit=51", undefined, 422);
});

test("threads, moderation permissions, counters and confidential reports", async () => {
  const a = visitor(),
    b = visitor();
  const path = "/stories/" + (await a("POST", "/stories", story, 201)).id;
  const other = "/stories/" + (await a("POST", "/stories", story, 201)).id;
  const root = await b(
    "POST",
    path + "/comments",
    { text: " نظر ", parentId: null },
    201,
  );
  assert.equal(root.text, "نظر");
  const reply = await a(
    "POST",
    path + "/comments",
    { text: "پاسخ", parentId: root.id },
    201,
  );
  await b("POST", path + "/comments", { text: "دوم", parentId: null }, 201);
  await b("POST", other + "/comments", { text: "x", parentId: root.id }, 422);
  await b("POST", path + "/comments", { text: "x", parentId: reply.id }, 422);
  assert.equal((await a("GET", path)).commentCount, 3);
  const replies = "/comments/" + root.id + "/replies";
  assert.equal((await a("GET", replies)).items[0].id, reply.id);
  await a("PUT", "/comments/" + root.id + "/reaction", { reaction: "like" });
  for (const sort of ["popular", "discussed", "oldest", "latest"]) {
    const url = path + "/comments?sort=" + sort + "&limit=1";
    const first = await a("GET", url);
    if (["popular", "discussed"].includes(sort))
      assert.equal(first.items[0].id, root.id);
    assert.notEqual(
      (await a("GET", url + "&cursor=" + first.nextCursor)).items[0].id,
      first.items[0].id,
    );
  }
  const payload = {
    targetType: "comment",
    targetId: root.id,
    reason: "privacy",
  };
  const report = await a("POST", "/reports", payload, 202);
  assert.deepEqual(await a("POST", "/reports", payload, 202), report);
  const queue = "/admin/reports";
  await b("GET", queue, undefined, 401);
  const admin = await a("GET", queue, undefined, 200, true);
  assert.equal(admin.items[0].id, report.id);
  assert.doesNotMatch(
    JSON.stringify(admin),
    /reporter|owner|profile|nickname/i,
  );
  const review = queue + "/" + report.id;
  await b("PUT", review, { decision: "hide" }, 401);
  assert.equal((await a("GET", path)).commentCount, 3);
  await a("PUT", review, { decision: "hide" }, 200, true);
  await a("PUT", review, { decision: "hide" }, 200, true);
  await a("PUT", review, { decision: "dismiss" }, 409, true);
  assert.equal((await a("GET", path)).commentCount, 1);
  await a("GET", replies, undefined, 404);
  await a(
    "PUT",
    "/comments/" + reply.id + "/reaction",
    { reaction: "like" },
    404,
  );
  const storyReport = await a(
    "POST",
    "/reports",
    { ...payload, targetType: "story", targetId: path.split("/")[2] },
    202,
  );
  await a("PUT", queue + "/" + storyReport.id, { decision: "hide" }, 200, true);
  await b("GET", path, undefined, 404);
  await b("GET", path + "/comments", undefined, 404);
  await b("PUT", path + "/vote", { choice: "BOY" }, 404);
});

test("origin, cookie attributes, validation, malformed JSON and missing resources", async () => {
  const res = await app.inject({ url: "/api/me" });
  assert.match(
    String(res.headers["set-cookie"]),
    /__Host-mewo=.*Path=\/.*HttpOnly.*Secure.*SameSite=Lax/,
  );
  const blocked = await app.inject({
    method: "POST",
    url: "/api/stories",
    payload: story,
  });
  assert.equal(blocked.statusCode, 403);
  const bad = await app.inject({
    method: "POST",
    url: "/api/stories",
    payload: "{",
    headers: { "content-type": "application/json", origin: env.APP_ORIGIN },
  });
  assert.equal(bad.statusCode, 400);
  const a = visitor();
  await a("GET", "/stories/" + randomUUID(), undefined, 404);
  for (const patch of [
    { title: "🐱".repeat(51) },
    { profileId: "bad" },
    { tags: ["x", " x "] },
    { category: "test" },
    { body: "  " },
  ])
    await visitor()("POST", "/stories", { ...story, ...patch }, 422);
  await a("PUT", "/me/profile", { ...profile, extras: ["تاج", "کلاه"] }, 422);
  await a("PUT", "/me/profile", { ...profile, coat: 6 }, 422);
});

test("shared write limit survives switching API instances and cookies", async (t) => {
  const second = await buildApp(db, env);
  t.after(() => second.close());
  const ip = "198.51.100.1";
  for (let i = 0; i < 5; i++)
    await visitor(app, ip)("POST", "/stories", story, 201);
  const res = await second.inject({
    remoteAddress: ip,
    method: "POST",
    url: "/api/stories",
    payload: story,
    headers: { origin: env.APP_ORIGIN },
  });
  assert.equal(res.statusCode, 429);
  assert.ok(Number(res.headers["retry-after"]) > 0);
});

test("moderator can dismiss without hiding, then review a separate reply report", async () => {
  const a = visitor(),
    b = visitor();
  const post = await a("POST", "/stories", story, 201);
  const path = "/stories/" + post.id;
  const root = await a(
    "POST",
    path + "/comments",
    { text: "ریشه", parentId: null },
    201,
  );
  const reply = await b(
    "POST",
    path + "/comments",
    { text: "پاسخ", parentId: root.id },
    201,
  );
  const first = await b(
    "POST",
    "/reports",
    { targetType: "story", targetId: post.id, reason: "other" },
    202,
  );
  await a(
    "PUT",
    "/admin/reports/" + first.id,
    { decision: "dismiss" },
    200,
    true,
  );
  const next = await a(
    "POST",
    "/reports",
    { targetType: "comment", targetId: reply.id, reason: "harassment" },
    202,
  );
  await a("PUT", "/admin/reports/" + next.id, { decision: "hide" }, 200, true);
  assert.equal((await a("GET", path)).commentCount, 1);
  assert.equal(
    (await a("GET", "/comments/" + root.id + "/replies")).items.length,
    0,
  );
  assert.equal(
    (await a("GET", "/admin/reports", undefined, 200, true)).items.length,
    0,
  );
});

test("liveness and database readiness", async () => {
  for (const path of ["/health/live", "/health/ready"]) {
    const response = await app.inject({ url: path });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { ok: true });
  }
});

test("private posts and replies stay unnamed after a rename, with owner access", async () => {
  const a = visitor(),
    b = visitor();
  await a("PUT", "/me/profile", profile);
  await a("POST", "/stories", { ...story, anonymous: true }, 422);
  const { id } = await a("POST", "/stories", story, 201);
  const named = await a("POST", "/stories", story, 201);
  const path = "/stories/" + id + "/comments";
  const root = await a("POST", path, { text: "نظر", parentId: null }, 201);
  const reply = await a(
    "POST",
    path,
    { text: "پاسخ", parentId: root.id },
    201,
  );
  assert.equal(reply.author.nickname, profile.nickname);
  await db`UPDATE posts SET profile_id=NULL WHERE id=${id} OR story_id=${id}`;
  await a("PUT", "/me/profile", {
    ...profile,
    nickname: "نونو",
  });
  const read = await b("GET", "/stories/" + id);
  assert.deepEqual(read.author, { nickname: null });
  assert.equal(read.isMine, false);
  assert.equal((await a("GET", "/stories/" + id)).isMine, true);
  assert.equal(
    (await b("GET", "/stories/" + named.id)).author.nickname,
    "نونو",
  );
  assert.equal((await b("GET", path)).items[0].author.nickname, null);
  assert.equal(
    (await b("GET", "/comments/" + root.id + "/replies")).items[0].author
      .nickname,
    null,
  );
});

test("moderator overview aggregates visible activity without personal data", async () => {
  const a = visitor();
  const path = "/admin/overview";
  await a("GET", path, undefined, 401);
  const stats = () => a("GET", path, undefined, 200, true);
  await a("PUT", "/me/profile", profile);
  const start = await stats();
  const { id } = await a("POST", "/stories", story, 201);
  await a(
    "POST",
    "/stories/" + id + "/comments",
    { text: "نظر", parentId: null },
    201,
  );
  await a("PUT", "/stories/" + id + "/vote", { choice: "BOY" });
  const report = await a(
    "POST",
    "/reports",
    { targetType: "story", targetId: id, reason: "spam" },
    202,
  );
  assert.deepEqual(await stats(), {
    ...start,
    pending: start.pending + 1,
    stories: start.stories + 1,
    votes: start.votes + 1,
    comments: start.comments + 1,
  });
  await a(
    "PUT",
    "/admin/reports/" + report.id,
    { decision: "hide" },
    200,
    true,
  );
  assert.deepEqual(await stats(), { ...start, reviewed: start.reviewed + 1 });
});

test("moderation restricts the account across recovery, keeps privacy actions and allows reversal", async () => {
  const a = visitor(),
    admin = visitor(),
    recovered = visitor();
  await a("PUT", "/me/profile", { ...profile, nickname: "قهوه‌ای" });
  const post = await a("POST", "/stories", story, 201);
  const { code } = await a("POST", "/me/recovery");
  const list = "/admin/users?q=" + encodeURIComponent("قهوه‌ای");
  await a("GET", list, undefined, 401);
  const [user] = (await admin("GET", list, undefined, 200, true)).items;
  const block = { blocked: true, reason: "هرزنامه" };
  const path = "/admin/authors/" + post.id;
  await a("PUT", path, block, 401);
  await admin("PUT", path, { blocked: true, reason: " " }, 422, true);
  await admin("PUT", path, block, 200, true);
  assert.equal(
    (await admin("GET", "/admin/blocked", undefined, 200, true)).items[0].id,
    user.id,
  );
  assert.equal(
    (await a("POST", "/stories", story, 403)).error.code,
    "ACCOUNT_BLOCKED",
  );
  await a("PUT", "/me/profile", profile, 403);
  await recovered("POST", "/recover", { code }, 204);
  const url = "/stories/" + post.id;
  await recovered("GET", url);
  await recovered(
    "POST",
    url + "/comments",
    { text: "x", parentId: null },
    403,
  );
  await recovered("PUT", url + "/vote", { choice: "BOY" }, 403);
  await recovered("PUT", url + "/reaction", { reaction: "like" }, 403);
  await recovered(
    "POST",
    "/reports",
    { targetType: "story", targetId: post.id, reason: "spam" },
    403,
  );
  await admin("PUT", "/admin/users/" + user.id, { blocked: false }, 200, true);
  await recovered("PUT", url + "/vote", { choice: "BOY" });
  await admin("PUT", path, block, 200, true);
  await recovered("DELETE", "/me", { confirm: "DELETE" }, 204);
  assert.equal(
    (await admin("GET", "/admin/blocked", undefined, 200, true)).items.length,
    0,
  );
  await admin("PUT", path, block, 404, true);
});

test("reversible moderation respects hidden parents, erased content and counter invariants", async () => {
  const a = visitor(),
    b = visitor();
  const path = "/stories/" + (await a("POST", "/stories", story, 201)).id;
  const root = await b(
    "POST",
    path + "/comments",
    { text: "نمونه ریشه", parentId: null },
    201,
  );
  const reply = await a(
    "POST",
    path + "/comments",
    { text: "نمونه پاسخ", parentId: root.id },
    201,
  );
  const change = (id: string, hidden: boolean, status = 200) =>
    a("PUT", "/admin/content/" + id, { hidden }, status, true);
  const count = async () => (await b("GET", path)).commentCount;
  const first = await a(
    "GET",
    "/admin/content?limit=1&q=" + encodeURIComponent("نمونه"),
    undefined,
    200,
    true,
  );
  assert.equal(first.items.length, 1);
  assert.ok(first.nextCursor);
  assert.doesNotMatch(JSON.stringify(first), /nickname|owner|profile/i);
  await change(root.id, true);
  await change(reply.id, true);
  await change(reply.id, false);
  assert.equal(await count(), 0);
  await change(root.id, false);
  await change(root.id, false);
  assert.equal(await count(), 2);
  await change(root.id, true);
  await b("DELETE", "/comments/" + root.id, undefined, 204);
  await change(root.id, false, 404);
  assert.equal(await count(), 0);
  assert.ok(
    (await a("GET", "/admin/history", undefined, 200, true)).items.length,
  );
});

test("visible page events count established sessions once per Tehran day and return aggregates only", async () => {
  const a = visitor(),
    b = visitor();
  const path = "/admin/traffic";
  await a("GET", path, undefined, 401);
  await a("PUT", "/me/profile", profile);
  await b("PUT", "/me/profile", profile);
  await Promise.all([
    a("POST", "/visit", undefined, 204),
    a("POST", "/visit", undefined, 204),
    b("POST", "/visit", undefined, 204),
  ]);
  const { items } = await a("GET", path, undefined, 200, true);
  assert.equal(items.length, 30);
  assert.equal(items.at(-1).views, 3);
  assert.equal(items.at(-1).users, 2);
  assert.equal(items.at(-1).available, true);
  assert.equal(items.at(-2).views, 0);
  assert.doesNotMatch(JSON.stringify(items), /visitor|owner|nickname|cookie/i);
  const { cleanupExpired } = await import("./cleanup.mts");
  await db`INSERT INTO daily_visits VALUES (current_date-45,'expired',2)`;
  await cleanupExpired(db);
  assert.equal(
    (await db`SELECT 1 FROM daily_visits WHERE visitor='expired'`).length,
    0,
  );
});

test("spam controls limit normalized duplicates, link floods and rapid posting without changing counters", async () => {
  const a = visitor(),
    b = visitor();
  const path = "/stories/" + (await b("POST", "/stories", story, 201)).id;
  const send = (text: string, status = 201) =>
    a("POST", path + "/comments", { text, parentId: null }, status);
  const first = await send("یک نظر");
  await send("يك نظر");
  assert.equal((await send("یک‌  نظر", 429)).error.code, "SPAM_LIMIT");
  const links = "https://example.test/ ".repeat(4);
  await send(links, 429);
  await a("PUT", "/comments/" + first.id, { text: links }, 429);
  for (let i = 0; i < 6; i++) await send("نظر " + i);
  await send("نهم", 429);
  assert.equal((await a("GET", path)).commentCount, 8);
  const today = (
    await b("GET", "/admin/traffic", undefined, 200, true)
  ).items.at(-1);
  assert.deepEqual([today.repeats, today.bursts, today.links], [1, 1, 2]);
  await b("POST", path + "/comments", { text: "یک نظر", parentId: null }, 201);
});

test("search covers older stories, labels and spelling variants with cursor and owner isolation", async () => {
  const author = visitor(),
    reader = visitor();
  const first = await author(
    "POST",
    "/stories",
    { ...story, title: "مي‌كُنَم ۱٢3", body: "فردای بهتر", tags: ["مهتابی"] },
    201,
  );
  const second = await author(
    "POST",
    "/stories",
    { ...story, body: "آرزو می‌کنم۱۲۳", tags: ["مسیر"] },
    201,
  );
  const search = (term: string, other = "") =>
    "/stories?q=" + encodeURIComponent(term) + other;
  const a = await reader("GET", search("می کنم 123", "&limit=1"));
  assert.equal(a.items[0].id, second.id);
  assert.ok(a.nextCursor);
  const suffix = "&cursor=" + a.nextCursor;
  assert.equal(
    (await reader("GET", search("ميکنم۱۲۳", suffix))).items[0].id,
    first.id,
  );
  await reader("GET", search("مهتابی", suffix), undefined, 422);
  assert.equal(
    (await reader("GET", search("مهتابي", "&sort=trending"))).items[0].id,
    first.id,
  );
  assert.equal(
    (
      await reader(
        "GET",
        search("مهتابی", "&category=" + encodeURIComponent("کراش")),
      )
    ).items.length,
    0,
  );
  await reader("PUT", "/stories/" + first.id + "/saved", { saved: true });
  assert.equal(
    (await author("GET", search("مهتابی", "&saved=true"))).items.length,
    0,
  );
  assert.equal(
    (await reader("GET", search("مهتابی", "&saved=true"))).items[0].id,
    first.id,
  );
  assert.equal(
    (await reader("GET", search("می‌کنم۱۲۳", "&scope=mine"))).items.length,
    0,
  );
  for (const term of ["", "ت", "ـ ‌ ", "x".repeat(81)])
    await reader("GET", search(term), undefined, 422);
  assert.equal((await reader("GET", search("%_"))).items.length, 0);
});

test("changes, anonymous posting, moderation and deletion keep public search consistent", async () => {
  const a = visitor(),
    b = visitor();
  await a("PUT", "/me/profile", { ...profile, nickname: "آفتابگردون" });
  const { id } = await a(
    "POST",
    "/stories",
    { ...story, title: "پونه‌زار", body: "روزی چند بار" },
    201,
  );
  await db`UPDATE posts SET profile_id=NULL WHERE id=${id}`;
  const find = async (term: string) =>
    (await b("GET", "/stories?q=" + encodeURIComponent(term))).items;
  assert.equal((await find("پونه زار"))[0].author.nickname, null);
  assert.deepEqual(await find("آفتابگردون"), []);
  await a(
    "POST",
    "/stories/" + id + "/comments",
    { text: "دارکوب قرمز", parentId: null },
    201,
  );
  assert.deepEqual(await find("دارکوب"), []);
  await a(
    "PUT",
    "/stories/" + id,
    { title: "پروانه طلایی", body: "برگشت خونه" },
    204,
  );
  assert.deepEqual(await find("پونه‌زار"), []);
  assert.equal((await find("پروانه طلایی"))[0].id, id);
  await b("PUT", "/admin/content/" + id, { hidden: true }, 200, true);
  assert.deepEqual(await find("پروانه"), []);
  assert.equal(
    (await db`SELECT 1 FROM story_search WHERE post_id=${id}`).length,
    0,
  );
  await b("PUT", "/admin/content/" + id, { hidden: false }, 200, true);
  assert.equal((await find("پروانه"))[0].id, id);
  await a("DELETE", "/stories/" + id, undefined, 204);
  assert.deepEqual(await find("پروانه"), []);
  assert.equal(
    (await db`SELECT 1 FROM story_search WHERE post_id=${id}`).length,
    0,
  );
});

test("narrator is required, public per story and only its owner can fill a legacy gap", async () => {
  const author = visitor(), reader = visitor();
  for (const narrator of [undefined, null, "other"])
    await visitor()("POST", "/stories", { ...story, narrator }, 422);
  const { id } = await author("POST", "/stories", story, 201);
  const path = "/stories/" + id;
  assert.equal((await reader("GET", path)).narrator, "BOY");
  const poll = await reader("PUT", path + "/vote", { choice: "GIRL" });
  await db`UPDATE posts SET narrator=NULL WHERE id=${id}`;
  assert.equal((await reader("GET", path)).narrator, null);
  const route = path + "/narrator";
  await reader("PUT", route, { narrator: "BOY" }, 404);
  await author("PUT", route, { narrator: "bad" }, 422);
  for (let i = 0; i < 2; i++)
    await author("PUT", route, { narrator: "GIRL" });
  await author("PUT", route, { narrator: "BOY" }, 409);
  const item = await reader("GET", path);
  assert.equal(item.narrator, "GIRL");
  assert.equal(item.author.nickname, profile.nickname);
  assert.deepEqual(item.poll, poll);
  const other = await author("POST", "/stories", { ...story, narrator: "OBSERVER" }, 201);
  assert.equal((await reader("GET", "/stories/" + other.id)).narrator, "OBSERVER");
});

test("visible views deduplicate per reader and story, rankings paginate independently", async () => {
  const a = visitor(), b = visitor();
  const publish = async (body: string) => (await a("POST", "/stories",
    { ...story, title: "رتبه‌سنج", category: "دانشگاه", body }, 201)).id;
  const seen = await publish("روایت بازدید");
  const hot = await publish("روایت نظر");
  const liked = await publish("روایت لایک");
  const path = "/stories/" + seen;
  assert.equal((await a("GET", path)).views, 0);
  const hits = await Promise.all([a("POST", path + "/view"), a("POST", path + "/view")]);
  assert.deepEqual(hits, [{ views: 1 }, { views: 1 }]);
  assert.equal((await b("POST", path + "/view")).views, 2);
  assert.equal((await b("POST", "/stories/" + hot + "/view")).views, 1);
  const comment = await b("POST", "/stories/" + hot + "/comments", {text:"پرسش",parentId:null},201);
  await b("POST", "/stories/" + comment.id + "/view", undefined, 404);
  await b("PUT", "/stories/" + liked + "/reaction", {reaction:"like"});
  await b("PUT", path + "/vote", {choice:"BOY"});
  const query = "/stories?limit=1&category=" + encodeURIComponent("دانشگاه") + "&q=" + encodeURIComponent("رتبه‌سنج") + "&sort=";
  const page = await a("GET", query + "views");
  assert.equal(page.items[0].id, seen);
  assert.equal(page.items[0].views, 2);
  const cursor = "&cursor=" + page.nextCursor;
  assert.equal((await a("GET", query + "views" + cursor)).items[0].id, hot);
  await a("GET", query + "likes" + cursor, undefined, 422);
  assert.equal((await a("GET", query + "likes")).items[0].id, liked);
  assert.equal((await a("GET", query + "trending")).items[0].id, hot);
  await db`UPDATE posts SET hidden=true WHERE id=${seen}`;
  await b("POST", path + "/view", undefined, 404);
});

test("mutual feed, independent user reports and two-way blocks", async () => {
  const a = visitor(), b = visitor(), c = visitor();
  const post = async (v: typeof a, title: string) => (await v("POST", "/stories",
    { ...story, title, body: title + " قصه", tags: ["دانشگاه"] }, 201)).id;
  const mine = await post(a, "اول");
  const theirs = await post(b, "دوم");
  const third = await post(c, "سوم");
  const path = "/stories/" + theirs;
  const other = (await a("GET", path)).person;
  const me = (await b("GET", "/stories/" + mine)).person;
  const act = (v: typeof a, id: string, action: string, status = 204) =>
    v("PUT", "/people/" + id, { action }, status);
  const friends = async () => (await a("GET", "/stories?scope=mutual&category=" + encodeURIComponent("دانشگاه"))).items.map((s: {id:string}) => s.id);
  assert.notEqual(me.id, other.id);
  assert.equal((await a("GET", "/stories/" + mine)).person, undefined);
  await act(a, me.id, "follow", 404);
  await act(a, other.id, "follow");
  assert.deepEqual(await friends(), []);
  assert.equal((await b("GET","/me/people?list=followers")).items[0].id,me.id);
  await act(b, me.id, "follow");
  const latest = await post(b,"چهارم");
  assert.deepEqual(await friends(), [latest,theirs]);
  await act(a, other.id, "unfollow");
  assert.deepEqual(await friends(), []);
  await act(a, other.id, "follow");
  const comment = await b("POST", "/stories/" + third + "/comments", {text:"پاسخ من",parentId:null},201);
  const input = {targetId:theirs,targetType:"story",reason:"spam"};
  const userReport = await a("POST","/reports",{...input,account:true},202);
  assert.notEqual(userReport.id, (await a("POST","/reports",input,202)).id);
  const reports = await a("GET","/admin/reports?limit=50",undefined,200,true);
  assert.ok(reports.items.some((r: {id:string;account:boolean}) => r.id === userReport.id && r.account));
  await act(a,other.id,"block");
  assert.equal((await a("GET","/me/people?list=blocked")).items[0].id,other.id);
  assert.deepEqual(await friends(),[]);
  await a("GET",path,undefined,404);
  await b("GET","/stories/" + mine,undefined,404);
  await a("POST",path+"/view",undefined,404);
  await a("PUT",path+"/saved",{saved:true},404);
  await a("PUT",path+"/reaction",{reaction:"like"},404);
  await a("POST",path+"/comments",{text:"نه",parentId:null},404);
  await a("POST","/stories/" + third + "/comments",{text:"نه",parentId:comment.id},422);
  assert.equal((await a("GET","/stories/" + third + "/comments")).items.length,0);
  await act(b,me.id,"follow",404);
  await act(a,other.id,"unblock");
  assert.equal((await a("GET",path)).person.followsMe,false);
  assert.equal((await a("GET",path)).person.following,false);
});

test("opposite blocks are independent and erased profiles leave no connections", async () => {
  const a = visitor(), b = visitor();
  const left = await a("POST", "/stories", story, 201);
  const right = await b("POST", "/stories", story, 201);
  const one = (await b("GET", "/stories/" + left.id)).person.id;
  const two = (await a("GET", "/stories/" + right.id)).person.id;
  await Promise.all([
    a("PUT", "/people/" + two, { action: "block" }, 204),
    b("PUT", "/people/" + one, { action: "block" }, 204),
  ]);
  await b("PUT", "/people/" + one, { action: "unblock" }, 204);
  await b("GET", "/stories/" + left.id, undefined, 404);
  await b("DELETE", "/me", { confirm: "DELETE" }, 204);
  assert.deepEqual((await a("GET", "/me/people?list=blocked")).items, []);
});

test("directory matches Persian names and codes, protects private history and respects blocks", async () => {
  const author = visitor(), reader = visitor(), peer = visitor();
  const named = { ...profile, nickname: "پیشی کیان۱۲" };
  await author("PUT","/me/profile",named);
  await peer("PUT","/me/profile",named);
  const a = await author("POST","/stories",story,201);
  const b = await author("POST","/stories",{...story,body:"قصهٔ دوم من"},201);
  const detached = await author("POST","/stories",{...story,body:"بدون نام"},201);
  await db`UPDATE posts SET profile_id=NULL WHERE id=${detached.id}`;
  const c = await peer("POST","/stories",{...story,title:"سوم"},201);
  const root = await peer("POST","/stories/" + a.id + "/comments",{text:"سؤال",parentId:null},201);
  await author("POST","/stories/" + a.id + "/comments",{text:"جواب",parentId:root.id},201);
  await author("POST","/stories/" + c.id + "/comments",{text:"نظر",parentId:null},201);
  const id = (await reader("GET","/stories/" + a.id)).person.id;
  assert.deepEqual(await author("GET","/me/code"), { code: id.slice(0,6) });
  const person = "/people/" + id;
  const stories = person + "/writings?kind=stories";
  const comments = person + "/writings?kind=comments";
  const search = "/people?q=" + encodeURIComponent("كِيَان12");
  const first = await reader("GET",search + "&limit=1");
  const second = await reader("GET",search + "&limit=1&cursor=" + first.nextCursor);
  assert.notEqual(first.items[0].id,second.items[0].id);
  assert.equal((await reader("GET", "/people?q=%23" + id.slice(0,6))).items[0].id,id);
  const data = await reader("GET",person);
  assert.equal(data.locked,false);
  assert.deepEqual(Object.keys(data).sort(),["following","followsMe","id","locked","nickname"]);
  const list = await reader("GET",stories);
  assert.deepEqual(list.items.map((p: {id:string}) => p.id),[b.id,a.id]);
  assert.deepEqual((await reader("GET",comments)).items.map((p:{reply:boolean}) => p.reply),[false,true]);
  const cursor = (await reader("GET",stories + "&limit=1")).nextCursor;
  await author("PUT","/me/profile",{...named,locked:true});
  assert.equal((await reader("GET",person)).locked,true);
  await reader("GET",stories,undefined,404);
  await reader("GET",comments,undefined,404);
  await reader("GET",stories + "&cursor=" + cursor,undefined,404);
  assert.equal((await reader("GET","/stories/" + a.id)).id,a.id);
  await author("PUT","/me/profile",named);
  const peerId = (await reader("GET","/stories/" + c.id)).person.id;
  await reader("PUT","/people/" + peerId,{action:"block"},204);
  assert.equal((await reader("GET",comments)).items.length,0);
  await reader("PUT",person,{action:"block"},204);
  assert.deepEqual((await reader("GET",search)).items,[]);
  await reader("GET",person,undefined,404);
  await reader("GET",stories,undefined,404);
});

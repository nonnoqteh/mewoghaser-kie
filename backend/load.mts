import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { buildApp } from "./app.mts";
import { testDatabase } from "./test-db.mts";

// A bounded local smoke test. Never sends traffic to an external server.
const { db, close } = await testDatabase();
const origin = "http://localhost:3000";
const app = await buildApp(db, {
  NODE_ENV: "test",
  APP_ORIGIN: origin,
  SESSION_SECRET: randomUUID(),
  ADMIN_TOKEN: randomUUID(),
});
try {
  await db`INSERT INTO posts(owner_id,title,body,category)
    SELECT gen_random_uuid(),'نمونه ' || i,repeat('داستان آزمایشی ',30),'کراش' FROM generate_series(1,10000) AS i`;
  await db`ANALYZE posts`;
  const [{ id }] = await db`SELECT id FROM posts LIMIT 1`;
  const base = await app.listen({ host: "127.0.0.1", port: 0 });
  const cookies: string[] = [];
  for (let i=0; i<100; i++) {
    const res = await app.inject({ method: "PUT", url: "/api/me/profile",
      remoteAddress: "192.0.2." + (i+1), headers: { origin },
      payload: { nickname: "پیشی", acceptedRules: true, coat: 0, avatar: true, extras: [] } });
    assert.equal(res.statusCode, 200);
    cookies.push(String(res.headers["set-cookie"]).split(";")[0]);
  }
  async function measure(
    name: string,
    count: number,
    operation: (i: number) => Promise<void>,
  ) {
    const times: number[] = [];
    const start = performance.now();
    let next = 0;
    await Promise.all(
      Array.from({ length: 20 }, async () => {
        while (next < count) {
          const t = performance.now();
          await operation(next++);
          times.push(performance.now() - t);
        }
      }),
    );
    const elapsed = performance.now() - start;
    times.sort((a, b) => a - b);
    console.log({
      name,
      count,
      concurrency: 20,
      requestsPerSecond: Math.round((1000 * count) / elapsed),
      p95ms: Math.ceil(times[Math.ceil(count * 0.95) - 1]),
    });
  }
  await measure("feed", 400, async (i) => {
    const response = await fetch(
      base + "/api/stories?sort=" + (i % 2 ? "latest" : "trending"), { headers: {cookie: cookies[i%100]} },
    );
    assert.equal(response.status, 200);
    assert.equal((await response.json()).items.length, 20);
  });
  await measure("same story votes", 100, async (i) => {
    const response = await fetch(base + "/api/stories/" + id + "/vote", {
      method: "PUT",
      headers: { cookie: cookies[i], origin, "content-type": "application/json" },
      body: JSON.stringify({ choice: "BOTH" }),
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).mine, "BOTH");
  });
  const result = await fetch(base + "/api/stories/" + id, { headers: { cookie: cookies[0] } });
  assert.equal((await result.json()).poll.counts.BOTH, 100);
} finally {
  await app.close();
  await close();
}

import test from "node:test";
import assert from "node:assert/strict";
import {
  previewPoll,
  storyInput,
  VERDICT_OPTIONS,
} from "../src/lib/stories.ts";
import { submitStory } from "../src/app/submit/submitStory.ts";

const empty = Object.freeze(
  Object.fromEntries(VERDICT_OPTIONS.map(({ key }) => [key, 0])),
);
test("empty polls have no winner or invalid percentages", () => {
  const { total, results } = previewPoll(empty, null);
  assert.equal(total, 0);
  assert.equal(results.length, 5);
  assert.ok(results.every((r) => !r.leading && r.percent === 0));
});
test("changing a vote recomputes from the same counts and preserves ties", () => {
  const input = Object.freeze({ ...empty, GIRL: 1 });
  const first = previewPoll(input, "GIRL");
  const second = previewPoll(input, "BOY");
  assert.equal(first.total, 2);
  assert.equal(second.total, 2);
  assert.deepEqual(
    second.results.filter((r) => r.leading).map((r) => r.percent),
    [50, 50],
  );
});
test("prepare a story once for local and API use", () => {
  const data = new FormData();
  data.set("category", "کراش");
  assert.equal(storyInput(data, "عنوان", "متن"), null);
  data.set("narrator", "GIRL");
  assert.equal(storyInput(data, "عنوان", "متن").narrator, "GIRL");
  data.set("tags", " دل، دوست,دل, ");
  const story = storyInput(data, " عنوان ", " متن ", "  ");
  assert.deepEqual(story.tags, ["دل", "دوست"]);
  assert.equal(story.title, "عنوان");
  assert.equal(story.body, "متن");
  assert.ok(!JSON.stringify(story).includes("nickname"));
  assert.equal(storyInput(data, "x".repeat(101), "متن"), null);
  assert.equal(storyInput(data, "عنوان", "   "), null);
  assert.equal(storyInput(data, "عنوان", "x".repeat(5001)), null);
  data.set("category", "invalid");
  assert.equal(storyInput(data, "عنوان", "متن"), null);
});
const payload = { narrator: "GIRL", title: "عنوان", body: "متن", category: "کراش", tags: [] };
test("story submission uses the agreed JSON request and created response", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "/api/stories");
    assert.equal(options.method, "POST");
    assert.equal(options.headers["Content-Type"], "application/json");
    assert.deepEqual(JSON.parse(options.body), payload);
    return Response.json({ id: "s1" }, { status: 201 });
  });
  assert.equal(await submitStory(payload), null);
});
test("HTML, missing id, malformed JSON and throttling never count as success", async (t) => {
  const responses = [
    new Response("<html/>", {
      status: 201,
      headers: { "Content-Type": "text/html" },
    }),
    Response.json({}, { status: 201 }),
    new Response("{", {
      status: 201,
      headers: { "Content-Type": "application/json" },
    }),
    new Response(null, { status: 429 }),
  ];
  t.mock.method(globalThis, "fetch", async () => responses.shift());
  while (responses.length) assert.ok(await submitStory(payload));
});

test("role labels never change vote keys or historical counts", () => {
  const votes = { ...empty, BOY: 2 };
  for (const role of ["GIRL", "BOY", "OBSERVER", null]) {
    const { results, total } = previewPoll(votes, null, role);
    assert.equal(total, 2);
    assert.equal(results[1].percent, 100);
    for (const { key, label } of results) {
      const original = VERDICT_OPTIONS.find(v => v.key === key).label;
      const suffix = ["GIRL", "BOY"].includes(role) && ["GIRL", "BOY"].includes(key)
        ? key === role ? " (راوی)" : " (طرف مقابل)" : "";
      assert.equal(label, original + suffix);
    }
  }
});

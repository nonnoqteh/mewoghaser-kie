"use client";
import Link from "./AppLink";
import { TrialStory } from "./Invitation";
import { Rewards } from "./Rewards";
import { StoryQuest } from "./StoryQuest";
import { useEffect, useState } from "react";
import { api, problem } from "@/lib/client";
import type { Narrator } from "@/lib/stories";
import type { Story, Poll, Reactions } from "@/lib/api";
import { categories } from "@/lib/stories";
import { searchable } from "@/lib/discovery";

import { StoryCardPreview } from "./StoryCardPreview";
import { Bookmark, PawPrint } from "./CatIcons";
import { reward } from "./rewardEvents";

import { useList } from "./useList";
export function LiveFeed({
  detail,
  trending,
  sort,
}: {
  detail?: string;
  trending?: boolean;
  sort: "views" | "trending" | "likes";
}) {
  const [mutual, friends] = useState(() => !detail && !trending &&
    typeof window !== "undefined" && new URLSearchParams(location.search).get("feed") === "friends");
  function switchFeed(value: boolean) {
    const url = new URL(location.href);
    if (value) url.searchParams.set("feed", "friends");
    else url.searchParams.delete("feed");
    history.replaceState(null, "", url);
    friends(value);
  }
  const [version, refresh] = useState(0);
  useEffect(() => {
    function changed() { if (mutual) refresh(v => v + 1); }
    window.addEventListener("mewo-connection", changed);
    return () => window.removeEventListener("mewo-connection", changed);
  }, [mutual]);
  const [category, choose] = useState("");
  const [saved, toggle] = useState(false);
  const [input, type] = useState("");
  const [term, search] = useState("");
  const normalized = searchable(input);
  const short = !!input.trim() && Array.from(normalized).length < 2;
  useEffect(() => {
    const timer = setTimeout(() => search(short ? "" : input.trim()), 350);
    return () => clearTimeout(timer);
  }, [input, short]);
  const query = new URLSearchParams({ sort: trending ? sort : "latest" });
  if (mutual) query.set("scope","mutual");
  if (term) query.set("q", term);
  if (category) query.set("category", category);
  if (saved) query.set("saved", "true");
  const path = detail ? "stories/" + detail : "stories?" + query;
  return (
    <>
      {!detail && !trending && <>
        <div role="group" aria-label="داستان‌های تازه" className="mb-3 grid grid-cols-2 gap-2 rounded-2xl bg-[var(--bg-soft)] p-1.5">
          {["همگانی","دوستان دوطرفه"].map((label,i) => (
            <button key={label} aria-pressed={mutual === !!i} onClick={() => switchFeed(!!i)}
              className="rounded-xl py-3 text-sm font-bold aria-pressed:bg-[var(--bg-card)] aria-pressed:text-[var(--accent-primary)] aria-pressed:shadow-sm">{label}</button>
          ))}
        </div>
        {mutual && <p className="mb-3 text-sm">اینجا داستان‌های کسایی رو می‌بینی که همدیگه رو دنبال می‌کنین.</p>}
        <Rewards owner="current" />
      </>}
      {!detail && (
        <div className="filters">
          <Link className="cat-secondary" href="/people"><PawPrint size={18} />جست‌وجوی کاربران</Link>
          <label>
            <PawPrint />
            <select
              aria-label="موضوع داستان"
              value={category}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">همه موضوع‌ها</option>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <button aria-pressed={saved} onClick={() => toggle(!saved)}>
            <Bookmark />
            ذخیره‌ها
          </button>
        </div>
      )}
      {!detail && (
        <form role="search" className="mb-4 grid gap-2" onSubmit={(event) => {
          event.preventDefault();
          if (!short) search(input.trim());
        }}>
          <input type="search" className="story-search" maxLength={80}
            aria-label="جست‌وجو در همهٔ داستان‌ها"
            placeholder="جست‌وجو در همهٔ داستان‌ها…"
            value={input} onChange={(event) => type(event.target.value)} />
          {short && <small role="status">حداقل دو حرف بنویس.</small>}
          {(category || saved || input) && (
            <button type="button" className="cat-secondary justify-self-start"
              onClick={() => { type(""); search(""); choose(""); toggle(false); }}>
              <PawPrint /> نمایش همه
            </button>
          )}
        </form>
      )}
      <Stories key={version + path} path={path} single={!!detail} saved={saved} />
    </>
  );
}

function Stories({
  path,
  single,
  saved,
}: {
  path: string;
  single: boolean;
  saved: boolean;
}) {
  const { items, set, controls, empty } = useList<Story>(path, single);
  const [hidden, hide] = useState<Set<string>>(new Set());
  if (empty && path === "stories?sort=latest&scope=mutual")
    return <p className="my-5 text-center text-sm">هنوز داستانی از دوستات نیست. از بخش همگانی پیشی‌ها رو دنبال کن و توی «پیشی من» دنبال‌کننده‌هات رو ببین.</p>;
  if (empty && path === "stories?sort=latest")
    return <><p>هنوز داستانی منتشر نشده. با این نمونه شروع کن!</p><TrialStory /></>;
  const list = items;
  return (
    <div className="grid gap-5">
      {!single && path.includes("&q=") && !!items.length && (
        <small role="status">نتیجه تا اینجا {items.length.toLocaleString("fa-IR")}</small>
      )}
      {!single && (
        <StoryQuest
          visible={list.filter((s) => !hidden.has(s.id)).map((s) => s.id)}
          voted={new Set(list.filter((s) => s.poll.mine).map((s) => s.id))}
        />
      )}
      {list.map((s, i) => (
        <LiveCard
          key={s.id}
          data={s}
          hidden={hidden.has(s.id)}
          onHide={(value) => {
            const next = new Set(hidden);
            if (value) next.add(s.id);
            else next.delete(s.id);
            hide(next);
          }}
          detail={single}
          previous={
            list.length > 1
              ? list[(i + list.length - 1) % list.length].id
              : null
          }
          next={list.length > 1 ? list[(i + 1) % list.length].id : null}
          change={(patch) =>
            set((old) =>
              old
                .map((item) =>
                  item.id === s.id ? { ...item, ...patch } : item,
                )
                .filter((item) => !saved || item.saved),
            )
          }
        />
      ))}
      {controls}
    </div>
  );
}

function LiveCard({
  data: s,
  change,
  ...nav
}: {
  data: Story;
  hidden: boolean;
  onHide: (value: boolean) => void;
  change: (patch: Partial<Story>) => void;
  detail: boolean;
  previous: string | null;
  next: string | null;
}) {
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");

  const path = "stories/" + s.id;
  async function run(job: () => Promise<void>) {
    if (busy) return;
    wait(true);
    warn("");
    try {
      await job();
    } catch (e) {
      warn(problem(e));
    } finally {
      wait(false);
    }
  }
  // The shared preview adds the visitor's choice once. Subtract it from server totals first.
  const votes = { ...s.poll.counts };
  if (s.poll.mine) votes[s.poll.mine]--;
  const r = s.reactions;
  return (
    <div className="min-w-0" aria-busy={busy}>
      <StoryCardPreview
        {...nav}
        story={{
          id: s.id,
          narrator: s.narrator,
          title: s.title,
          body: s.body,
          timeAgo: new Date(s.createdAt).toLocaleDateString("fa-IR"),
          tag: s.category,
          tags: s.tags,
          views: s.views,
          nickname: s.author.nickname ?? undefined,
          initialVotes: votes,
          initialLikes: r.likes - Number(r.mine === "like"),
          initialDislikes: r.dislikes - Number(r.mine === "dislike"),
          comments: [],
        }}
        setNarrator={s.isMine && !s.narrator ? (narrator) =>
          run(async () => {
            change(await api<{ narrator: Narrator }>(path + "/narrator", "PUT", { narrator }));
          }) : undefined}
        selected={s.poll.mine}
        saved={s.saved}
        onVote={(choice) =>
          run(async () => {
            change({
              poll: await api<Poll>(path + "/vote", "PUT", { choice }),
            });
            reward(undefined, "vote");
          })
        }
        toggle={() =>
          run(async () => {
            change(
              await api<{ saved: boolean }>(path + "/saved", "PUT", {
                saved: !s.saved,
              }),
            );
            if (!s.saved) reward(undefined, "save");
          })
        }
        live={{
          person: s.person,
          rating: r.mine === "like" ? 1 : r.mine === "dislike" ? -1 : 0,
          count: s.commentCount,
          added: () => change({ commentCount: s.commentCount + 1 }),
          rate: (value) =>
            run(async () => {
              const reaction =
                value === 1 ? "like" : value === -1 ? "dislike" : null;
              change({
                reactions: await api<Reactions>(path + "/reaction", "PUT", {
                  reaction,
                }),
              });
              if (reaction) reward(undefined, reaction);
            }),
        }}
      />
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

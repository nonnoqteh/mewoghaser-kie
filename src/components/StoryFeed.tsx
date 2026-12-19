"use client";
import { reward } from "@/components/rewardEvents";
import { Rewards } from "@/components/Rewards";
import { readStored } from "./readStored";
import { useEffect, useState } from "react";
import { Bookmark, PawPrint } from "@/components/CatIcons";
import type { StoryPreviewItem } from "./storyPreview";
import { localCount } from "./StoryViews";
import { Crown, Flame } from "./CatIcons";
import { likeKeyFor, readNotes, voteKey } from "./activity";
import { StoryQuest } from "./StoryQuest";
import { searchable } from "@/lib/discovery";
import { categories, VERDICT_OPTIONS, type VerdictKey } from "@/lib/stories";
import { StoryCardPreview } from "./StoryCardPreview";
import { readStories, writeStories } from "./localStories";
import { authorName, useCat } from "./catProfile";
import { SAMPLE_STORIES } from "./sampleStories";

import { connected } from "@/lib/client";
import { LiveFeed } from "./LiveFeed";
const savedKey = "mewoghaser-kie:saved";
const rankings = [
  ["views", "پربازدیدترین", "بیشترین بازدید", PawPrint],
  ["trending", "داغ‌ترین", "بیشترین نظر", Flame],
  ["likes", "محبوب‌ترین", "بیشترین لایک", Crown],
] as const;
type Ranking = typeof rankings[number][0];

export function StoryFeed(props: { detail?: string; trending?: boolean }) {
  const [sort, choose] = useState<Ranking>("trending");
  const Feed = connected ? LiveFeed : PreviewFeed;
  return <>
    {props.trending && (
      <div role="group" aria-label="مرتب‌سازی داستان‌ها" className="mb-4 grid grid-cols-3 gap-1.5 sm:gap-3">
        {rankings.map(([value, name, description, Icon]) => (
          <button key={value} aria-pressed={sort === value} onClick={() => choose(value)}
            className="flex flex-col items-center gap-1 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-card)] py-3 text-xs hover:bg-[var(--bg-soft)] aria-pressed:border-[var(--accent-primary)] aria-pressed:bg-[var(--bg-soft)] aria-pressed:text-[var(--accent-primary)] sm:text-base">
            <Icon size={28} />
            <strong>{name}</strong>
            <small className="text-[var(--text-muted)]">{description}</small>
          </button>
        ))}
      </div>
    )}
    <Feed {...props} sort={sort} />
  </>;
}
function PreviewFeed({
  detail,
  trending = false,
  sort,
}: {
  detail?: string;
  trending?: boolean;
  sort: Ranking;
}) {
  const cat = useCat();
  const [local, setLocal] = useState<StoryPreviewItem[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  const [onlySaved, setOnlySaved] = useState(false);
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");

  const [votes, setVotes] = useState<Record<string, VerdictKey>>({});
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  useEffect(() => {
    function sync() {
      const next: Record<string, VerdictKey> = {};
      const skipped = new Set<string>();
      try {
        for (const { id } of [...local, ...SAMPLE_STORIES]) {
          const choice = readStored(localStorage, voteKey(id, cat.profileId));
          const valid = VERDICT_OPTIONS.find((v) => v.key === choice);
          if (valid) next[id] = valid.key;
          if (sessionStorage.getItem("hidden:" + id) === "yes") skipped.add(id);
        }
      } catch {
        setNotice("ذخیره‌سازی در این مرورگر در دسترس نیست.");
      }
      setVotes(next);
      setHidden(skipped);
    }
    function changed(e: StorageEvent) {
      if (!e.key || e.key.startsWith("mewoghaser-kie:vote:")) sync();
    }
    sync();
    window.addEventListener("storage", changed);
    window.addEventListener("pageshow", sync);
    return () => {
      window.removeEventListener("storage", changed);
      window.removeEventListener("pageshow", sync);
    };
  }, [local, cat.profileId]);
  function vote(id: string, choice: VerdictKey) {
    setVotes((prev) => ({ ...prev, [id]: choice }));
    try {
      localStorage.setItem(voteKey(id, cat.profileId), choice);
      reward(cat.profileId, "vote");
    } catch {
      setNotice("رأی فقط در این صفحه می‌مونه.");
    }
  }
  function hide(id: string, value: boolean) {
    const next = new Set(hidden);
    if (value) next.add(id);
    else next.delete(id);
    setHidden(next);
    try {
      sessionStorage.setItem("hidden:" + id, value ? "yes" : "no");
    } catch {
      setNotice("تغییر فقط در این صفحه اعمال شد.");
    }
  }
  useEffect(() => {
    function read() {
      try {
        const ids = JSON.parse(readStored(localStorage, savedKey) ?? "[]");
        if (Array.isArray(ids)) setSaved(ids);
      } catch {
        setNotice("ذخیره‌سازی در این مرورگر در دسترس نیست.");
      }
    }
    read();
    window.addEventListener("storage", read);
    return () => window.removeEventListener("storage", read);
  }, []);
  useEffect(() => {
    if (detail) return;
    function loadStories() {
      try {
        setLocal(readStories());
      } catch {
        setNotice("خوندن داستان‌های این تب ممکن نیست.");
      }
    }
    loadStories();
    window.addEventListener("pageshow", loadStories);
    return () => window.removeEventListener("pageshow", loadStories);
  }, [detail, trending]);
  useEffect(() => {
    if (location.hash.startsWith("#local-") && local.length)
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [local]);
  function toggle(id: string) {
    const ids = saved.includes(id)
      ? saved.filter((x) => x !== id)
      : [...saved, id];
    setSaved(ids);
    try {
      localStorage.setItem(savedKey, JSON.stringify(ids));
      if (ids.includes(id)) reward(cat.profileId, "save");
    } catch {
      setNotice("تغییرات فقط تا وقتی این صفحه بازه می‌مونن.");
    }
  }
  const stories = [...local, ...SAMPLE_STORIES].map((story) =>
    story.anonymous
      ? { ...story, nickname: undefined }
      : story.profileId
        ? {
            ...story,
            nickname: authorName(cat, story.profileId, story.nickname),
          }
        : story,
  );
  const term = searchable(query);
  const list = stories.filter(
    (s) =>
      (!term ||
        (!hidden.has(s.id) &&
          [s.title, s.body, s.tag, ...(s.tags ?? [])].some((field) =>
            searchable(field).includes(term),
          ))) &&
      (!filter || s.tag === filter || s.tags?.includes(filter)) &&
      (!onlySaved || saved.includes(s.id)),
  );
  const [scores, setScores] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!trending) return;
    const scores: Record<string, number> = {};
    for (const story of [...local, ...SAMPLE_STORIES]) {
      const { id } = story;
      try {
        scores[id] = sort === "views" ? localCount(id)
          : sort === "likes" ? (story.initialLikes ?? 0) + Number(localStorage.getItem(likeKeyFor(id)) === "1")
          : story.comments.length + readNotes(id).filter(note => !note.deleted).length;
      } catch { scores[id] = 0; }
    }
    setScores(scores);
  }, [local, trending, sort]);
  if (trending) list.sort((a, b) => (scores[b.id] ?? 0) - (scores[a.id] ?? 0));
  const visible = list.filter((s) => !hidden.has(s.id)).map((s) => s.id);
  const voted = new Set(Object.keys(votes));
  return (
    <>
      {!detail && (
        <>
          {!trending && cat.profileId && (
            <Rewards key={cat.profileId} owner={cat.profileId} />
          )}
          <input
            className="story-search"
            type="search"
            aria-label="جست‌وجوی داستان"
            placeholder="جست‌وجو در عنوان، متن یا موضوع داستان…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="filters">
            <label>
              <PawPrint size={21} />
              <select
                aria-label="موضوع داستان"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">همه موضوع‌ها</option>
                {categories.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <button
              aria-pressed={onlySaved}
              onClick={() => setOnlySaved(!onlySaved)}
            >
              <Bookmark size={26} />
              ذخیره‌ها ({saved.length.toLocaleString("fa-IR")})
            </button>
          </div>
          <StoryQuest visible={visible} voted={voted} />
        </>
      )}
      {notice && <p role="status">{notice}</p>}
      <div className="grid gap-5">
        {list.length === 0 && (
          <div className="text-center py-8">
            {term
              ? "داستانی با این عبارت پیدا نشد."
              : "اینجا هنوز داستانی نیست."}{" "}
            <button
              className="underline"
              onClick={() => {
                setQuery("");
                setFilter("");
                setOnlySaved(false);
              }}
            >
              نمایش همه
            </button>
          </div>
        )}
        {list.map((story, i) =>
          detail && story.id !== detail ? null : (
            <StoryCardPreview
              key={story.id}
              owner={cat.profileId}
              selected={votes[story.id] ?? null}
              hidden={hidden.has(story.id)}
              onVote={(choice) => vote(story.id, choice)}
              onHide={(value) => hide(story.id, value)}
              story={story}
              setNarrator={story.local && !story.narrator && (!story.profileId || story.profileId === cat.profileId)
                ? (narrator) => {
                    try {
                      const next = readStories().map(item =>
                        item.id === story.id && !item.narrator ? { ...item, narrator } : item,
                      );
                      writeStories(next);
                      setLocal(next);
                    } catch {
                      setNotice("ذخیرهٔ نقش در این تب ممکن نیست.");
                    }
                  }
                : undefined}
              detail={!!detail}
              saved={saved.includes(story.id)}
              toggle={() => toggle(story.id)}
              previous={
                list.length > 1
                  ? list[(i + list.length - 1) % list.length].id
                  : null
              }
              next={list.length > 1 ? list[(i + 1) % list.length].id : null}
            />
          ),
        )}
      </div>
    </>
  );
}

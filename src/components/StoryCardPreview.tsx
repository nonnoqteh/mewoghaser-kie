"use client";
import { StoryViews } from "./StoryViews";
import { badges } from "@/lib/discovery";
import { Social } from "./Social";
import { ReportForm } from "./ReportForm";
import { LiveDiscussion } from "./LiveDiscussion";
import { likeKeyFor } from "./activity";

import { reward } from "@/components/rewardEvents";

import { StoryPoster } from "./StoryPoster";
import { VoteCat } from "./CatReaction";
import { useState, useEffect } from "react";
import {
  Flame,
  ReportCat,
  HideCat,
  ReplyCat,
  Crown,
  Bookmark,
  ArrowLeft,
  ArrowRight,
  PawPrint,
} from "@/components/CatIcons";

import { CompleteNarrator } from "./Narrator";
import { narratorLabels, type Narrator, previewPoll, type VerdictKey } from "@/lib/stories";
import type { StoryPreviewItem } from "./storyPreview";
import Link from "@/components/AppLink";
import { PixelCat } from "./PixelCat";
import { Discussion } from "./Discussion";

const fa = (n: number) => n.toLocaleString("fa-IR");
type Props = {
  setNarrator?: (role: Narrator) => void;
  live?: {
    person?: import("@/lib/api").Person;
    rating: 1 | -1 | 0;
    rate: (v: 1 | -1 | 0) => void;
    count: number;
    added: () => void;
  };
  owner?: string;
  selected: VerdictKey | null;
  hidden: boolean;
  onVote: (choice: VerdictKey) => void;
  onHide: (hidden: boolean) => void;
  story: StoryPreviewItem;
  saved: boolean;
  toggle: () => void;
  previous: string | null;
  next: string | null;
  detail: boolean;
};
export function StoryCardPreview({
  setNarrator,
  live,
  owner,
  story,
  selected,
  hidden,
  onVote,
  onHide,
  saved,
  toggle,
  previous,
  next,
  detail,
}: Props) {
  const { id, title, body, tag, timeAgo, initialVotes, comments } = story;

  const likeKey = likeKeyFor(id);
  const [localRating, setRating] = useState<1 | 0 | -1>(0);
  useEffect(() => {
    if (live) return;
    function syncLike() {
      try {
        const saved = localStorage.getItem(likeKey);
        setRating(saved === "1" ? 1 : saved === "-1" ? -1 : 0);
      } catch {
        setNotice("ذخیره‌سازی در مرورگر در دسترس نیست.");
      }
    }
    function onStorage(event: StorageEvent) {
      if (event.key === likeKey || event.key === null) syncLike();
    }
    syncLike();
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", syncLike);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", syncLike);
    };
  }, [likeKey, live]);
  const rating = live?.rating ?? localRating;
  function rateStory(value: 1 | -1) {
    const updated = rating === value ? 0 : value;
    if (live) return live.rate(updated);
    setRating(updated);

    try {
      if (updated) localStorage.setItem(likeKey, String(updated));
      else localStorage.removeItem(likeKey);
      if (updated) reward(owner, updated === 1 ? "like" : "dislike");
    } catch {
      setNotice("واکنشت فقط در این صفحه می‌مونه.");
    }
  }

  const [pulse, setPulse] = useState(0);
  const [notice, setNotice] = useState("");
  const [report, setReport] = useState(false);
  const { total, results } = previewPoll(initialVotes, selected, story.narrator);
  const labels = badges(
    Object.entries(initialVotes).map(([k, n]) => n + Number(k === selected)),
    (story.initialLikes ?? 0) + Number(rating === 1),
    (story.initialDislikes ?? 0) + Number(rating === -1),
  );
  const url = "/stories/" + id;
  function hide(value: boolean) {
    onHide(value);
    setReport(false);
  }
  const Heading = detail ? "h1" : "h2";
  if (hidden)
    return (
      <div
        id={id}
        tabIndex={-1}
        className="flex items-center justify-between text-sm py-4"
      >
        داستان پنهان شد.
        <button className="cat-secondary" onClick={() => hide(false)}>
          <ReplyCat size={28} />
          برگردوندن
        </button>
      </div>
    );
  return (
    <article
      className="story [&>p]:whitespace-pre-wrap [&>p]:[overflow-wrap:anywhere] rounded-3xl border border-[var(--border-warm)] bg-[var(--bg-card)]"
      tabIndex={-1}
      id={id}
    >
      <div className="cat-meta">
        <PixelCat seed={id} happy={!!selected} />
        <div className="min-w-0 grow [overflow-wrap:anywhere]">
          <b className="[overflow-wrap:anywhere]">
            {live?.person ? <Link className="underline decoration-dotted underline-offset-4" href={"/people?user=" + live.person.id}><bdi>{live.person.nickname}</bdi></Link>
              : <bdi>{story.nickname?.trim() || "پیشی"}</bdi>}
          </b>
          {story.narrator && (
            <div className="mt-1 text-xs font-bold text-[var(--accent-primary)]">
              {narratorLabels[story.narrator]}
            </div>
          )}
          <div className="mt-1 text-xs text-[var(--text-muted)]">
            {timeAgo} · {[tag, ...(story.tags ?? [])].join("، ")} · <StoryViews id={id} views={story.views} />
          </div>
        </div>
        {!story.local && (
          <>
            <button
              onClick={toggle}
              aria-pressed={saved}
              aria-label="ذخیره داستان"
            >
              <Bookmark size={26} />
            </button>
            <StoryPoster
              data={{
                id,
                title,
                body,
                tag,
                narrator: story.narrator ? narratorLabels[story.narrator] : undefined,
                results: selected ? results : [],
              }}
            />
          </>
        )}
      </div>
      {live?.person && <Social person={live.person} post={id} />}
      <p role="status" className="text-sm">
        {notice}
      </p>
      {(labels.popular || labels.controversial) && (
        <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold">
          {labels.popular && (
            <span
              title="حداقل ۸۰ رأی یا ۱۰ لایک و لایک بیشتر از دیس‌لایک"
              className="inline-flex items-center gap-1 bg-amber-100 text-amber-950 rounded-xl px-2 py-1"
            >
              <Crown size={22} />
              محبوب
            </span>
          )}
          {labels.controversial && (
            <span
              title="حداقل ۲۰ رأی با اختلاف نزدیک بین دو گزینهٔ اول"
              className="inline-flex items-center gap-1 bg-rose-100 text-rose-950 rounded-xl px-2 py-1"
            >
              <Flame size={22} />
              جنجالی
            </span>
          )}
        </div>
      )}
      <Heading className="mt-4 mb-2 [overflow-wrap:anywhere] font-bold leading-8 sm:text-lg">
        {detail || story.local ? (
          title
        ) : (
          <Link className="hover:underline" href={url}>
            {title}
          </Link>
        )}
      </Heading>
      <p className="text-[15px] leading-8">{body}</p>
      {!story.narrator && setNarrator && <CompleteNarrator save={setNarrator} />}
      <div className="poll-title">
        <PawPrint size={21} />
        <strong>{selected ? "بقیه چی گفتن؟" : "به نظرت میوقصر کیه؟"}</strong>
        {pulse > 0 && <span key={pulse} className="pixel-heart pop" />}
        <small aria-live="polite">{fa(total)} رأی</small>
      </div>
      <div className={"choices" + (selected ? " results" : "")}>
        {results.map(({ key: choice, label, percent, leading }) => {
          return (
            <button
              key={choice}
              aria-pressed={selected === choice}
              onClick={() => {
                if (selected === choice) return;
                setPulse((p) => p + 1);
                onVote(choice);
              }}
            >
              {selected && (
                <span className="meter" style={{ width: percent + "%" }} />
              )}
              <VoteCat mood={choice} />
              {label}
              {selected && leading && <Crown size={24} label="بیشترین رأی" />}
              {selected && <b>{fa(percent)}٪</b>}
            </button>
          );
        })}
      </div>
      <div role="status">
        {selected && (
          <div className="vote-feedback" key={selected}>
            <PawPrint size={21} />
            {total === 1
              ? "اولین رأی این داستان رو تو دادی!"
              : initialVotes[selected]
                ? fa(initialVotes[selected]) + " نفر دیگه هم مثل تو رأی دادن."
                : "اولین نفری هستی که این گزینه رو انتخاب کرده!"}
          </div>
        )}
      </div>
      <footer className="actions">
        {([1, -1] as const).map((value) => {
          const positive = value === 1;
          const initial = positive ? story.initialLikes : story.initialDislikes;
          return (
            <button
              key={value}
              type="button"
              className={positive ? "story-like" : "story-dislike"}
              aria-pressed={rating === value}
              onClick={() => rateStory(value)}
            >
              <VoteCat mood={positive ? "agree" : "disagree"} />
              <span className="action-label">
                {positive ? "لایک" : "دیس‌لایک"}{" "}
                <span className="action-count" aria-live="polite">
                  {fa((initial ?? 0) + Number(rating === value))}
                </span>
              </span>
            </button>
          );
        })}
        {live ? (
          <LiveDiscussion id={id} count={live.count} added={live.added} />
        ) : (
          <Discussion id={id} comments={comments} />
        )}
        <button
          className="report"
          aria-expanded={report}
          aria-controls={"report-" + id}
          onClick={() => setReport(!report)}
        >
          <ReportCat size={36} /> گزارش
        </button>
        {previous && next && (
          <nav className="story-nav" aria-label="جابه‌جایی بین داستان‌ها">
            {[
              {
                direction: "next",
                targetId: next,
                label: "داستان بعدی",
                Icon: ArrowRight,
              },
              {
                direction: "previous",
                targetId: previous,
                label: "داستان قبلی",
                Icon: ArrowLeft,
              },
            ].map(({ direction, targetId, label, Icon }) => {
              const content = (
                <>
                  <Icon size={36} />
                  {label}
                </>
              );
              return detail ? (
                <Link
                  key={direction}
                  className={direction}
                  href={"/stories/" + targetId}
                >
                  {content}
                </Link>
              ) : (
                <button
                  key={direction}
                  type="button"
                  className={direction}
                  onClick={() => {
                    const target = document.getElementById(targetId);
                    target?.focus({ preventScroll: true });
                    target?.scrollIntoView({ block: "start" });
                  }}
                >
                  {content}
                </button>
              );
            })}
          </nav>
        )}
        <div id={"report-" + id} hidden={!report} className="report-panel">
          {live ? (
            <ReportForm id={id} />
          ) : (
            "ارسال گزارش هنوز فعال نیست. می‌تونی داستان رو فقط توی این تب پنهان کنی."
          )}
          <button className="cat-secondary" onClick={() => hide(true)}>
            <HideCat size={30} />
            پنهان کردن
          </button>
        </div>
      </footer>
    </article>
  );
}

"use client";
import { useEffect, useState, useRef } from "react";
import type { StoryComment, Reactions, Reaction } from "@/lib/api";
import { limits } from "@/lib/stories";
import { api, problem } from "@/lib/client";
import { useList } from "./useList";
import { Byline } from "./Byline";
import { useCat } from "./catProfile";
import { reward } from "./rewardEvents";
import { MessageCircle, Send, ReportCat, ReplyCat } from "./CatIcons";
import { Mascot } from "./Companion";
import { VoteCat } from "./CatReaction";

export function ReportForm({
  id,
  comment = false,
}: {
  id: string;
  comment?: boolean;
}) {
  const [status, set] = useState("");
  const [sent, done] = useState(false);
  if (sent) return <p role="status">گزارش برای بررسی ثبت شد.</p>;
  return (
    <form
      className="flex flex-wrap gap-2 items-center"
      onSubmit={async (e) => {
        e.preventDefault();
        const reason = new FormData(e.currentTarget).get("reason");
        try {
          await api("reports", "POST", {
            targetType: comment ? "comment" : "story",
            targetId: id,
            reason,
          });
          done(true);
        } catch (e) {
          set(problem(e));
        }
      }}
    >
      <select
        aria-label="دلیل گزارش"
        name="reason"
        className="bg-[var(--bg-card)] p-2"
      >
        <option value="privacy">نقض حریم خصوصی</option>
        <option value="harassment">آزار و توهین</option>
        <option value="spam">هرزنامه</option>
        <option value="other">سایر</option>
      </select>
      <button className="cat-secondary">ثبت گزارش</button>
      <span role="alert">{status}</span>
    </form>
  );
}

export function LiveDiscussion({
  id,
  count,
  added,
}: {
  id: string;
  count: number;
  added: () => void;
}) {
  const [open, toggle] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (
      location.hash === "#discussion" &&
      location.pathname.replace(/\/$/, "").endsWith("/stories/" + id)
    ) {
      toggle(true);
      anchor.current?.scrollIntoView({ block: "center" });
    }
  }, [id]);
  return (
    <>
      <button
        ref={anchor}
        className="notes-toggle"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        <MessageCircle size={36} />
        نظرها <span>{count.toLocaleString("fa-IR")}</span>
      </button>
      {open && (
        <div className="notes">
          <Thread story={id} added={added} />
        </div>
      )}
    </>
  );
}
function Thread({
  story,
  parent,
  added,
}: {
  story: string;
  parent?: string;
  added: () => void;
}) {
  const { items, set, controls } = useList<StoryComment>(
    parent
      ? "comments/" + parent + "/replies"
      : "stories/" + story + "/comments",
  );
  const cat = useCat();
  const [text, write] = useState("");
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const retry = useRef({ data: "", key: "" });
  return (
    <div className="space-y-3">
      {items.map((item) => (
        <Note key={item.id} item={item} added={added} />
      ))}
      {controls}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || !text.trim()) return;
          wait(true);
          warn("");
          try {
            const body = {
              text: text.trim(),
              parentId: parent ?? null,
            };
            const data = JSON.stringify(body);
            if (retry.current.data !== data)
              retry.current = { data, key: crypto.randomUUID() };
            const note = await api<StoryComment>(
              "stories/" + story + "/comments",
              "POST",
              body,
              retry.current.key,
            );
            set((old) => [note, ...old.filter((n) => n.id !== note.id)]);
            added();
            write("");
            retry.current = { data: "", key: "" };
            reward(undefined, "comment");
          } catch (e) {
            warn(problem(e));
          } finally {
            wait(false);
          }
        }}
      >
        <fieldset disabled={busy}>
          <Byline cat={cat} />
          <textarea
            required
            maxLength={limits.comment}
            placeholder={parent ? "پاسخت رو بنویس" : "نظرت رو بنویس"}
            value={text}
            onChange={(e) => write(e.target.value)}
          />
          <button
            className="send inline-flex items-center gap-2"
            disabled={!text.trim()}
          >
            <Send />
            {parent ? "ارسال پاسخ" : "ارسال نظر"}
          </button>
          {error && <p role="alert">{error}</p>}
        </fieldset>
      </form>
    </div>
  );
}
function Note({ item, added }: { item: StoryComment; added: () => void }) {
  const [r, update] = useState(item.reactions);
  const [replies, setReplies] = useState(item.replyCount);
  const [open, toggle] = useState(false);
  const [report, show] = useState(false);
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  async function rate(value: Reaction) {
    wait(true);
    warn("");
    try {
      const reaction = r.mine === value ? null : value;
      update(
        await api<Reactions>("comments/" + item.id + "/reaction", "PUT", {
          reaction,
        }),
      );
      if (reaction) reward(undefined, reaction);
    } catch (e) {
      warn(problem(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="border-s-2 ps-3 border-[var(--border-warm)] text-sm">
      {item.avatar && (
        <span className="inline-block w-10 align-middle">
          <Mascot
            pose="rest"
            cat={{
              ...item.avatar,
              avatar: true,
              name: item.author.nickname ?? "",
            }}
          />
        </span>
      )}
      <bdi className="font-bold">{item.author.nickname || "پیشی"}</bdi>
      <p className="whitespace-pre-wrap [overflow-wrap:anywhere] leading-7">
        {item.text}
      </p>
      <div className="flex flex-wrap gap-3 items-center">
        {(["like", "dislike"] as const).map((v) => (
          <button
            key={v}
            disabled={busy}
            className="inline-flex items-center aria-pressed:bg-[var(--bg-soft)]"
            aria-label={v === "like" ? "لایک نظر" : "دیس‌لایک نظر"}
            aria-pressed={r.mine === v}
            onClick={() => rate(v)}
          >
            <VoteCat mood={v === "like" ? "agree" : "disagree"} />
            {(v === "like" ? r.likes : r.dislikes).toLocaleString("fa-IR")}
          </button>
        ))}
        {!item.parentId && (
          <button
            className="inline-flex items-center"
            aria-expanded={open}
            onClick={() => toggle(!open)}
          >
            <ReplyCat />
            پاسخ ({replies.toLocaleString("fa-IR")})
          </button>
        )}
        <button
          aria-label="گزارش نظر"
          aria-expanded={report}
          onClick={() => show(!report)}
        >
          <ReportCat />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {report && <ReportForm id={item.id} comment />}
      {open && (
        <Thread
          story={item.storyId}
          parent={item.id}
          added={() => {
            added();
            setReplies((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}

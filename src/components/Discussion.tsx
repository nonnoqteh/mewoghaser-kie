"use client";
import { limits } from "@/lib/stories";
import { readStored } from "./readStored";
import { Byline } from "@/components/Byline";
import { useEffect, useRef, useState } from "react";
import { MessageCircle, X, ReplyCat, Send } from "@/components/CatIcons";
import { PixelCat } from "./PixelCat";

import { VoteCat } from "./CatReaction";
import { authorName, useCat } from "./catProfile";
import { reward } from "@/components/rewardEvents";
import { Mascot } from "./Companion";
type Rating = 1 | -1;
import { notesKey, readNotes, type Note } from "./activity";
export function Discussion({
  id,
  comments,
}: {
  id: string;
  comments: string[];
}) {
  const cat = useCat();
  const key = notesKey(id);
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<Note[]>([]);
  const [reply, setReply] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [temporary, setTemporary] = useState(false);
  const [sort, setSort] = useState("latest");
  const [ratings, setRatings] = useState<Record<number, Rating>>({});
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    try {
      setNotes(readNotes(id));
      const stored = JSON.parse(
        readStored(sessionStorage, key + ":ratings") ?? "{}",
      );
      if (stored && typeof stored === "object") setRatings(stored);
    } catch {
      setTemporary(true);
    }
  }, [key, id]);
  const all: Note[] = [
    ...comments.map((text) => ({ text, parent: null })),
    ...notes,
  ];
  function rate(i: number, rating: Rating) {
    const next = { ...ratings };
    if (next[i] === rating) delete next[i];
    else {
      next[i] = rating;
    }
    setRatings(next);
    try {
      sessionStorage.setItem(key + ":ratings", JSON.stringify(next));
      if (next[i]) reward(cat.profileId, rating === 1 ? "like" : "dislike");
    } catch {
      setTemporary(true);
    }
  }
  const roots = all
    .map((note, i) => ({ ...note, i }))
    .filter(
      (n) =>
        n.parent === null &&
        (!n.deleted || all.some((r) => !r.deleted && r.parent === n.i)),
    );
  const threads = new Map<number, number[]>();
  all.forEach((note, i) => {
    if (note.deleted || note.parent === null) return;
    const list = threads.get(note.parent) ?? [];
    list.push(i);
    threads.set(note.parent, list);
  });
  roots.sort((a, b) => {
    if (sort === "oldest") return a.i - b.i;
    if (sort === "popular")
      return (ratings[b.i] ?? 0) - (ratings[a.i] ?? 0) || b.i - a.i;
    if (sort === "discussed")
      return (
        (threads.get(b.i)?.length ?? 0) - (threads.get(a.i)?.length ?? 0) ||
        b.i - a.i
      );
    return b.i - a.i;
  });
  function renderNote(note: Note, i: number) {
    if (note.deleted)
      return (
        <div key={i} className="my-3 text-sm">
          <p>این نظر حذف شده.</p>
          {threads.get(i)?.map((j) => renderNote(all[j], j))}
        </div>
      );
    return (
      <div key={i} className="flex items-start gap-2 my-3">
        {!note.anonymous &&
        cat.avatar &&
        note.profileId &&
        note.profileId === cat.profileId ? (
          <span className="w-10 shrink-0">
            <Mascot cat={cat} pose="rest" />
          </span>
        ) : (
          <PixelCat seed={id + i} size={32} />
        )}
        <div className="min-w-0 grow">
          <span className="text-xs font-bold">
            <bdi className="[overflow-wrap:anywhere]">
              {authorName(
                cat,
                note.anonymous ? undefined : note.profileId,
                note.anonymous ? undefined : note.nickname,
              )}
            </bdi>
            {i >= comments.length && (
              <span className="mr-2 font-normal">(شما)</span>
            )}
          </span>
          <p className="whitespace-pre-wrap text-sm leading-7 [overflow-wrap:anywhere]">
            {note.text}
          </p>
          <div className="note-actions">
            {([1, -1] as const).map((value) => (
              <button
                type="button"
                key={value}
                aria-label={value === 1 ? "پسندیدن نظر" : "نپسندیدن نظر"}
                aria-pressed={ratings[i] === value}
                onClick={() => rate(i, value)}
              >
                <VoteCat mood={value === 1 ? "agree" : "disagree"} />
                <span>{ratings[i] === value ? "۱" : "۰"}</span>
              </button>
            ))}
            {note.parent === null && (
              <>
                <button
                  className="cat-secondary"
                  onClick={() => {
                    setReply(i);
                    input.current?.focus();
                  }}
                >
                  <ReplyCat size={26} /> پاسخ
                </button>
              </>
            )}
          </div>
          {note.parent === null &&
            threads.get(i)?.map((j) => renderNote(all[j], j))}
        </div>
      </div>
    );
  }
  return (
    <>
      <button
        className="notes-toggle"
        aria-expanded={open}
        aria-controls={key}
        onClick={() => setOpen(!open)}
      >
        <MessageCircle size={36} />
        <span className="action-label">
          نظرها{" "}
          <span className="action-count" aria-live="polite">
            {all.filter((n) => !n.deleted).length.toLocaleString("fa-IR")}
          </span>
        </span>
      </button>
      <section hidden={!open} id={key} className="notes">
        <label className="flex items-center justify-between gap-2 border-b border-[var(--border-warm)] pb-2 text-xs">
          ترتیب نظرها
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="rounded-xl bg-[var(--bg-soft)] px-2 py-3"
          >
            <option value="latest">تازه‌ترین</option>
            <option value="oldest">قدیمی‌ترین</option>
            <option value="popular">محبوب‌ترین</option>
            <option value="discussed">بیشترین پاسخ</option>
          </select>
        </label>
        {roots.map((n) => renderNote(n, n.i))}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            const updated = [
              ...notes,
              {
                profileId: cat.profileId,
                text: draft.trim(),
                parent: reply,
              },
            ];
            setNotes(updated);
            setDraft("");
            setReply(null);
            try {
              sessionStorage.setItem(key, JSON.stringify(updated));
              reward(cat.profileId, "comment");
            } catch {
              setTemporary(true);
            }
          }}
        >
          {reply !== null && (
            <div className="flex items-center gap-2 text-xs mb-2">
              <span className="truncate">پاسخ به «{all[reply].text}»</span>
              <button
                type="button"
                aria-label="لغو پاسخ"
                onClick={() => setReply(null)}
              >
                <X size={22} />
              </button>
            </div>
          )}
          <Byline cat={cat} />
          <textarea
            ref={input}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={limits.comment}
            rows={2}
            placeholder="تو چی فکر می‌کنی؟"
            aria-label="متن نظر"
          />
          <div className="flex items-center justify-between gap-2">
            <small>
              {temporary
                ? "تغییرات فقط تا بارگذاری مجدد می‌مونن."
                : "نظرها فقط توی همین تب می‌مونن."}
            </small>
            <button className="send" disabled={!draft.trim()}>
              <Send size={26} /> {reply === null ? "ثبت نظر" : "ثبت پاسخ"}
            </button>
          </div>
        </form>
      </section>
    </>
  );
}

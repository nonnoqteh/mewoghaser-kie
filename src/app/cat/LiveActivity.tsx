"use client";
import { useEffect, useState } from "react";
import { api, problem } from "@/lib/client";
import { limits, VERDICT_OPTIONS } from "@/lib/stories";
import type { Story, StoryComment } from "@/lib/api";
import Link from "@/components/AppLink";
import { useList } from "@/components/useList";
import {
  PenLine,
  MessageCircle,
  Crown,
  PawPrint,
  HideCat,
} from "@/components/CatIcons";
import styles from "./activity.module.css";
const tabs = [
  ["mine", "داستان‌های من", PenLine, "stories"],
  ["comments", "نظرهای من", MessageCircle, "comments"],
  ["voted", "رأی‌های من", PawPrint, "votes"],
  ["received", "لایک دریافتی", Crown, "likes"],
] as const;
type Stats = Record<(typeof tabs)[number][3], number>;
type Writing = Story | StoryComment;
export function LiveActivity() {
  const [scope, choose] = useState("mine");
  const [counts, stats] = useState<Stats>();
  const [failed, fail] = useState(false);
  const [version, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    function read() {
      api<Stats>("me/stats")
        .then((data) => {
          if (active) {
            stats(data);
            fail(false);
          }
        })
        .catch(() => {
          if (active) fail(true);
        });
    }
    read();
    window.addEventListener("focus", read);
    return () => {
      active = false;
      window.removeEventListener("focus", read);
    };
  }, [version]);
  return (
    <section className={styles.panel} aria-label="فعالیت‌های من">
      <header>
        <h2 className="font-bold text-lg">فعالیت‌های من</h2>
        <button
          className="cat-secondary"
          aria-pressed={scope === "liked"}
          onClick={() => choose("liked")}
        >
          لایک‌های من
        </button>
      </header>
      <div className={styles.stats}>
        {tabs.map(([value, label, Icon, field]) => (
          <button
            key={value}
            aria-pressed={scope === value}
            onClick={() => choose(value)}
          >
            <Icon size={34} />
            <b>{counts?.[field].toLocaleString("fa-IR") ?? "–"}</b>
            <span>{label}</span>
          </button>
        ))}
      </div>
      {failed && (
        <button onClick={() => refresh((n) => n + 1)}>
          آمار دریافت نشد. تلاش دوباره
        </button>
      )}
      {scope === "received" ? (
        <p className={styles.hint}>
          مجموع لایک‌های دیگران روی داستان‌ها، نظرها و پاسخ‌های قابل مشاهدهٔ تو.
          لایک‌های خودت حساب نمی‌شن.
        </p>
      ) : (
        <History
          key={scope + version}
          scope={scope}
          changed={() => refresh((n) => n + 1)}
        />
      )}
    </section>
  );
}
function History({ scope, changed }: { scope: string; changed: () => void }) {
  const { items, controls } = useList<Writing>(
    scope === "comments" ? "me/comments" : "stories?scope=" + scope,
  );
  const [editing, edit] = useState("");
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  async function commit(row: Writing, data?: FormData) {
    const comment = "storyId" in row;
    if (
      !data &&
      !confirm(
        comment
          ? "این نظر حذف بشه؟ پاسخ‌ها هم از دید عموم پنهان می‌شن."
          : "این داستان حذف بشه؟ نظرها هم از دید عموم پنهان می‌شن.",
      )
    )
      return;
    wait(true);
    warn("");
    try {
      const body = data
        ? {
            ...(comment
              ? { text: data.get("text") }
              : { title: data.get("title"), body: data.get("text") }),
          }
        : undefined;
      await api(
        (comment ? "comments/" : "stories/") + row.id,
        data ? "PUT" : "DELETE",
        body,
      );
      changed();
    } catch (e) {
      warn(problem(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {items.map((row) => (
        <article key={row.id} className={styles.entry}>
          {editing === row.id ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                commit(row, new FormData(e.currentTarget));
              }}
            >
              <fieldset disabled={busy}>
                {"title" in row && (
                  <label>
                    عنوان داستان
                    <input
                      required
                      name="title"
                      defaultValue={row.title}
                      maxLength={limits.title}
                    />
                  </label>
                )}
                <label>
                  متن نوشته
                  <textarea
                    required
                    name="text"
                    defaultValue={"text" in row ? row.text : row.body}
                    maxLength={"text" in row ? limits.comment : limits.body}
                  />
                </label>
                <div>
                  <button>ذخیرهٔ نوشته</button>
                  <button type="button" onClick={() => edit("")}>
                    انصراف
                  </button>
                </div>
              </fieldset>
            </form>
          ) : (
            <>
              <Link
                href={"/stories/" + ("storyId" in row ? row.storyId : row.id)}
              >
                {"text" in row ? row.text : row.title}
              </Link>
              {scope === "voted" && "poll" in row && (
                <p>
                  {VERDICT_OPTIONS.find((v) => v.key === row.poll.mine)?.label}
                </p>
              )}
              {row.isMine && (
                <div>
                  <button disabled={busy} onClick={() => edit(row.id)}>
                    <PenLine />
                    ویرایش
                  </button>
                  <button disabled={busy} onClick={() => commit(row)}>
                    <HideCat />
                    حذف
                  </button>
                </div>
              )}
            </>
          )}
        </article>
      ))}
      {error && <p role="alert">{error}</p>}
      {controls}
    </>
  );
}

"use client";
import { reward } from "@/components/rewardEvents";
import { NarratorField } from "@/components/Narrator";
import { CommunityRules } from "@/components/CommunityRules";

import Link from "@/components/AppLink";
import { connected } from "@/lib/client";
import { useRef, useState, type FormEvent } from "react";
import { CheckCircle, Send } from "@/components/CatIcons";
import { addStory } from "@/components/localStories";
import { useCat } from "@/components/catProfile";
import { submitStory } from "./submitStory";

import { categories, limits, storyInput } from "@/lib/stories";
const field =
  "mt-2 w-full rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-page)] px-4 py-3 text-base font-normal outline-none focus:ring-2 focus:ring-[var(--accent-primary)]";
const muted = "text-xs font-normal text-[var(--text-muted)]";

export function StoryForm() {
  const retry = useRef({ data: "", key: "" });
  const cat = useCat();
  const preview = !connected;
  const [topics, select] = useState<string[]>([]);
  const [custom, type] = useState("");
  const primary = topics.find(topic => categories.some(c => c === topic));
  const pending = custom.split(/[,،]/).map(t => t.trim()).filter(Boolean);
  const all = [...new Set([...topics, ...pending])];
  function add() {
    if (all.length > 11 || pending.some(t => t.length > 32)) {
      setError("حداکثر ۱۱ موضوع و برچسب، هر کدوم تا ۳۲ حرف.");
      return;
    }
    select(all);
    type("");
    setError("");
  }
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [status, setStatus] = useState<"editing" | "sending" | "sent">(
    "editing",
  );
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status !== "editing") return;
    if (!primary || all.length > 11 || pending.some(t => t.length > 32)) {
      setError("حداقل یک موضوع از فهرست انتخاب کن. حداکثر ۱۰ برچسب اضافه، هر کدوم تا ۳۲ حرف.");
      return;
    }
    const input = storyInput(
      new FormData(event.currentTarget),
      title,
      body,
      cat.name,
    );
    if (!input) {
      setError("نقش راوی، عنوان، متن و موضوع داستان رو بررسی کن.");
      return;
    }
    setError("");
    setStatus("sending");
    try {
      if (preview) {
        addStory({
          narrator: input.narrator,
          title: input.title,
          body: input.body,
          tag: input.category,
          tags: input.tags,
          profileId: cat.profileId,
        });
        setStatus("sent");
        reward(connected ? undefined : cat.profileId, "story");
        return;
      }
      const payload = {
        ...input,
        nickname: undefined,
      };
      const data = JSON.stringify(payload);
      if (connected && retry.current.data !== data)
        retry.current = { data, key: crypto.randomUUID() };
      const problem = await submitStory(payload, retry.current.key);
      if (!problem) {
        setStatus("sent");
        reward(connected ? undefined : cat.profileId, "story");
        return;
      }
      setError(problem);
    } catch {
      setError(
        preview
          ? "ذخیره در این تب ممکن نیست. متن داستان هنوز اینجاست."
          : "پاسخی از سرور نگرفتیم. نمی‌دونیم داستان ثبت شده یا نه.",
      );
    }
    setStatus("editing");
  }

  if (status === "sent") {
    return (
      <div
        role="status"
        className="rounded-2xl bg-[var(--bg-soft)] p-6 text-center"
      >
        <CheckCircle className="mx-auto mb-3" size={44} />
        <p className="mb-4 font-bold">
          {preview ? "داستانت فقط در این تب ذخیره شد." : "داستانت ارسال شد."}
        </p>

        <Link href="/" className="text-sm underline">
          برگشت به داستان‌ها
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} aria-busy={status === "sending"}>
      <fieldset
        disabled={status === "sending"}
        className="min-w-0 space-y-5 text-sm font-bold"
      >
        <p className="rounded-2xl bg-[var(--bg-soft)] px-4 py-3 font-normal">نویسندهٔ داستان · <bdi className="font-bold text-[var(--accent-primary)]">{cat.name}</bdi></p>
        <NarratorField />
        <label className="block">
          عنوان داستان
          <span aria-hidden className={muted + " float-left"}>
            {title.length.toLocaleString("fa-IR")} از{" "}
            {limits.title.toLocaleString("fa-IR")}
          </span>
          <input
            required
            maxLength={limits.title}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={field}
            placeholder="مثلاً چرا دیگه جوابم رو نمی‌ده؟"
          />
        </label>
        <fieldset className="min-w-0 space-y-3">
          <legend>موضوع و برچسب‌ها</legend>
          <p className={muted}>یک یا چند موضوع انتخاب کن. اولین انتخابت موضوع اصلیه.</p>
          <input type="hidden" name="category" value={primary ?? ""} />
          <input type="hidden" name="tags" value={all.filter(t => t !== primary).join("،")} />
          <div className="flex flex-wrap gap-2">
            {Array.from(new Set([...categories, ...topics])).map(topic => (
              <button type="button" key={topic} aria-pressed={topics.includes(topic)}
                disabled={!topics.includes(topic) && topics.length >= 11}
                onClick={() => {
                  select(topics.includes(topic) ? topics.filter(t => t !== topic) : [...topics, topic]);
                  setError("");
                }}
                className="min-h-10 rounded-full border border-[var(--border-warm)] px-3 text-xs font-medium aria-pressed:bg-[#ba3350] aria-pressed:text-white disabled:opacity-50">
                {topic}
              </button>
            ))}
          </div>
          <div className="flex items-baseline gap-2">
            <input aria-label="برچسب دلخواه" className={field + " min-w-0"} value={custom}
              placeholder="برچسب دلخواه…" maxLength={320} onChange={e => type(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
            <button type="button" className="cat-secondary" disabled={!pending.length} onClick={add}>افزودن</button>
          </div>
        </fieldset>
        <label className="block">
          چی شد؟
          <span aria-hidden className={muted + " float-left"}>
            {body.length.toLocaleString("fa-IR")} از{" "}
            {limits.body.toLocaleString("fa-IR")}
          </span>
          <textarea
            required
            maxLength={limits.body}
            rows={6}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className={field + " resize-y leading-8"}
            placeholder="از جایی شروع کن که ماجرا عوض شد…"
          />
        </label>
        {preview && (
          <p className="text-xs leading-6 font-normal">
            نسخهٔ آزمایشی · داستان عمومی نمی‌شه و با بستن این تب از دسترس خارج
            می‌شه.
          </p>
        )}
        {error && (
          <p role="alert" className="font-normal leading-6">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#ba3350] text-white hover:bg-[#a32944] disabled:opacity-60"
        >
          <Send size={26} />
          {preview
            ? "ذخیرهٔ داستان در این تب"
            : status === "sending"
              ? "در حال ارسال…"
              : "ارسال داستان"}
        </button>
      </fieldset>
      <CommunityRules />
    </form>
  );
}

"use client";
import { reward } from "@/components/rewardEvents";
import { NarratorField } from "@/components/Narrator";
import { Byline } from "@/components/Byline";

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
  const [privateChoice, setPrivateChoice] = useState<boolean>();
  const anonymous = privateChoice ?? cat.anonymous ?? false;
  const preview = !!process.env.NEXT_PUBLIC_BASE_PATH;
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [status, setStatus] = useState<"editing" | "sending" | "sent">(
    "editing",
  );
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status !== "editing") return;
    const input = storyInput(
      new FormData(event.currentTarget),
      title,
      body,
      cat.profileId && !anonymous ? cat.name : undefined,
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
          profileId: cat.profileId,
          anonymous,
        });
        setStatus("sent");
        reward(connected ? undefined : cat.profileId, "story");
        return;
      }
      const payload = {
        ...input,
        nickname: undefined,
        anonymous: anonymous || !cat.profileId,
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
        <Byline cat={cat} anonymous={anonymous} onChange={setPrivateChoice} />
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
        <fieldset className="flex min-w-0 flex-wrap gap-2">
          <legend className="mb-2">موضوع داستان</legend>
          {categories.map((category) => (
            <label key={category} className="cursor-pointer">
              <input
                required
                type="radio"
                name="category"
                value={category}
                className="peer sr-only"
              />
              <span className="inline-flex min-h-11 items-center rounded-full border border-[var(--border-warm)] px-3 text-xs font-medium peer-checked:border-transparent peer-checked:bg-[#ba3350] peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--accent-secondary)]">
                {category}
              </span>
            </label>
          ))}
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
        {!preview && (
          <label className="block">
            برچسب‌ها <span className={muted}>(اختیاری، با ویرگول جدا کن)</span>
            <input
              name="tags"
              className={field}
              placeholder="اعتماد، فاصله، دلخوری"
            />
          </label>
        )}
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
    </form>
  );
}

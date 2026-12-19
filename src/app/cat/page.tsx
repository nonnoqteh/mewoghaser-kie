"use client";
import Link from "@/components/AppLink";
import { api, connected, problem } from "@/lib/client";
import { Wardrobe } from "./Wardrobe";
import { isOutfit, type Progress } from "@/lib/rewards";
import { Account } from "./Account";
import { LiveActivity } from "./LiveActivity";
import { Rewards } from "@/components/Rewards";
import { limits } from "@/lib/stories";
import { useState, useRef, useEffect } from "react";
import {
  useCat,
  saveCat,
  coats,
  extras,
  type CatProfile,
} from "@/components/catProfile";
import { Mascot } from "@/components/Companion";
import { PawPrint } from "@/components/CatIcons";
import { Connections } from "@/components/Social";
import { SavedStories } from "./SavedStories";
import { clearWelcomeDestination, welcomeDestination } from "@/components/FirstVisit";
import { CommunityRules } from "@/components/CommunityRules";
import { Activity } from "./Activity";
import styles from "./room.module.css";

function MyCode() {
  const [code, set] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api<{code: string}>("me/code", "GET", undefined, undefined, controller.signal)
      .then(data => set(data.code)).catch(() => undefined);
    return () => controller.abort();
  }, []);
  return code ? <p className="text-xs">شناسهٔ جست‌وجوی من <bdi dir="ltr" className="select-all font-bold">#{code}</bdi></p> : null;
}

export default function Room() {
  const fitting = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function showWardrobe() {
      if (location.hash === "#wardrobe" && fitting.current) {
        fitting.current.open = true;
        document.getElementById("wardrobe")?.scrollIntoView();
      }
    }
    showWardrobe();
    window.addEventListener("hashchange", showWardrobe);
    return () => window.removeEventListener("hashchange", showWardrobe);
  }, []);
  const [progress, setProgress] = useState<Progress>();
  const saved = useCat();
  const registering = !saved.acceptedRules || !saved.profileId || !saved.name.trim();
  const [accepted, accept] = useState(false);
  const [draft, edit] = useState<CatProfile | null>(null);
  const cat = draft ?? saved;
  const [saving, setSaving] = useState(false);
  const [status, message] = useState("");
  const [pose, act] = useState<"rest" | "love" | "jump">("rest");
  const [hits, score] = useState(0);
  const timer = useRef<number>(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  function play(action: "love" | "jump") {
    clearTimeout(timer.current);
    act(action);
    if (action === "jump") score((x) => x + 1);
    timer.current = window.setTimeout(() => act("rest"), 1150);
  }
  function change(values: Partial<CatProfile>) {
    edit({ ...cat, ...values });
    message("");
  }
  function wear(item: string) {
    const other = item === "کلاه" ? "تاج" : item === "تاج" ? "کلاه" : "";
    const next = cat.extras.filter(
      (x) => x !== item && x !== other && !(isOutfit(item) && isOutfit(x)),
    );
    change({ extras: cat.extras.includes(item) ? next : [...next, item] });
  }
  return (
    <>
      <div
        className={styles.room}
        id="customize"
        style={{ scrollMarginTop: 100 }}
      >
        <header className={styles.welcome}>
          <div>
            <h1 className="text-xl font-bold">{registering ? "پیشی‌ت آماده‌ست!" : "پیشی من"}</h1>
            {!registering && connected && <MyCode />}
            {registering && <p>یه نام مستعار انتخاب کن و قوانین رو بپذیر تا وارد «میوقصر کیه» بشی.</p>}
          </div>
          {!registering && connected && <Link className="cat-secondary" href="/people"><PawPrint size={18} />جست‌وجوی کاربران</Link>}
          {!registering && <a className="cat-secondary" href="#saved">داستان‌های ذخیره‌شده</a>}
        </header>
        <section className={styles.preview}>
          <div className={styles.stage}>
            <b>
              <bdi>{cat.name.trim() || "پیشی"}</bdi>
            </b>
            <button
              aria-label="ناز کردن پیشی"
              className={styles.cat}
              data-action={pose}
              onClick={() => play("love")}
            >
              <Mascot key={hits} cat={cat} pose={pose} />
            </button>
            <button
              className={styles.ball}
              aria-label="بازی با توپ"
              onClick={() => play("jump")}
              style={{ left: [10, 75, 18, 68, 43][hits % 5] + "%" }}
            >
              <svg
                viewBox="0 0 16 16"
                shapeRendering="crispEdges"
                aria-hidden="true"
              >
                <path
                  fill="#b33358"
                  d="M5 1h6v2h2v2h2v6h-2v2h-2v2H5v-2H3v-2H1V5h2V3h2z"
                />
                <path fill="#ff8395" d="M5 3h6v2h2v5h-2v2H5v-2H3V5h2z" />
                <path fill="#ffe5ab" d="M3 9h3V7h3V5h3v2h-2v2H7v2H3z" />
              </svg>
            </button>
          </div>
          <p className="text-sm leading-7 mt-3">
            پیشی رو ناز کن یا برای بازی روی توپ بزن.
          </p>
          <p
            aria-live="polite"
            className="text-sm text-[var(--accent-primary)]"
          >
            {hits > 0 && hits.toLocaleString("fa-IR") + " بار پرید!"}
          </p>
        </section>
        <section className={styles.settings}>
          <label className="font-bold">
            نام مستعار پیشی
            <input
              required
              maxLength={limits.nickname}
              autoComplete="off"
              placeholder="مثلاً دارچین"
              value={cat.name}
              onChange={(e) => change({ name: e.target.value })}
            />
          </label>
          {cat.name && !/[\p{L}\p{N}]/u.test(cat.name) && (
            <p role="alert">نام مستعار باید دست‌کم یک حرف یا عدد داشته باشه.</p>
          )}
          <details className={styles.fitting} ref={fitting}>
            <summary><PawPrint size={22} /> اتاق پرو <small>رنگ، طرح و وسایل پیشی</small></summary>
          <fieldset>
            <legend>رنگ و طرح</legend>
            {coats.map(([title, color], i) => (
              <button
                key={title}
                aria-pressed={cat.coat === i}
                onClick={() => change({ coat: i })}
              >
                <span
                  style={{
                    background:
                      i === 4
                        ? "linear-gradient(120deg,#ffb55e 33%,#fff 33% 66%,#655569 66%)"
                        : i === 5
                          ? "repeating-linear-gradient(45deg,#e6bb96 0 4px,#7a4846 4px 7px)"
                          : color,
                  }}
                />
                {title}
              </button>
            ))}
          </fieldset>
          <fieldset>
            <legend>وسایل پیشی</legend>
            {extras.map((x) => (
              <button
                key={x}
                aria-pressed={cat.extras.includes(x)}
                onClick={() => wear(x)}
              >
                {x}
              </button>
            ))}
          </fieldset>
          {progress && (
            <Wardrobe state={progress} cat={cat} wear={(item) => { wear(item); play("love"); }} />
          )}
          <label className="flex items-center gap-2 my-4 text-sm">
            <input
              type="checkbox"
              checked={cat.avatar}
              onChange={(e) => change({ avatar: e.target.checked })}
            />
            کنار نظرها و پاسخ‌هام همین پیشی رو نشون بده
          </label>
          </details>
          {connected && <div className="my-3 rounded-2xl bg-[var(--bg-soft)] px-4 py-3">
            <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm font-bold">
              <input type="checkbox" checked={cat.locked ?? false} onChange={e => change({locked: e.target.checked})} />
              قفل پروفایل
            </label>
            <p className="text-xs leading-6 text-[var(--text-muted)]">
              {cat.locked ? "فقط خودت فهرست داستان‌ها، نظرها و پاسخ‌هات رو توی پروفایل می‌بینی." : "کاربرها می‌تونن توی پروفایلت داستان‌ها، نظرها و پاسخ‌هات رو یک‌جا ببینن."}
              {" "}با قفل هم اسمت در جست‌وجو و نوشته‌های عمومی‌ت در جای خودشون دیده می‌شن.
            </p>
          </div>}
          <CommunityRules />
          {registering && (
            <label className={styles.agree}>
              <input required type="checkbox" checked={accepted} onChange={e => accept(e.target.checked)} />
              قوانین و حریم خصوصی رو خوندم و می‌پذیرم
            </label>
          )}
          <button
            className={styles.save}
            disabled={saving || !/[\p{L}\p{N}]/u.test(cat.name) || (registering && !accepted)}
            onClick={async () => {
              setSaving(true);
              try {
                await saveCat({ ...cat, name: cat.name.trim(), acceptedRules: registering ? accepted : true });
                if (registering) {
                  const destination = welcomeDestination() ?? (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/";
                  clearWelcomeDestination();
                  window.location.replace(destination);
                  return;
                }
                edit(null);
                message(
                  connected
                    ? "پروفایل ذخیره شد."
                    : "تغییرات روی این دستگاه ذخیره شد.",
                );
                play("love");
              } catch (e) {
                message(connected ? problem(e) : "مرورگر اجازهٔ ذخیره نمی‌ده.");
              } finally {
                setSaving(false);
              }
            }}
          >
            <PawPrint />
            {saving ? "در حال ثبت…" : registering ? "ثبت و تکمیل پروفایل" : "ذخیرهٔ تغییرات"}
          </button>
          <p role="status" className="text-sm mt-2">
            {status}
          </p>
        </section>
      </div>
      {!registering && <SavedStories />}
      {!registering && connected && (
        <>
          <Connections />
          <LiveActivity />
          <Rewards owner="current" full onProgress={setProgress} />
        </>
      )}
      {connected && (
        <Account key={String(registering)} welcome={registering} />
      )}
      {!registering && !connected && saved.profileId && (
        <>
          <Activity
            key={saved.profileId}
            owner={saved.profileId}
          />
          <Rewards
            onProgress={setProgress}
            full
            owner={saved.profileId}
            key={"medals" + saved.profileId}
          />
        </>
      )}
    </>
  );
}

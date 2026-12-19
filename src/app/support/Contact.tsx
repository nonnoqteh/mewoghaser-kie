"use client";
import { useState, useRef, type FormEvent } from "react";
import { api, connected, problem } from "@/lib/client";
import { useList } from "@/components/useList";
import { MessageCircle, Send, PenLine } from "@/components/CatIcons";
import styles from "./support.module.css";

const topics = { idea: "پیشنهاد", bug: "گزارش باگ", other: "سایر" };
type Message = {
  id: string;
  body: string;
  topic: keyof typeof topics;
  createdAt: string;
  reply: string | null;
};

function History() {
  const { items, controls } = useList<Message>("support?limit=5");
  return (
    <div className={styles.history}>
      {items.map(item => (
        <article key={item.id}>
          <div className="flex flex-wrap justify-between gap-2">
            <b>{topics[item.topic]}</b>
            <small>{new Date(item.createdAt).toLocaleString("fa-IR")}</small>
          </div>
          <p dir="auto">{item.body}</p>
          {item.reply ? (
            <div className={styles.answer}>
              <b>پاسخ نوید</b>
              <p dir="auto">{item.reply}</p>
            </div>
          ) : <small>در انتظار پاسخ</small>}
        </article>
      ))}
      {controls}
    </div>
  );
}

export default function Contact() {
  const [history, showHistory] = useState(false);
  const [topic, choose] = useState("idea");
  const [body, write] = useState("");
  const [busy, wait] = useState(false);
  const [status, say] = useState("");
  const retry = useRef({ data: "", key: "" });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !body.trim()) return;
    wait(true);
    say("");
    try {
      const message = { topic, body: body.trim() };
      const data = JSON.stringify(message);
      if (retry.current.data !== data)
        retry.current = { data, key: crypto.randomUUID() };
      const result = await api<{ id: string }>("support", "POST", message, retry.current.key);
      if (!result.id) throw new Error();
      retry.current.data = "";
      write("");
      say("پیامت ثبت شد. پاسخ رو همین‌جا ببین.");
      showHistory(true);
    } catch (e) {
      say(problem(e));
    } finally {
      wait(false);
    }
  }

  if (!connected) return (
    <a className={styles.send} href="https://mewoghaser-kie.nonnoqteh.ir/support">
      <Send /> ارسال پیام در سایت اصلی
    </a>
  );
  return (
    <>
      <div className={styles.tabs}>
        <button disabled={busy} aria-pressed={!history} onClick={() => { showHistory(false); say(""); }}>
          <PenLine size={24} /> پیام جدید
        </button>
        <button disabled={busy} aria-pressed={history} onClick={() => { showHistory(true); say(""); }}>
          <MessageCircle size={24} /> پیام‌های من
        </button>
      </div>
      <p className={styles.note}>پیام و پاسخ نوید تا ۳۰ روز در «پیام‌های من» می‌مونن. برای دیدن جواب با همین حساب یا مرورگر برگرد.</p>
      {status && <p role="status" className={styles.status}>{status}</p>}
      {history ? <History /> : (
        <form onSubmit={submit}>
          <fieldset disabled={busy} className="min-w-0">
            <legend className="mb-2 font-bold">موضوع پیام</legend>
            <div className={styles.topics}>
              {Object.entries(topics).map(([key, label]) => (
                <button key={key} type="button" aria-pressed={key === topic} onClick={() => choose(key)}>{label}</button>
              ))}
            </div>
            <label className="mt-4 flex justify-between items-center" htmlFor="support-body">
              <strong>متن پیام</strong>
              <small>{body.length.toLocaleString("fa-IR")} از ۱٬۵۰۰</small>
            </label>
            <textarea required id="support-body" rows={4} maxLength={1500} value={body}
              onChange={event => write(event.target.value)}
              placeholder={topic === "bug" ? "کدوم صفحه بودی، چی زدی و چه اتفاقی افتاد؟" : "برام بنویس…"} />
            <p className={styles.note}>پیامت عمومی نیست. رمز، کد بازیابی یا اطلاعات بانکی نفرست.</p>
            <button type="submit" className={styles.send} disabled={busy || !body.trim()}>
              <Send size={26} /> {busy ? "در حال ارسال…" : "ارسال پیام به نوید"}
            </button>
          </fieldset>
        </form>
      )}
    </>
  );
}

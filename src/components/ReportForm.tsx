"use client";
import {useState} from "react";
import {api, problem} from "@/lib/client";
export function ReportForm({
  id,
  comment = false, account = false,
}: {
  id: string;
  comment?: boolean; account?: boolean;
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
            targetId: id, account,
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
      <button className="cat-secondary">{account ? "ثبت گزارش کاربر" : "ثبت گزارش"}</button>
      <span role="alert">{status}</span>
    </form>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";

const key = (id: string) => "mewoghaser-kie:views:" + id;
function localView(id: string) {
  return JSON.parse(localStorage.getItem(key(id)) ?? "null") ?? { count: 0 };
}
export function localCount(id: string) {
  return Number(localView(id).count) || 0;
}

export function StoryViews({ id, views }: { id: string; views?: number }) {
  const marker = useRef<HTMLSpanElement>(null);
  const [count, set] = useState(views ?? 0);
  useEffect(() => {
    const node = marker.current;
    if (!node) return;
    if (views === undefined) {
      try { set(localCount(id)); } catch { return; }
    }
    let visible = false, sent = false;
    let timer: number | undefined;
    async function record() {
      if (!visible || document.hidden || sent) return;
      sent = true;
      try {
        if (views !== undefined) {
          const result = await api<{ views: number }>("stories/" + id + "/view", "POST");
          set(result.views);
        } else {
          const day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tehran" });
          const prior = localView(id);
          const count = localCount(id) + Number(prior.day !== day);
          localStorage.setItem(key(id), JSON.stringify({ count, day }));
          set(count);
        }
      } catch { /* Reading a story still works offline. */ }
    }
    function schedule() {
      clearTimeout(timer);
      if (visible && !document.hidden && !sent) timer = window.setTimeout(record, 1000);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
      schedule();
    }, { threshold: 0.5 });
    observer.observe(node.closest("article")?.querySelector("h1,h2,h3") ?? node);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [id, views]);
  return <span ref={marker} className="inline-block whitespace-nowrap">{count.toLocaleString("fa-IR")} بازدید</span>;
}

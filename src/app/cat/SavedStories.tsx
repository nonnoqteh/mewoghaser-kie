"use client";
import { useEffect, useState } from "react";
import Link from "@/components/AppLink";
import { Bookmark } from "@/components/CatIcons";
import { SAMPLE_STORIES } from "@/components/sampleStories";
import { useList } from "@/components/useList";
import { readStored } from "@/components/readStored";
import { api, connected, problem } from "@/lib/client";
import styles from "./activity.module.css";

type Item = { id: string; title: string };
const key = "mewoghaser-kie:saved";

function List({ items, remove }: { items: Item[]; remove: (id: string) => Promise<void> }) {
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  return <>
    {items.map(item => (
      <article key={item.id} className={styles.savedRow}>
        <Link href={"/stories/" + item.id}>{item.title}</Link>
        <button disabled={busy} className="cat-secondary" aria-label={"حذف از ذخیره‌ها «" + item.title + "»"}
          onClick={async () => {
            wait(true);
            warn("");
            try { await remove(item.id); }
            catch (e) { warn(problem(e)); }
            finally { wait(false); }
          }}>
          <Bookmark size={20} /> برداشتن
        </button>
      </article>
    ))}
    {error && <p role="alert">{error}</p>}
  </>;
}

function Empty() {
  return <div className={styles.empty}>
    <p>روی نشان ذخیرهٔ بالای هر داستان بزن تا اینجا ببینیش.</p>
    <Link href="/">دیدن داستان‌ها</Link>
  </div>;
}

function Remote() {
  const { items, set, controls, empty } = useList<Item>("stories?saved=true");
  if (empty) return <Empty />;
  return <>
    <List items={items} remove={async id => {
      await api("stories/" + id + "/saved", "PUT", { saved: false });
      set(old => old.filter(item => item.id !== id));
    }} />
    {controls}
  </>;
}

function Local() {
  const [ids, set] = useState<string[]>([]);
  useEffect(() => {
    function refresh() {
      try {
        const data = JSON.parse(readStored(localStorage, key) ?? "[]");
        if (Array.isArray(data)) set(data);
      } catch { set([]); }
    }
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, []);
  const items = SAMPLE_STORIES.filter(item => ids.includes(item.id));
  if (!items.length) return <Empty />;
  return <List items={items} remove={async id => {
    const next = ids.filter(value => value !== id);
    localStorage.setItem(key, JSON.stringify(next));
    set(next);
  }} />;
}

export function SavedStories() {
  return (
    <section id="saved" className={styles.panel} aria-label="داستان‌های ذخیره‌شده">
      <h2 className="flex items-center gap-2 text-lg font-bold"><Bookmark size={28} /> داستان‌های ذخیره‌شده</h2>
      {connected ? <Remote /> : <Local />}
    </section>
  );
}

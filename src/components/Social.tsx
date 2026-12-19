"use client";
import { useEffect, useState } from "react";
import type { Person } from "@/lib/api";
import { api, problem } from "@/lib/client";
import { PawPrint, ReportCat, HideCat } from "./CatIcons";
import { ReportForm } from "./ReportForm";
import Link from "./AppLink";
import { useList } from "./useList";

type Action = "follow" | "unfollow" | "block" | "unblock";
type Change = { id: string; action: Action };
const event = "mewo-connection";

export function Social({ person, post, comment, blocked = false }: {
  person: Person; post?: string; comment?: boolean; blocked?: boolean;
}) {
  const [following, follow] = useState(person.following);
  const [show, report] = useState(false);
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  useEffect(() => {
    function sync(e: Event) {
      const change = (e as CustomEvent<Change>).detail;
      if (change.id === person.id) follow(change.action === "follow");
    }
    window.addEventListener(event, sync);
    return () => window.removeEventListener(event, sync);
  }, [person.id]);
  async function act(action: Action) {
    if (busy) return;
    if (action === "block" && !confirm("«" + person.nickname + "» مسدود بشه؟ دنبال‌کردن هر دو طرف قطع می‌شه و دیگه داستان و نظر همدیگه رو نمی‌بینین.")) return;
    wait(true);
    warn("");
    try {
      await api("people/" + person.id, "PUT", { action });
      if (action === "block" || action === "unblock") {
        location.reload();
        return;
      }
      window.dispatchEvent(new CustomEvent(event, { detail: { id: person.id, action } }));
    } catch (e) { warn(problem(e)); }
    finally { wait(false); }
  }
  return <div className="my-2 text-xs font-medium">
    <div className="flex flex-wrap items-center gap-2">
      {blocked ? <button className="cat-secondary" disabled={busy} onClick={() => act("unblock")}>رفع مسدودی</button> : <>
        <button className="inline-flex items-center gap-1 rounded-xl bg-[var(--bg-soft)] px-3 py-2 text-[var(--accent-primary)]"
          disabled={busy} aria-pressed={following} onClick={() => act(following ? "unfollow" : "follow")}>
          <PawPrint size={18} />{following ? "لغو دنبال‌کردن" : person.followsMe ? "دنبال‌کردن متقابل" : "دنبال‌کردن"}
        </button>
        {person.followsMe && <small>{following ? "دوطرفه" : "دنبالت می‌کنه"}</small>}
        <details className="ms-auto">
          <summary className="cursor-pointer rounded-xl px-2 py-2 text-[var(--text-muted)]">گزینه‌های کاربر</summary>
          <small className="block"><bdi>{person.nickname}</bdi> · <bdi>#{person.id.slice(0,6)}</bdi></small>
          <div className="flex flex-wrap gap-3 py-2">
            {post && <button className="inline-flex items-center gap-1" aria-expanded={show} onClick={() => report(!show)}><ReportCat />گزارش کاربر</button>}
            <button disabled={busy} className="inline-flex items-center gap-1" onClick={() => act("block")}><HideCat />مسدود کردن</button>
          </div>
        </details>
      </>}
    </div>
    {show && post && <ReportForm id={post} comment={comment} account />}
    {error && <p role="alert">{error}</p>}
  </div>;
}

const lists = [["followers","دنبال‌کننده‌ها"],["following","دنبال‌شده‌ها"],["blocked","مسدودشده‌ها"]] as const;
export function Connections() {
  const [list, choose] = useState("followers");
  const [open, toggle] = useState(false);
  return <details className="my-4 rounded-3xl border border-[var(--border-warm)] bg-[var(--bg-card)] p-4" onToggle={e => toggle(e.currentTarget.open)}>
    <summary className="cursor-pointer font-bold">دوستان و کاربران مسدودشده</summary>
    <div className="my-3 flex flex-wrap gap-2">
      {lists.map(([value,name]) => <button key={value} className="rounded-xl p-2 text-sm aria-pressed:bg-[var(--bg-soft)] aria-pressed:text-[var(--accent-primary)]" aria-pressed={list === value} onClick={() => choose(value)}>{name}</button>)}
    </div>
    {open && <People key={list} list={list} />}
  </details>;
}
function People({list}: {list:string}) {
  const { items, set, controls } = useList<Person>("me/people?list=" + list);
  useEffect(() => {
    function sync(e: Event) {
      const change = (e as CustomEvent<Change>).detail;
      if (list === "following" && change.action === "unfollow")
        set(old => old.filter(p => p.id !== change.id));
    }
    window.addEventListener(event, sync);
    return () => window.removeEventListener(event, sync);
  }, [list,set]);
  return <>{items.map(person => <div key={person.id} className="border-t border-[var(--border-warm)] pt-3">
    {list === "blocked" ? <bdi>{person.nickname}</bdi> :
      <Link className="font-bold underline" href={"/people?user=" + person.id}><bdi>{person.nickname}</bdi></Link>} <small>#{person.id.slice(0,6)}</small>
    <Social person={person} blocked={list === "blocked"} />
  </div>)}{controls}</>;
}

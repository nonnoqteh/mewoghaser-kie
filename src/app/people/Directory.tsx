"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Member, PublicWriting } from "@/lib/api";
import { connected } from "@/lib/client";
import Link from "@/components/AppLink";
import { PixelCat } from "@/components/PixelCat";
import { ArrowRight, MessageCircle, PawPrint, PenLine, ShieldCheck } from "@/components/CatIcons";
import { Social } from "@/components/Social";
import { useList } from "@/components/useList";

const panel = "rounded-3xl bg-[var(--bg-card)] border border-[var(--border-warm)] p-4 sm:p-6";
const searchPath = (q: string) => q ? "/people?q=" + encodeURIComponent(q) : "/people";

export function Directory() {
  const params = useSearchParams();
  if (!connected) return <p>جست‌وجوی کاربران در <a className="underline" href="https://mewoghaser-kie.nonnoqteh.ir/people">سایت اصلی</a> فعاله.</p>;
  const id = params.get("user");
  const q = params.get("q")?.slice(0,64) ?? "";
  if (id && /^[a-f0-9-]{36}$/i.test(id)) return <>
    <Link className="cat-secondary mb-4" href={searchPath(q)}><ArrowRight />{q ? "برگشت به نتایج" : "جست‌وجوی پیشی‌ها"}</Link>
    <Profile key={id} id={id} />
  </>;
  return <Search key={q} initial={q} />;
}

function Search({initial}: {initial: string}) {
  const [input, type] = useState(initial);
  const [term, find] = useState(initial);
  return <div className="grid gap-4">
    <section className={panel}>
      <h1 className="mb-3 flex items-center gap-2 text-lg font-bold"><PawPrint />جست‌وجوی پیشی‌ها</h1>
      <form className="flex items-center gap-2" role="search" onSubmit={e => {
        e.preventDefault();
        const q = input.trim();
        history.replaceState(null, "", searchPath(q));
        find(q);
      }}>
        <input className="story-search min-w-0 flex-1" type="search" autoComplete="off" maxLength={64}
          aria-label="نام مستعار یا شناسه" placeholder="نام مستعار یا #شناسه" value={input}
          onChange={e => type(e.target.value)} />
        <button className="cat-secondary shrink-0" disabled={!/[\p{L}\p{N}]/u.test(input)}>جست‌وجو</button>
      </form>
      <p className="mt-2 text-xs leading-6 text-[var(--text-muted)]">بخشی از نام پیشی یا شناسهٔ شش‌کاراکتری کنار اسمش رو با # وارد کن.</p>
    </section>
    {term && <Results key={term} q={term} />}
  </div>;
}

function Results({q}: {q:string}) {
  const {items, controls, empty} = useList<Member>("people?q=" + encodeURIComponent(q));
  if (empty) return <p role="status">پیشی‌ای با این مشخصات پیدا نشد.</p>;
  return <>
    {items.map(person => <Link key={person.id} href={searchPath(q) + "&user=" + person.id}
      className={panel + " flex items-center gap-3 hover:border-[var(--accent-primary)]"}>
      <PixelCat seed={person.id} happy={person.following} />
      <div className="min-w-0 grow">
        <bdi className="block font-bold [overflow-wrap:anywhere]">{person.nickname}</bdi>
        <bdi dir="ltr" className="text-xs text-[var(--text-muted)]">#{person.id.slice(0,6)}</bdi>
      </div>
      <span className="text-xs text-[var(--accent-primary)]">{person.locked ? "قفل شده" : "دیدن پروفایل"}</span>
    </Link>)}
    {controls}
  </>;
}

function Profile({id}: {id:string}) {
  const {items, controls} = useList<Member>("people/" + id, true);
  const [comments, select] = useState(false);
  const person = items[0];
  if (!person) return controls;
  return <div className="grid gap-4">
    <section className={panel}>
      <div className="flex items-center gap-3">
        <PixelCat seed={id} size={64} happy={person.following} />
        <div>
          <h1 className="text-xl font-bold [overflow-wrap:anywhere]"><bdi>{person.nickname}</bdi></h1>
          <bdi dir="ltr" className="text-sm text-[var(--text-muted)]">#{id.slice(0,6)}</bdi>
        </div>
      </div>
      <Social person={person} />
    </section>
    {person.locked ? <div className={panel + " text-center"}>
      <ShieldCheck className="mx-auto mb-2" size={44} />
      <h2 className="font-bold">این پروفایل قفله</h2>
      <p className="mt-2 text-sm">فقط صاحب این پیشی می‌تونه فهرست نوشته‌هاش رو ببینه.</p>
    </div> : <>
      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-[var(--bg-soft)] p-1.5">
        {(["داستان‌ها","نظرها و پاسخ‌ها"] as const).map((text,index) =>
          <button key={text} onClick={() => select(!!index)} aria-pressed={comments === !!index}
            className="flex items-center justify-center gap-1 rounded-xl py-3 text-sm font-bold aria-pressed:bg-[var(--bg-card)] aria-pressed:text-[var(--accent-primary)]">
            {index ? <MessageCircle /> : <PenLine />}{text}
          </button>)}
      </div>
      <Writings key={String(comments)} id={id} comments={comments} />
    </>}
  </div>;
}

function Writings({id,comments}: {id:string;comments:boolean}) {
  const {items, controls, empty} = useList<PublicWriting>("people/" + id + "/writings?kind=" + (comments ? "comments" : "stories"));
  if (empty) return <p className="text-center text-sm">هنوز {comments ? "نظری" : "داستانی"} برای نمایش نیست.</p>;
  return <>
    {items.map(item => <article key={item.id} className={panel + " min-w-0 [overflow-wrap:anywhere]"}>
      <small className="text-[var(--text-muted)]">{comments && (item.reply ? "پاسخ · " : "نظر · ")}{new Date(item.createdAt).toLocaleDateString("fa-IR")}</small>
      <h2 className="my-2 font-bold">{item.title}</h2>
      <p className="whitespace-pre-wrap text-sm leading-7">{item.text}</p>
      <Link className="mt-3 inline-block text-sm font-bold text-[var(--accent-primary)]" href={"/stories/" + item.storyId + (comments ? "#discussion" : "")}>
        {comments ? "دیدن گفت‌وگو" : "خواندن داستان"}
      </Link>
    </article>)}
    {controls}
  </>;
}

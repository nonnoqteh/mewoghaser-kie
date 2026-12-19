import { InviteButton } from "@/components/Invitation";
import { StoryFeed } from "@/components/StoryFeed";
import Link from "@/components/AppLink";
import { PenLine } from "@/components/CatIcons";

import { publicPage } from "@/lib/publicPage";
export const metadata = publicPage("/", "میوقصر کیه | داستان و رأی‌گیری", "داستان‌های عاشقانه رو بخون، رأی بده و ماجرای خودت رو با اسم مستعار تعریف کن.");

export default function HomePage() {
  return (
    <>
      <section className="sunset">
        <h1>
          <span>میوقصر کیه؟</span>
        </h1>
        <p>داستانت رو بنویس و ببین بقیه چی فکر می‌کنن.</p>
        <Link href="/submit">
          <PenLine size={26} />
          نوشتن داستان
        </Link>
      </section>
      <div className="my-5 flex flex-wrap items-center gap-2 text-base sm:text-lg font-bold">
        <span className="pixel-heart" />
        تازه‌ترین داستان‌ها
        <span className="h-px grow bg-[var(--border-warm)]" />
        <InviteButton />
      </div>
      <StoryFeed />
    </>
  );
}

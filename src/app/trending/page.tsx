import { StoryFeed } from "@/components/StoryFeed";
import { Flame } from "@/components/CatIcons";

import { publicPage } from "@/lib/publicPage";
export const metadata = publicPage("/trending", "داغ‌ترین داستان‌ها | میوقصر کیه", "داستان‌های عاشقانه با بیشترین بازدید، نظر یا لایک رو بخون و نظر خودت رو بگو.");

export default function TrendingPage() {
  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[var(--bg-soft)] text-[var(--accent-primary)]">
          <Flame size={26} />
        </span>
        <div>
          <h1 className="text-base font-bold sm:text-lg">داغ‌ترین داستان‌ها</h1>

        </div>
      </div>

      <StoryFeed trending />
    </div>
  );
}

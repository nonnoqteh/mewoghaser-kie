import Link from "@/components/AppLink";
import { ArrowRight, PenLine } from "@/components/CatIcons";
import { StoryForm } from "./StoryForm";

import { publicPage } from "@/lib/publicPage";
export const metadata = publicPage("/submit", "نوشتن داستان | میوقصر کیه", "داستانت رو با نام پیشی‌ت تعریف کن و ببین بقیه چی فکر می‌کنن.");

export default function SubmitPage() {
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-3xl border border-[var(--border-warm)] bg-[var(--bg-card)] p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[var(--bg-soft)] text-[var(--accent-primary)]">
              <PenLine size={26} />
            </span>
            <h1 className="text-base font-bold sm:text-lg">نوشتن داستان</h1>
          </div>

          <Link
            href="/"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-main)]"
          >
            بازگشت
            <ArrowRight size={26} />
          </Link>
        </div>

        <StoryForm />
      </div>
    </div>
  );
}

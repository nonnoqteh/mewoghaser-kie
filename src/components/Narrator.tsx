"use client";
import { useState } from "react";
import { narrators, type Narrator } from "@/lib/stories";
import { VoteCat } from "./CatReaction";

const options = {
  GIRL: "من دختر داستانم",
  BOY: "من پسر داستانم",
  OBSERVER: "فقط روایتگرم",
};

export function NarratorField() {
  const [selected, select] = useState<Narrator>();
  return (
    <fieldset className="min-w-0 text-sm">
      <legend className="mb-2 font-bold">تو کدوم شخصیت داستانی؟ (الزامی)</legend>
      <div className="grid grid-cols-3 gap-2">
        {narrators.map(role => (
          <label key={role} className="cursor-pointer">
            <input type="radio" name="narrator" required className="peer sr-only"
              value={role} onChange={() => select(role)} />
            <span className="flex h-full flex-col items-center gap-1 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-page)] px-1 py-2 text-center text-xs font-bold peer-checked:border-[var(--accent-primary)] peer-checked:bg-[var(--bg-soft)] peer-checked:text-[var(--accent-primary)] peer-checked:ring-1 peer-focus-visible:ring-2 sm:text-sm">
              <VoteCat mood={role === "OBSERVER" ? "NO_OPINION" : role} />
              {options[role]}
            </span>
          </label>
        ))}
      </div>
      <p className="mt-2 text-xs font-normal leading-6 text-[var(--text-muted)]">
        این نقش فقط کنار همین داستان دیده می‌شه، حتی اگه ناشناس بنویسی. بعد از ثبت قابل تغییر نیست.
      </p>
      {selected === "OBSERVER" && (
        <p role="status" className="text-sm leading-7">
          به‌جای اسم واقعی، توی متن از «دختر» و «پسر» استفاده کن تا معلوم باشه هر کدوم چی گفتن یا چه کاری کردن.
        </p>
      )}
    </fieldset>
  );
}

export function CompleteNarrator({ save }: { save: (role: Narrator) => void }) {
  return (
    <details className="my-3 rounded-2xl bg-[var(--bg-soft)] p-3 text-sm">
      <summary className="cursor-pointer font-bold">نقش خودت رو در این داستان مشخص کن</summary>
      <form className="mt-3" onSubmit={event => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get("narrator");
        const role = narrators.find(item => item === value);
        if (role) save(role);
      }}>
        <NarratorField />
        <button className="cat-secondary mt-2" type="submit">ثبت نقش راوی</button>
      </form>
    </details>
  );
}

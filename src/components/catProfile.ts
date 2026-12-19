"use client";
import { outfits } from "@/lib/rewards";
import { limits } from "@/lib/stories";
import { readStored } from "./readStored";
import { api, connected } from "@/lib/client";
import type { Profile } from "@/lib/api";
import { createContext, useContext, useEffect, useState } from "react";
export const coats = [
  ["نارنجی", "#ffb55e", "#cc6634"],
  ["سفید", "#fffaf0", "#e7cdbb"],
  ["مشکی", "#494354", "#282332"],
  ["خاکستری", "#b6b3c5", "#716c84"],
  ["سه‌رنگ", "#fff1d2", "#ed8e44"],
  ["راه‌راه", "#e6bb96", "#7a4846"],
] as const;
export const extras = ["پاپیون", "عینک", "تاج", "کلاه"] as const;
export type CatProfile = {
  profileId?: string;
  name: string;
  coat: number;
  extras: string[];
  avatar: boolean;
  acceptedRules?: boolean;
  locked?: boolean;
};
export const initialCat: CatProfile = {
  name: "",
  coat: 0,
  extras: [],
  avatar: false,
};
const key = "mewoghaser-kie:cat";
export const CatContext = createContext(initialCat);
export function useCat() {
  const remote = useContext(CatContext);
  const [cat, setCat] = useState(initialCat);
  useEffect(() => {
    if (connected) return;
    function read() {
      try {
        const value = JSON.parse(readStored(localStorage, key) ?? "null");
        if (!value) {
          setCat(initialCat);
          return;
        }
        if (
          typeof value.name === "string" &&
          Number.isInteger(value.coat) &&
          coats[value.coat] &&
          Array.isArray(value.extras)
        )
          setCat({
            profileId:
              typeof value.profileId === "string" ? value.profileId : undefined,
            name: value.name.slice(0, limits.nickname),
            coat: value.coat,
            extras: [...extras, ...outfits].filter((x) =>
              value.extras.includes(x),
            ),
            avatar: value.avatar === true,
            acceptedRules: value.acceptedRules === true,
          });
      } catch {
        /* Defaults remain usable when storage is disabled. */
      }
    }
    read();
    window.addEventListener("pageshow", read);
    window.addEventListener("storage", read);
    window.addEventListener(key, read);
    return () => {
      window.removeEventListener("pageshow", read);
      window.removeEventListener("storage", read);
      window.removeEventListener(key, read);
    };
  }, []);
  return connected ? remote : cat;
}
export async function saveCat(cat: CatProfile) {
  if (!cat.acceptedRules || !cat.name.trim()) throw new Error("پروفایل رو تکمیل کن.");
  if (connected) {
    const profile = await api<Profile>("me/profile", "PUT", {
      nickname: cat.name,
      extras: cat.extras,
      coat: cat.coat,
      avatar: cat.avatar,
      acceptedRules: cat.acceptedRules,
      locked: cat.locked ?? false,
    });
    window.dispatchEvent(new CustomEvent("profile-saved", { detail: profile }));
    return;
  }
  const profileId = cat.profileId ?? crypto.randomUUID();
  localStorage.setItem(key, JSON.stringify({ ...cat, profileId }));
  window.dispatchEvent(new Event(key));
}

// A guest post must not acquire an identity when a profile is created later.
export function authorName(
  cat: CatProfile,
  profileId?: string,
  fallback?: string,
) {
  const name = profileId && profileId === cat.profileId ? cat.name : fallback;
  return name?.trim() || "پیشی";
}

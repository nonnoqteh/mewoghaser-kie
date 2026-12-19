"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useCat } from "./catProfile";
import { connected } from "@/lib/client";
import { AppShell } from "./AppShell";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const destination = "mewoghaser-kie:return";

export function FirstVisit({ children }: { children: ReactNode }) {
  const cat = useCat();
  const pathname = usePathname();
  const [ready, setReady] = useState(connected);
  const complete = !!(cat.profileId && cat.name.trim() && cat.acceptedRules);
  const onProfile = pathname.replace(/\/$/, "") === "/cat";
  useEffect(() => setReady(true), []);
  useEffect(() => {
    if (!ready || complete || onProfile) return;
    try {
      sessionStorage.setItem(destination, location.pathname + location.search + location.hash);
    } catch { /* Continue to registration even when storage is disabled. */ }
    location.replace(base + (base ? "/cat/" : "/cat"));
  }, [ready, complete, onProfile, pathname]);
  if (!ready || (!complete && !onProfile))
    return <p role="status" className="p-8 text-center">در حال آماده‌سازی پیشی…</p>;
  if (!complete)
    return <main className="mx-auto max-w-[896px] px-4 py-6">{children}</main>;
  return <AppShell>{children}</AppShell>;
}

export function welcomeDestination() {
  try {
    const path = sessionStorage.getItem(destination);
    if (!path) return null;
    const url = new URL(path, location.origin);
    if (url.origin === location.origin && url.pathname.startsWith(base + "/"))
      return url.href;
  } catch {
    // A regular profile visit needs no return URL.
  }
  return null;
}

export function clearWelcomeDestination() {
  try {
    sessionStorage.removeItem(destination);
  } catch {
    /* Storage is optional. */
  }
}

"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { readStored } from "./readStored";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const seen = "mewoghaser-kie:welcomed";
const destination = "mewoghaser-kie:return";

export function FirstVisit() {
  const pathname = usePathname();
  const redirecting = useRef(false);
  useEffect(() => {
    if (redirecting.current) return;
    const route = pathname.replace(/\/$/, "");
    if (
      !/^(?:|\/submit|\/trending|\/cat)$/.test(route)
    )
      return;
    try {
      if (
        localStorage.getItem(seen) ||
        readStored(localStorage, "mewoghaser-kie:cat")
      ) {
        if (route !== "/cat") sessionStorage.removeItem(destination);
        return;
      }
      // Mark the first visit before leaving, so Back and guest navigation never loop.
      const target =
        route === "/cat"
          ? base + "/"
          : location.pathname + location.search + location.hash;
      sessionStorage.setItem(destination, target);
      localStorage.setItem(seen, "1");
      if (route !== "/cat") {
        redirecting.current = true;
        location.replace(base + "/cat/");
      }
    } catch {
      // Keep the requested page accessible when browser storage is unavailable.
    }
  }, [pathname]);
  return null;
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

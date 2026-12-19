import { useEffect, useState } from "react";
import { api, problem } from "@/lib/client";
import type { Page } from "@/lib/api";
export function useList<T extends { id: string }>(
  path: string,
  single = false,
) {
  const [items, set] = useState<T[]>([]);
  const [cursor, more] = useState<string | null>(null);
  const [busy, wait] = useState(true);
  const [error, warn] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    wait(true);
    warn("");
    set([]);
    more(null);
    const request = single
      ? api<T>(path, "GET", undefined, undefined, controller.signal).then((item) => ({ items: [item], nextCursor: null }))
      : api<Page<T>>(path, "GET", undefined, undefined, controller.signal);
    request
      .then((page) => {
        if (active) {
          set(page.items);
          more(page.nextCursor);
        }
      })
      .catch((e) => {
        if (active) warn(problem(e));
      })
      .finally(() => {
        if (active) wait(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [path, single, attempt]);
  async function next() {
    if (!cursor) {
      retry((n) => n + 1);
      return;
    }
    wait(true);
    warn("");
    try {
      const page = await api<Page<T>>(
        path +
          (path.includes("?") ? "&" : "?") +
          "cursor=" +
          encodeURIComponent(cursor),
      );
      set((old) => [
        ...old,
        ...page.items.filter((v) => !old.some((o) => o.id === v.id)),
      ]);
      more(page.nextCursor);
    } catch (e) {
      warn(problem(e));
    } finally {
      wait(false);
    }
  }
  const controls = (
    <div role="status" className="text-center text-sm">
      {busy ? (
        "در حال دریافت…"
      ) : (
        <>
          {error}
          {(cursor || error) && (
            <button className="cat-secondary" onClick={next}>
              {error ? "تلاش دوباره" : "نمایش بیشتر"}
            </button>
          )}
          {!error && !items.length && "هنوز چیزی اینجا نیست."}
        </>
      )}
    </div>
  );
  return { items, set, controls, empty: !busy && !error && !cursor && !items.length };
}

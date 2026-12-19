"use client";

import { useEffect } from "react";
import { api, connected } from "@/lib/client";
import { Inbox } from "./Inbox";
import { Companion } from "./Companion";
import { PixelCat } from "./PixelCat";
import Link from "@/components/AppLink";
import { usePathname } from "next/navigation";
import {
  PawPrint,
  SupportCat,
  Flame,
  Home,
  Moon,
  PenLine,
  Sun,
} from "@/components/CatIcons";
import type { ReactNode } from "react";
import { useTheme } from "./ThemeProvider";

const NAV_ITEMS = [
  { href: "/", label: "داستان‌ها", icon: Home },
  { href: "/submit", label: "نوشتن داستان", icon: PenLine, primary: true },
  { href: "/trending", label: "داغ‌ترین‌ها", icon: Flame },
  { href: "/cat", label: "پیشی من", icon: PawPrint },
  { href: "/support", label: "پشتیبانی", icon: SupportCat },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { theme, toggleTheme } = useTheme();
  const pathname = usePathname().replace(/\/$/, "") || "/";
  useEffect(() => {
    if (!connected) return;
    const count = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", count);
      void api("visit", "POST").catch(() => undefined);
    };
    const timer = setTimeout(() => {
      document.addEventListener("visibilitychange", count);
      count();
    }, 200);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", count);
    };
  }, [pathname]);
  return (
    <>
      <header className="topbar">
        <div className="header-row">
          <Link
            href="/"
            className="header-brand"
          >
            <PixelCat happy size={40} />
            میوقصر کیه
          </Link>
          <nav className="navigation" aria-label="منوی اصلی">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                aria-current={pathname === href ? "page" : undefined}
              >
                <Icon size={28} />
                {label}
              </Link>
            ))}
          </nav>
          <div className="header-tools">
            <Inbox />
            <Companion />
            <button
              onClick={toggleTheme}
              aria-label={theme === "light" ? "حالت تاریک" : "حالت روشن"}
            >
              {theme === "light" ? <Moon size={28} /> : <Sun size={28} />}
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[896px] px-4 pt-5 pb-28 sm:pt-8">
        {children}
      </main>
    </>
  );
}

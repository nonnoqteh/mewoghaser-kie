import { Suspense } from "react";
import { publicPage } from "@/lib/publicPage";
import { Directory } from "./Directory";

export const metadata = publicPage(null, "جست‌وجوی پیشی‌ها | میوقصر کیه", "پیشی‌ها رو پیدا کن و داستان‌هاشون رو بخون.");

export default function PeoplePage() {
  return <Suspense fallback={<p>در حال دریافت…</p>}><Directory /></Suspense>;
}

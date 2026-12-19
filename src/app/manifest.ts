export const dynamic = "force-static";
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "میوقصر کیه",
    short_name: "میوقصر کیه",
    description:
      "روایت داستان‌های عاشقانه و شکست‌های عشقی و قضاوت جمعی با نام مستعار",
    start_url: (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/",
    display: "standalone",
    orientation: "portrait",
    dir: "rtl",
    lang: "fa",
    background_color: "#FFF7EC",
    theme_color: "#BD364E",
    icons: [
      {
        src: (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}

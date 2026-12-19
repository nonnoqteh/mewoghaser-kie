"use client";
import { useEffect, useRef, useState } from "react";
import { Share2, X } from "./CatIcons";
import styles from "./StoryPoster.module.css";

type PosterData = {
  title: string;
  body: string;
  tag: string;
  narrator?: string;
  id: string;
  results: { label: string; percent: number }[];
};
function storyLink(id: string) {
  return new URL(
    (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/stories/" + id + "/",
    location.origin,
  ).href;
}
async function paint(
  canvas: HTMLCanvasElement,
  data: PosterData,
  show: boolean,
) {
  const sky = new Image();
  sky.src = (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/sunset.png";
  await Promise.all([sky.decode(), document.fonts.ready]);
  const ctx = canvas.getContext("2d")!;
  const font = getComputedStyle(document.body).fontFamily;
  ctx.direction = "rtl";
  ctx.textAlign = "right";
  ctx.imageSmoothingEnabled = false;
  const ink = "#432135",
    red = "#b33856";
  function panel(
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    r = 0,
  ) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  }
  function text(
    value: string,
    x: number,
    y: number,
    size: number,
    color = ink,
    weight = 700,
  ) {
    ctx.fillStyle = color;
    ctx.font = weight + " " + size + "px " + font;
    ctx.fillText(value, x, y);
  }
  function paragraph(
    value: string,
    y: number,
    size: number,
    max: number,
    weight: number,
  ) {
    ctx.font = weight + " " + size + "px " + font;
    const lines: string[] = [];
    let current = "";
    for (const word of value.trim().split(/\s+/)) {
      const trial = (current + " " + word).trim();
      if (ctx.measureText(trial).width <= 820) {
        current = trial;
        continue;
      }
      if (current) lines.push(current);
      current = "";
      for (const ch of word) {
        if (ctx.measureText(current + ch).width > 820) {
          lines.push(current);
          current = "";
        }
        current += ch;
      }
      if (lines.length > max) break;
    }
    if (current) lines.push(current);
    if (lines.length > max) {
      const last = lines[max - 1];
      const split = last.lastIndexOf(" ");
      lines[max - 1] =
        (split > 0
          ? last.slice(0, split)
          : Array.from(last).slice(0, -3).join("")) + "…";
    }
    lines
      .slice(0, max)
      .forEach((line, i) =>
        text(line, 950, y + i * size * 1.52, size, ink, weight),
      );
    return y + Math.min(lines.length, max) * size * 1.52;
  }
  panel(0, 0, 1080, 1920, "#ffdfc5");
  ctx.drawImage(sky, 0, 0, 170, 88, 0, 0, 1080, 560);
  panel(60, 480, 960, 1260, "#df967f", 54);
  panel(60, 468, 960, 1260, "#fffaf1", 54);
  text("میوقصر کیه", 950, 568, 58, red);
  ctx.textAlign = "left";
  text(data.tag, 130, 562, 36, "#805964", 500);
  ctx.textAlign = "right";
  panel(130, 603, 820, 3, "#f1d6c6");
  if (data.narrator) text(data.narrator, 950, 661, 32, red);
  const end = paragraph(data.title, data.narrator ? 740 : 696, 54, 3, 700);
  const bodySize = show ? 35 : 43;
  const maxLines =
    1 + Math.floor(((show ? 1085 : 1590) - end - 10) / (bodySize * 1.52));
  paragraph(data.body, end + 10, bodySize, maxLines, 400);
  if (show) {
    text("نتیجهٔ رأی‌گیری نمونه", 950, 1150, 40, red);
    const colors = ["#e66a82", "#9781dc", "#46b59c", "#ebaa43", "#a097ac"];
    data.results.forEach(({ label, percent }, i) => {
      const y = 1225 + i * 94;
      text(label, 950, y, 34);
      ctx.textAlign = "left";
      text(percent.toLocaleString("fa-IR") + "٪", 130, y, 34);
      ctx.textAlign = "right";
      panel(130, y + 18, 820, 16, "#f2e4dd", 8);
      if (percent)
        panel(950 - 8.2 * percent, y + 18, 8.2 * percent, 16, colors[i], 8);
    });
  }
  ctx.textAlign = "center";
  text("به نظرت حق با کیه؟", 540, 1680, 44, red);
  ctx.direction = "ltr";
  text(storyLink(data.id).replace(/^https?:\/\//, ""), 540, 1825, 27, ink);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("PNG"))),
      "image/png",
    ),
  );
}
export function StoryPoster({ data }: { data: PosterData }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [open, setOpen] = useState(false);
  const [show, setShow] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [href, setHref] = useState("");
  const [message, setMessage] = useState("");
  const [manual, setManual] = useState("");
  const payload = JSON.stringify(data);
  useEffect(() => {
    if (!open || !canvas.current) return;
    let active = true;
    let url = "";
    setFile(null);
    setHref("");
    setMessage("");
    const buffer = document.createElement("canvas");
    buffer.width = 1080;
    buffer.height = 1920;
    paint(buffer, JSON.parse(payload), show)
      .then((blob) => {
        if (!active || !canvas.current) return;
        canvas.current.getContext("2d")!.drawImage(buffer, 0, 0);
        const png = new File([blob], "mewoghaser-kie-" + data.id + ".png", {
          type: "image/png",
        });
        setFile(png);
        url = URL.createObjectURL(png);
        setHref(url);
      })
      .catch(() => {
        if (active)
          setMessage("تصویر ساخته نشد. لینک داستان رو می‌تونی کپی کنی.");
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [open, show, payload, data.id]);
  async function copy() {
    const url = storyLink(data.id);
    try {
      await navigator.clipboard.writeText(url);
      setMessage("لینک داستان کپی شد.");
    } catch {
      setManual(url);
    }
  }
  async function share(asLink: boolean) {
    if (!file) return;
    try {
      await navigator.share(
        asLink
          ? { title: data.title, url: storyLink(data.id) }
          : { files: [file] },
      );
    } catch (e) {
      if (!(e instanceof Error && e.name === "AbortError"))
        setMessage("اشتراک‌گذاری ممکن نشد. تصویر رو دانلود کن.");
    }
  }
  return (
    <>
      <button
        aria-label="اشتراک‌گذاری"
        onClick={() => {
          setOpen(true);
          setManual("");
          setShow(false);
          dialog.current?.showModal();
        }}
      >
        <Share2 size={26} />
      </button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-label="کارت استوری"
        onClose={() => {
          setOpen(false);
          setHref("");
          setFile(null);
        }}
      >
        <div className="flex items-center justify-between mb-3">
          <strong>کارت استوری</strong>
          <button aria-label="بستن" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        {open && (
          <canvas
            width={1080}
            height={1920}
            ref={canvas}
            aria-label="پیش‌نمایش کارت داستان"
          />
        )}
        <label className="flex items-center gap-2 text-sm my-3">
          <input
            type="checkbox"
            disabled={!data.results.length}
            checked={show}
            onChange={(e) => {
              setHref("");
              setFile(null);
              setShow(e.target.checked);
            }}
          />
          {data.results.length
            ? "نمایش نتیجهٔ رأی‌گیری نمونه"
            : "برای نمایش نتیجه، اول رأی بده"}
        </label>
        <div className={styles.tools}>
          {href && (
            <a href={href} download={file?.name}>
              دانلود تصویر
            </a>
          )}
          {file && navigator.canShare?.({ files: [file] }) && (
            <button onClick={() => share(false)}>ارسال تصویر</button>
          )}
          {file && typeof navigator.share === "function" && (
            <button onClick={() => share(true)}>ارسال لینک</button>
          )}
          <button onClick={copy}>کپی لینک</button>
        </div>
        {manual && (
          <input
            dir="ltr"
            readOnly
            value={manual}
            aria-label="لینک داستان"
            onFocus={(e) => e.target.select()}
            className="w-full"
          />
        )}
        <p role="status" className="text-sm">
          {message}
        </p>
      </dialog>
    </>
  );
}

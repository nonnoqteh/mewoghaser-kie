export const categories = [
  "رابطه فعلی",
  "شکست عشقی",
  "کراش",
  "دوراهی رابطه",
  "دوستی",
  "خانواده",
  "ازدواج",
  "نامزدی",
  "خیانت",
  "جدایی",
  "رابطه از راه دور",
  "حسادت",
  "اعتماد",
  "محل کار",
  "دانشگاه",
  "فضای مجازی",
] as const;
export type Category = (typeof categories)[number];
export const limits = {
  title: 100,
  body: 5000,
  comment: 600,
  nickname: 20,
} as const;

export const VERDICT_OPTIONS = [
  { key: "GIRL", label: "میوقصر دختره" },
  { key: "BOY", label: "میوقصر پسره" },
  { key: "BOTH", label: "میوقصر هردوشونن" },
  { key: "NOT_ENOUGH_INFO", label: "اطلاعات کافی نیست" },
  { key: "NO_OPINION", label: "نظر ندم" },
] as const;
export type VerdictKey = (typeof VERDICT_OPTIONS)[number]["key"];
export type Votes = Record<VerdictKey, number>;

export const narrators = ["GIRL", "BOY", "OBSERVER"] as const;
export type Narrator = (typeof narrators)[number];
export const narratorLabels = {
  GIRL: "راوی دختر داستانه",
  BOY: "راوی پسر داستانه",
  OBSERVER: "راوی فقط داستان رو نقل می‌کنه",
};

export type StoryInput = {
  narrator: Narrator;
  title: string;
  body: string;
  category: Category;
  tags: string[];
  nickname?: string;
};

export function storyInput(
  data: FormData,
  title: string,
  body: string,
  nickname?: string,
): StoryInput | null {
  const narrator = narrators.find((role) => role === data.get("narrator"));
  const category = categories.find((c) => c === data.get("category"));
  title = title.trim();
  body = body.trim();
  if (
    !narrator ||
    !category ||
    !title ||
    !body ||
    title.length > limits.title ||
    body.length > limits.body
  )
    return null;
  const tags = String(data.get("tags") ?? "")
    .split(/[,،]/)
    .map((t) => t.trim())
    .filter(Boolean);
  return {
    narrator,
    title,
    body,
    category,
    tags: [...new Set(tags)],
    nickname: nickname?.trim() || undefined,
  };
}

export function voteTotal(votes: Votes) {
  return VERDICT_OPTIONS.reduce((sum, { key }) => sum + votes[key], 0);
}

// Preview counts exclude the current visitor. Server totals must not be incremented again.
export function previewPoll(initial: Votes, selected: VerdictKey | null, narrator?: Narrator | null) {
  const votes = { ...initial };
  if (selected) votes[selected]++;
  const total = voteTotal(votes);
  const best = Math.max(...Object.values(votes));
  const results = VERDICT_OPTIONS.map(({ key, label }) => ({
    key,
    label: (narrator === "GIRL" || narrator === "BOY") && (key === "GIRL" || key === "BOY")
      ? label + (key === narrator ? " (راوی)" : " (طرف مقابل)")
      : label,
    leading: total > 0 && votes[key] === best,
    percent: total ? Math.round((100 * votes[key]) / total) : 0,
  }));
  return { total, results };
}

import { searchable } from "../src/lib/discovery.ts";
import { isOutfit, outfits } from "../src/lib/rewards.ts";
import { z } from "zod";
import { narrators, categories, limits, VERDICT_OPTIONS } from "../src/lib/stories.ts";

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export function missing(): never {
  throw new ApiError(404, "NOT_FOUND", "نوشته یا گزارش در دسترس نیست.");
}
export function invalid(): never {
  throw new ApiError(422, "INVALID_INPUT", "اطلاعات واردشده معتبر نیست.");
}

const plain = (max: number) =>
  z
    .string()
    .trim()
    .refine((s) => s.length <= max && s.isWellFormed() && !s.includes("\0"));
const required = (max: number) => plain(max).refine((s) => s.length > 0);
const unique = (values: string[]) => new Set(values).size === values.length;
const extras = z
  .array(z.enum(["پاپیون", "عینک", "تاج", "کلاه", ...outfits]))
  .max(4)
  .refine((items) => items.filter(isOutfit).length <= 1)
  .refine(unique)
  .refine((a) => !(a.includes("تاج") && a.includes("کلاه")));
export const profile = z.strictObject({
  acceptedRules: z.literal(true),
  locked: z.boolean().optional(),
  nickname: required(limits.nickname).refine(name => /[\p{L}\p{N}]/u.test(name)),
  coat: z.number().int().min(0).max(5),
  extras,
  avatar: z.boolean(),
});
export const role = z.strictObject({ narrator: z.enum(narrators) });
export const story = z.strictObject({
  ...role.shape,
  title: required(limits.title),
  body: required(limits.body),
  category: z.enum(categories),
  tags: z.array(required(32)).max(10).refine(unique),
  nickname: plain(limits.nickname).optional(),
});
export const comment = z.strictObject({
  text: required(limits.comment),
  parentId: z.uuid().nullable(),
});
export const vote = z.strictObject({
  choice: z.enum(VERDICT_OPTIONS.map((o) => o.key)),
});
export const reaction = z.strictObject({
  reaction: z.enum(["like", "dislike"]).nullable(),
});
export const bookmark = z.strictObject({ saved: z.boolean() });
export const report = z.strictObject({
  targetType: z.enum(["story", "comment"]),
  targetId: z.uuid(),
  account: z.boolean().default(false),
  reason: z.enum(["privacy", "harassment", "spam", "other"]),
});
export const resolution = z.strictObject({
  decision: z.enum(["hide", "dismiss"]),
});
export const path = z.strictObject({ id: z.uuid() });
const pagination = {
  limit: z
    .string()
    .regex(/^[1-9]\d?$/)
    .transform(Number)
    .pipe(z.number().max(50))
    .default(20),
  cursor: z.string().min(1).max(512).optional(),
};
export const page = z.strictObject(pagination);
export const feed = page.extend({
  q: required(80)
    .transform(searchable)
    .refine((term) => Array.from(term).length >= 2 && term.length <= 160)
    .optional(),
  scope: z.enum(["mine", "liked", "voted", "mutual"]).optional(),
  sort: z.enum(["latest", "trending", "views", "likes"]).default("latest"),
  category: z.enum(categories).optional(),
  saved: z.enum(["true", "false"]).optional(),
});
export const discussion = page.extend({
  sort: z.enum(["latest", "oldest", "popular", "discussed"]).default("latest"),
});

export const reviewPage = page.extend({ q: plain(100).default("") });
export const restriction = z.discriminatedUnion("blocked", [
  z.strictObject({ blocked: z.literal(true), reason: required(160) }),
  z.strictObject({ blocked: z.literal(false) }),
]);
export const visibility = z.strictObject({ hidden: z.boolean() });
export const supportReply = z.strictObject({ reply: required(900) });

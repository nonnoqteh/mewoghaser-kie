import type { CatProfile } from "./catProfile";

export function Byline({ cat }: { cat: CatProfile }) {
  return (
    <p className="text-sm font-normal leading-7">
      به نام <bdi className="font-bold text-[var(--accent-primary)]">{cat.name}</bdi>
    </p>
  );
}

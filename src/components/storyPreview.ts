import type { Narrator, Votes, Category } from "@/lib/stories";

export interface StoryPreviewItem {
  narrator?: Narrator | null;
  profileId?: string;
  local?: boolean;
  anonymous?: boolean;
  nickname?: string;
  id: string;
  tag: Category;
  timeAgo: string;
  views?: number;
  title: string;
  body: string;
  initialVotes: Votes;
  initialLikes?: number;
  initialDislikes?: number;
  comments: string[];
}

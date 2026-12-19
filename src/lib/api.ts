import type { Category, StoryInput, VerdictKey, Votes } from "./stories";

// JSON representations. See docs/API.md for paths and authorization.
export type Reaction = "like" | "dislike";
export type Person = { id: string; nickname: string; following: boolean; followsMe: boolean };
export type Member = Person & { locked: boolean };
export type PublicWriting = {
  id: string; storyId: string; title: string; text: string; reply: boolean; createdAt: string;
};
export type Author = { nickname: string | null };
export type Profile = Author & {
  coat: number;
  extras: string[];
  avatar: boolean;
  acceptedRules: boolean;
  locked: boolean;
};
export type Reactions = {
  likes: number;
  dislikes: number;
  mine: Reaction | null;
};
export type Poll = { counts: Votes; mine: VerdictKey | null };
export type Story = Omit<StoryInput, "nickname" | "narrator"> & {
  narrator: StoryInput["narrator"] | null;
  id: string;
  author: Author;
  person?: Person;
  createdAt: string;
  poll: Poll;
  reactions: Reactions;
  isMine: boolean;
  views: number;
  commentCount: number;
  saved: boolean;
};
export type CommentInput = { text: string; parentId: string | null };
export type StoryComment = CommentInput & {
 avatar?:Pick<Profile,"coat"|"extras">;
  isMine: boolean;
  replyCount: number;
  id: string;
  storyId: string;
  author: Author;
  person?: Person;
  createdAt: string;
  reactions: Reactions;
};
export type Page<T> = { items: T[]; nextCursor: string | null };
export type ApiError = { error: { code: string; message: string } };
export type FeedQuery = {
  scope?: "mutual" | "mine" | "liked" | "voted";
  sort?: "latest" | "trending" | "views" | "likes";
  category?: Category;
  saved?: boolean;
  cursor?: string;
  limit?: number;
};

export type ReportInput = {
  targetType: "story" | "comment";
  targetId: string;
  reason: "privacy" | "harassment" | "spam" | "other";
};
export type PendingReport = ReportInput & {
  id: string;
  createdAt: string;
  storyId: string;
  title: string | null;
  body: string;
  hidden: boolean;
};
export type ReportDecision = { decision: "hide" | "dismiss" };

export type RecoveryCode = { code: string; expiresAt: string };
export type RecoverInput = { code: string; replaceSession?: boolean };
export type EraseInput = { confirm: "DELETE" };

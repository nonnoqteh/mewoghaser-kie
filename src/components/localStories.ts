import type { StoryPreviewItem } from "./storyPreview";

const key = "mewoghaser-kie:local-stories";
export function readStories(): StoryPreviewItem[] {
  const items = JSON.parse(sessionStorage.getItem(key) ?? "[]");
  return Array.isArray(items) ? items : [];
}

export function addStory(
  input: Pick<
    StoryPreviewItem,
    "narrator" | "title" | "body" | "tag" | "tags" | "profileId" | "anonymous"
  >,
) {
  const story: StoryPreviewItem = {
    ...input,
    id: "local-" + crypto.randomUUID(),
    local: true,
    timeAgo: "فقط در این تب",
    initialVotes: {
      GIRL: 0,
      BOY: 0,
      BOTH: 0,
      NOT_ENOUGH_INFO: 0,
      NO_OPINION: 0,
    },
    comments: [],
  };
  writeStories([story, ...readStories()]);
}

export function writeStories(stories: StoryPreviewItem[]) {
  sessionStorage.setItem(key, JSON.stringify(stories));
}

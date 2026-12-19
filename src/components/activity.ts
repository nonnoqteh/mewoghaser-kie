import { VERDICT_OPTIONS } from "@/lib/stories";
import { readStories, writeStories } from "./localStories";
import { SAMPLE_STORIES } from "./sampleStories";
import { readStored } from "./readStored";

export type Note = {
  profileId?: string;
  anonymous?: boolean;
  nickname?: string;
  text: string;
  parent: number | null;
  deleted?: boolean;
};

export const notesKey = (id: string) => "mewoghaser-kie:notes:" + id;
export const voteKey = (id: string, owner?: string) =>
  "mewoghaser-kie:vote:" + (owner ? owner + ":" : "") + id;
export const likeKeyFor = (id: string) => "mewoghaser-kie:like:" + id;

export function readNotes(id: string): Note[] {
  const values = JSON.parse(readStored(sessionStorage, notesKey(id)) ?? "[]");
  return Array.isArray(values) ? values : [];
}

export type ActivityItem = {
  storyId: string;
  title: string;
  text: string;
  local?: boolean;
  anonymous?: boolean;
  noteIndex?: number;
  likes: number;
};

export function readActivity(owner: string) {
  const stories: ActivityItem[] = [];
  const comments: ActivityItem[] = [];
  const votes: ActivityItem[] = [];
  for (const story of [...readStories(), ...SAMPLE_STORIES]) {
    const { id, title, local } = story;
    const base = { storyId: id, title, local, likes: 0 };
    if (local && story.profileId === owner)
      stories.push({
        ...base,
        text: story.body,
        anonymous: story.anonymous,
        likes: Number(localStorage.getItem(likeKeyFor(id)) === "1"),
      });
    const choice = localStorage.getItem(voteKey(id, owner));
    const vote = VERDICT_OPTIONS.find((v) => v.key === choice);
    if (vote) votes.push({ ...base, text: vote.label });
    const ratings = JSON.parse(
      sessionStorage.getItem(notesKey(id) + ":ratings") ?? "{}",
    );
    readNotes(id).forEach((note, i) => {
      if (note.profileId === owner && !note.deleted)
        comments.push({
          ...base,
          text: note.text,
          anonymous: note.anonymous,
          noteIndex: i,
          likes: Number(ratings?.[story.comments.length + i] === 1),
        });
    });
  }
  return {
    stories,
    comments: comments.reverse(),
    votes,
    likes: [...stories, ...comments].filter((item) => item.likes),
  };
}

export function changeWriting(
  owner: string,
  item: ActivityItem,
  edit?: { title: string; text: string },
) {
  const { storyId: id, noteIndex } = item;
  if (noteIndex !== undefined) {
    const notes = readNotes(id);
    const note = notes[noteIndex];
    if (!note || note.deleted || note.profileId !== owner)
      throw new Error("Missing comment");
    // Keep indexes stable so replies and ratings never move to another comment.
    notes[noteIndex] = edit
      ? { ...note, text: edit.text }
      : { parent: note.parent, text: "", deleted: true };
    sessionStorage.setItem(notesKey(id), JSON.stringify(notes));
    return;
  }
  const stories = readStories();
  const index = stories.findIndex((s) => s.id === id && s.profileId === owner);
  if (index < 0) throw new Error("Missing story");
  if (edit) {
    stories[index] = {
      ...stories[index],
      title: edit.title,
      body: edit.text,
    };
    writeStories(stories);
  } else {
    stories.splice(index, 1);
    writeStories(stories);
    for (const key of [notesKey(id), notesKey(id) + ":ratings", "hidden:" + id])
      sessionStorage.removeItem(key);
    localStorage.removeItem(voteKey(id, owner));
    localStorage.removeItem(likeKeyFor(id));
  }
}

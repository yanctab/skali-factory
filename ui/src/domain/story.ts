import type { Gitea } from "../api/gitea";
import { loadBlockers } from "./blockers";
import { loadPulls } from "./pulls";
import { storyTypes } from "./stories";

const typeWords: Record<string, string> = { story: "Story", bug: "Bug", test: "Test by hand" };

// A label in words, as the lists say it: repo/web is web, type/story is Story.
export function labelWords(label: string) {
  if (label.startsWith("repo/")) return label.slice("repo/".length);
  if (label.startsWith("type/")) return typeWords[label.slice("type/".length)] ?? label;
  return label;
}

// the filter of Stories that shows the stories with a label, when it has one
export function labelFilter(label: string) {
  if (label.startsWith("repo/")) {
    return new URLSearchParams({ repo: label.slice("repo/".length) }).toString();
  }
  const type = storyTypes.find((type) => label === `type/${type}`);
  return type ? `type=${type}` : null;
}

export type Comment = { url: string; author: string; at: string; body: string };

export type Label = { id: number; name: string };

type Issue = { html_url: string; body: string; labels: Label[] };

type TimelineEntry = Parameters<typeof loadPulls>[3][number] & {
  html_url: string;
  body: string;
  created_at: string;
  user: { login: string };
};

export async function postComment(gitea: Gitea, project: string, number: number, body: string) {
  await gitea.send("POST", `/repos/${project}/plan/issues/${number}/comments`, { body });
}

// what a story's panel shows beyond what the lists already know
export async function loadStory(gitea: Gitea, project: string, number: number) {
  const path = `/repos/${project}/plan/issues/${number}`;
  const [issue, timeline, blockers] = await Promise.all([
    gitea.get<Issue>(path),
    // comments are read from here: Gitea's list of them has no pages
    gitea.list<TimelineEntry>(`${path}/timeline`),
    loadBlockers(gitea, project, [number]),
  ]);
  const comments: Comment[] = timeline
    .filter((entry) => entry.type === "comment")
    .map((entry) => ({
      url: entry.html_url,
      author: entry.user.login,
      at: entry.created_at,
      body: entry.body,
    }));
  return {
    url: issue.html_url,
    body: issue.body,
    labels: issue.labels,
    blockers: blockers.get(number)!,
    pulls: await loadPulls(gitea, project, number, timeline),
    comments,
  };
}

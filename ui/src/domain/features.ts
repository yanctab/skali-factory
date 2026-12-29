import type { Gitea } from "../api/gitea";

export type Feature = {
  id: number;
  title: string;
  done: number;
  total: number;
  repos: string[];
  updated: string;
};

export type Milestone = {
  id: number;
  title: string;
  open_issues: number;
  closed_issues: number;
  updated_at: string;
  created_at: string;
};

export type Story = { milestone: { id: number } | null; labels: { name: string }[] };

// the repo that a story changes, as its label says
export const repoOf = (story: Pick<Story, "labels">) =>
  story.labels.find((label) => label.name.startsWith("repo/"))?.name.slice("repo/".length);

// A feature is a milestone of the plan, and it counts as `skali-work feature
// list` does. They are listed in the order of their number: F9 before F10.
export function features(milestones: Milestone[], stories: Story[]): Feature[] {
  return milestones
    .map((milestone) => ({
      id: milestone.id,
      title: milestone.title,
      done: milestone.closed_issues,
      total: milestone.open_issues + milestone.closed_issues,
      repos: [
        ...new Set(
          stories
            .filter((story) => story.milestone?.id === milestone.id)
            .flatMap((story) => repoOf(story) ?? []),
        ),
      ].sort(),
      updated: milestone.updated_at,
    }))
    .sort((a, b) => a.id - b.id);
}

export async function loadFeatures(gitea: Gitea, project: string) {
  const [milestones, stories] = await Promise.all([
    gitea.list<Milestone>(`/repos/${project}/plan/milestones?state=all`),
    gitea.list<Story>(`/repos/${project}/plan/issues?state=all&type=issues`),
  ]);
  return features(milestones, stories);
}

// The text of feature F3 is the file features/F3.md of the plan.
export const textFile = (id: number) => `features/F${id}.md`;

// a feature and its text, or nothing when the plan has no such feature
export async function loadFeature(gitea: Gitea, project: string, n: string) {
  const plan = `/repos/${project}/plan`;
  const milestone = await gitea.find<Milestone>(`${plan}/milestones/${n}`);
  if (!milestone) return null;
  const text = await readText(gitea, plan, milestone.id);
  return { id: milestone.id, title: milestone.title, planned: milestone.created_at, text };
}

type Entry = { name: string; type: string };

// A file that is not there is no fault, but asking for it is a 404, which the
// browser logs as an error. So the folders are listed first, and the file is
// read only when they have it.
async function readText(gitea: Gitea, plan: string, id: number) {
  const [folder, name] = textFile(id).split("/");
  const root = await gitea.find<Entry[]>(`${plan}/contents`);
  if (!root?.some((entry) => entry.name === folder && entry.type === "dir")) return null;
  const features = await gitea.get<Entry[]>(`${plan}/contents/${folder}`);
  if (!features.some((entry) => entry.name === name && entry.type === "file")) return null;
  const file = await gitea.get<{ content: string }>(`${plan}/contents/${textFile(id)}`);
  return decode(file.content);
}

// The first paragraph of a feature's text says what it brings, under the title.
// A block is a paragraph when it is not a heading, a list, a quote, a table, a
// rule or code. The rest of the text keeps everything else, in its order.
export function leadOf(text: string): { lead: string | null; rest: string } {
  const lines = text.replaceAll("\r", "").split("\n");
  const notProse = /^\s*(#|[-*+]\s|\d+[.)]\s|>|\||```|~~~|(-{3,}|\*{3,}|_{3,})\s*$)/;
  let fenced = false;
  for (let start = 0; start < lines.length; start++) {
    const line = lines[start];
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const blockStarts = start === 0 || lines[start - 1].trim() === "";
    if (fenced || !blockStarts || line.trim() === "" || notProse.test(line)) continue;
    let end = start;
    while (end + 1 < lines.length && lines[end + 1].trim() !== "") end++;
    const before = lines.slice(0, start);
    const after = lines.slice(end + 1);
    // the blank line that came before the paragraph goes with it
    if (before.length > 0 && after.length > 0 && after[0].trim() === "") after.shift();
    return { lead: lines.slice(start, end + 1).join("\n"), rest: [...before, ...after].join("\n") };
  }
  return { lead: null, rest: text };
}

// The first part of a text, shown until the whole of it is asked for: it ends
// before the next heading that follows some text, or after four blocks of text.
export function openingOf(text: string) {
  const lines = text.replaceAll("\r", "").split("\n");
  let fenced = false;
  let blocks = 0;
  // a block starts after a blank line, and a heading is one by itself
  let blockStarts = true;
  for (let at = 0; at < lines.length; at++) {
    const line = lines[at];
    const heading = !fenced && /^\s{0,3}#{1,6}\s/.test(line);
    if (!fenced && line.trim() !== "" && (blockStarts || heading)) {
      if (heading ? blocks > 0 : blocks === 4) return lines.slice(0, at).join("\n").trimEnd();
      if (!heading) blocks++;
    }
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    blockStarts = line.trim() === "" || heading;
  }
  return text;
}

// Gitea gives a file's content in base64, and atob gives bytes, not characters
const decode = (content: string) =>
  new TextDecoder().decode(Uint8Array.from(atob(content), (char) => char.charCodeAt(0)));

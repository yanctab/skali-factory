import type { Gitea } from "../api/gitea";
import { shownTitle } from "./pulls";
import { loadPlaces, typeOf, type StoryType } from "./stories";
import { pullsOf, storyStatus } from "./status";
import { testable } from "./testing";

// what the developer has to do, in the order that it is shown
export const kinds = ["approve", "test", "sent-back"] as const;

export type Kind = (typeof kinds)[number];

export type InboxItem = {
  kind: Kind;
  project: string;
  story: number;
  // the story's, or the pull request's when the story is not an open one
  title: string;
  type: StoryType | null;
  // where the item is in Gitea
  url: string;
  // whether its story can be passed or failed, on an item that is to test
  testable?: boolean;
  // the pull request that is to approve
  pull?: { repo: string; number: number };
};

// an issue or a pull request, as Gitea's search across the repos gives it
export type Found = {
  number: number;
  title: string;
  state: string;
  body: string;
  html_url: string;
  labels: { name: string }[];
  repository: { full_name: string; owner: string };
  pull_request?: { merged: boolean; draft: boolean; html_url: string };
};

// the place on the board of each story, for each project
type Boards = Map<string, Map<number, string>>;

// the story that a pull request is for, when its line "For <project>/plan#N"
// names one of the project that its repo is in
function storyOf(pull: Found) {
  const line = new RegExp(`^For ${pull.repository.owner}/plan#([1-9]\\d*)\r?$`, "m");
  const number = line.exec(pull.body)?.[1];
  return number === undefined ? undefined : Number(number);
}

export function inbox(pulls: Found[], issues: Found[], boards: Boards): InboxItem[] {
  const items: InboxItem[] = [];
  const stories = new Map(
    issues
      .filter((issue) => issue.repository.full_name === `${issue.repository.owner}/plan`)
      .map((issue) => [`${issue.repository.owner}/plan#${issue.number}`, issue]),
  );
  for (const pull of pulls) {
    const project = pull.repository.owner;
    const story = storyOf(pull);
    if (!boards.has(project) || story === undefined) continue;
    if (pull.state !== "open" || pull.pull_request!.draft) continue;
    const its = stories.get(`${project}/plan#${story}`);
    items.push({
      kind: "approve",
      project,
      story,
      title: its?.title ?? shownTitle(pull.title, false),
      type: its ? typeOf(its) : null,
      url: pull.html_url,
      pull: { repo: pull.repository.full_name.split("/")[1], number: pull.number },
    });
  }
  const timeline = pulls.map((pull) => ({
    type: "pull_ref",
    ref_issue: { ...pull, pull_request: pull.pull_request! },
  }));
  for (const [ref, issue] of stories) {
    const project = issue.repository.owner;
    const board = boards.get(project);
    if (!board) continue;
    const its = pullsOf(timeline, ref);
    const column = board.get(issue.number);
    const sentBack = (column ?? "todo") === "todo" && its.some((pull) => pull.state === "MERGED");
    const kind = sentBack ? "sent-back" : storyStatus(issue, column, its) === "to-test" && "test";
    if (!kind) continue;
    items.push({
      kind,
      project,
      story: issue.number,
      title: issue.title,
      type: typeOf(issue),
      url: issue.html_url,
      ...(kind === "test" && { testable: testable(issue, column) }),
    });
  }
  return items.sort(
    (a, b) =>
      kinds.indexOf(a.kind) - kinds.indexOf(b.kind) ||
      a.project.localeCompare(b.project) ||
      a.story - b.story ||
      (a.pull?.repo ?? "").localeCompare(b.pull?.repo ?? "") ||
      (a.pull?.number ?? 0) - (b.pull?.number ?? 0),
  );
}

// A closed pull request is read only when it changed in the last this many days,
// so that a refresh costs the same with a long history. A story that was sent
// back with a pull request older than that is not under "Sent back".
export const closedPullsDays = 90;

// One search of Gitea per kind of thing, across all repos, and each project's
// board for where its stories are: nothing is asked for one story at a time.
export async function loadInbox(gitea: Gitea, projects: string[]) {
  const search = (query: string) => gitea.list<Found>(`/repos/issues/search?${query}`);
  // Gitea takes `since` as the last change, such as a merge or a comment
  const since = new Date(Date.now() - closedPullsDays * 24 * 60 * 60 * 1000).toISOString();
  const [open, closed, issues, boards] = await Promise.all([
    search("type=pulls&state=open"),
    search(`type=pulls&state=closed&since=${since}`),
    search("type=issues&state=open"),
    Promise.all(
      projects.map(async (project) => [project, await loadPlaces(gitea, project)] as const),
    ),
  ]);
  return inbox([...open, ...closed], issues, new Map(boards));
}

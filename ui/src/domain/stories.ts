import type { Gitea } from "../api/gitea";
import { repoOf } from "./features";
import { places, pullsOf, storyStatus, type Status } from "./status";
import { testable } from "./testing";

export const storyTypes = ["story", "bug", "test"] as const;

export type StoryType = (typeof storyTypes)[number];

export type Story = {
  number: number;
  title: string;
  status: Status;
  // whether it can be passed or failed now
  testable: boolean;
  // what a label of it says, or null when none does
  type: StoryType | null;
  repo: string | null;
  feature: { id: number; title: string } | null;
  // the login it is assigned to, as `skali-work story start` sets it
  assignee: string | null;
};

type Board = { id: number; title: string };
type Column = { id: number; title: string };
type Issue = {
  number: number;
  title: string;
  state: string;
  labels: { name: string }[];
  milestone: { id: number; title: string } | null;
  assignees?: { login: string }[] | null;
};

export const typeOf = (issue: Pick<Issue, "labels">) =>
  storyTypes.find((type) => issue.labels.some((label) => label.name === `type/${type}`)) ?? null;

// the stations of DESIGN.md, the most urgent first
export const stations: { status: Status; name: string }[] = [
  { status: "review", name: "Review" },
  { status: "to-test", name: "Testing" },
  { status: "working", name: "Building" },
  { status: "open", name: "Queued" },
  { status: "done", name: "Shipped" },
];

export function byStation(stories: Story[]) {
  return stations
    .map((station) => ({
      ...station,
      stories: stories.filter((story) => story.status === station.status),
    }))
    .filter((group) => group.stories.length > 0);
}

// the same stations in the order of the line, as the board shows them
const line: Status[] = ["open", "working", "review", "to-test", "done"];

// The board's columns: every station, also an empty one. A story is in the
// station that its status says, also when nobody has moved its card in Gitea,
// so that the board and the list agree.
export function byColumn(stories: Story[]) {
  return line.map((status) => ({
    ...stations.find((station) => station.status === status)!,
    stories: stories.filter((story) => story.status === status),
  }));
}

// how many stories each station has, and what part of all of them that is
export function shares(stories: Story[]) {
  return byColumn(stories).map(({ status, name, stories: its }) => ({
    status,
    name,
    count: its.length,
    share: stories.length ? its.length / stories.length : 0,
  }));
}

// The board "Stories", which `just project` makes, with what is in its columns.
export async function loadBoard(gitea: Gitea, project: string) {
  const boards = await gitea.list<Board>(`/orgs/${project}/projects?state=open`);
  const board = boards.find((board) => board.title === "Stories");
  if (!board) {
    throw new Error(
      `The project ${project} has no board "Stories". just project ${project} makes it.`,
    );
  }
  const path = `/orgs/${project}/projects/${board.id}/columns`;
  const columns = await gitea.list<Column>(path);
  return {
    path,
    columns: await Promise.all(
      columns.map(async (column) => ({
        id: column.id,
        title: column.title,
        issues: await gitea.list<{ number: number; repository: { full_name: string } }>(
          `${path}/${column.id}/issues`,
        ),
      })),
    ),
  };
}

// where each story is on the board
export async function loadPlaces(gitea: Gitea, project: string) {
  return places((await loadBoard(gitea, project)).columns, `${project}/plan`);
}

export async function loadStories(gitea: Gitea, project: string): Promise<Story[]> {
  const plan = `${project}/plan`;
  const [column, issues] = await Promise.all([
    loadPlaces(gitea, project),
    gitea.list<Issue>(`/repos/${plan}/issues?state=all&type=issues`),
  ]);
  const stories = await Promise.all(
    issues.map(async (issue) => {
      // a closed story is done, whatever its pull requests say
      const pulls =
        issue.state === "closed"
          ? []
          : pullsOf(
              await gitea.list(`/repos/${plan}/issues/${issue.number}/timeline`),
              `${plan}#${issue.number}`,
            );
      return {
        number: issue.number,
        title: issue.title,
        status: storyStatus(issue, column.get(issue.number), pulls),
        testable: testable(issue, column.get(issue.number)),
        type: typeOf(issue),
        repo: repoOf(issue) ?? null,
        feature: issue.milestone && { id: issue.milestone.id, title: issue.milestone.title },
        assignee: issue.assignees?.[0]?.login ?? null,
      };
    }),
  );
  return stories.sort((a, b) => a.number - b.number);
}

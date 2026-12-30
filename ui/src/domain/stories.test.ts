import { describe, expect, it } from "vitest";
import { createGitea } from "../api/gitea";
import columnIssues from "../test/fixtures/column-issues.json";
import columns from "../test/fixtures/columns.json";
import issues from "../test/fixtures/issues.json";
import timelines from "../test/fixtures/timelines.json";
import { byColumn, byStation, loadStories, shares } from "./stories";

// Gitea, which is outside the app, answering with the recorded project
function answer(url: URL) {
  const path = url.pathname.replace("/api/v1", "");
  if (path === "/orgs/club/projects") return [{ id: 7, title: "Stories" }];
  if (path === "/orgs/club/projects/7/columns") return columns;
  const column = path.match(/^\/orgs\/club\/projects\/7\/columns\/(\d+)\/issues$/);
  if (column) return columnIssues[column[1] as keyof typeof columnIssues];
  // without state=all Gitea leaves out what is closed
  if (path === "/repos/club/plan/issues" && url.searchParams.get("state") === "all") return issues;
  const story = path.match(/^\/repos\/club\/plan\/issues\/(\d+)\/timeline$/);
  if (story) return timelines[story[1] as keyof typeof timelines];
  throw new Error(`not recorded: ${path}`);
}

const gitea = createGitea(
  async (input) => Response.json(answer(new URL(String(input), "http://interface.test"))),
  async () => "token",
);

describe("the stories of a project", () => {
  it("are grouped by status, the most urgent first", async () => {
    const groups = byStation(await loadStories(gitea, "club"));
    expect(groups.map((group) => [group.name, group.stories.map((story) => story.number)])).toEqual(
      [
        ["Review", [3]],
        ["Testing", [4, 6]],
        ["Building", [2]],
        ["Queued", [1]],
        ["Shipped", [5]],
      ],
    );
  });
});

describe("a story", () => {
  it("has the feature, repo and type that the filters narrow by", async () => {
    const [first] = await loadStories(gitea, "club");
    expect(first).toMatchObject({
      feature: { id: 1, title: "Members can sign up" },
      repo: "web",
      type: "story",
    });
  });
});

describe("a draft pull request", () => {
  // the recorded Gitea answers nothing about a pull request itself
  it("is read from the story's timeline, without a request of its own", async () => {
    const drafted = createGitea(
      async (input) => {
        const url = new URL(String(input), "http://interface.test");
        const recorded = answer(url);
        return Response.json(
          url.pathname.endsWith("/issues/3/timeline")
            ? timelines["3"].map((entry) =>
                "ref_issue" in entry
                  ? {
                      ...entry,
                      ref_issue: {
                        ...entry.ref_issue,
                        pull_request: { merged: false, draft: true },
                      },
                    }
                  : entry,
              )
            : recorded,
        );
      },
      async () => "token",
    );
    const stories = await loadStories(drafted, "club");
    expect(stories.find((story) => story.number === 3)!.status).toBe("working");
  });
});

describe("who has a story", () => {
  it("is who Gitea says it is assigned to, or nobody", async () => {
    const assigned = createGitea(
      async (input) => {
        const url = new URL(String(input), "http://interface.test");
        const recorded = answer(url);
        return Response.json(
          url.pathname.endsWith("/plan/issues")
            ? issues.map((issue) =>
                issue.number === 2 ? { ...issue, assignees: [{ login: "agent" }] } : issue,
              )
            : recorded,
        );
      },
      async () => "token",
    );
    const [first, second] = await loadStories(assigned, "club");
    expect([first.assignee, second.assignee]).toEqual([null, "agent"]);
  });
});

describe("the board of a project", () => {
  it("has the same stories in the five stations, in the order of the line", async () => {
    const columns = byColumn(await loadStories(gitea, "club"));
    expect(
      columns.map((column) => [column.name, column.stories.map((story) => story.number)]),
    ).toEqual([
      ["Queued", [1]],
      ["Building", [2]],
      ["Review", [3]],
      ["Testing", [4, 6]],
      ["Shipped", [5]],
    ]);
  });

  it("shows a station also when no story is in it", () => {
    expect(byColumn([]).map((column) => [column.name, column.stories])).toEqual([
      ["Queued", []],
      ["Building", []],
      ["Review", []],
      ["Testing", []],
      ["Shipped", []],
    ]);
  });
});

describe("the progress of a feature", () => {
  it("has every station's count and share, in the order of the line", async () => {
    const its = (await loadStories(gitea, "club")).filter((story) => story.feature?.id === 1);
    const parts = shares(its);
    expect(parts.map((part) => [part.name, part.count, part.share])).toEqual([
      ["Queued", 1, 1 / 6],
      ["Building", 1, 1 / 6],
      ["Review", 1, 1 / 6],
      ["Testing", 2, 2 / 6],
      ["Shipped", 1, 1 / 6],
    ]);
  });

  it("is nothing of nothing without stories", () => {
    expect(shares([]).map((part) => [part.count, part.share])).toEqual(Array(5).fill([0, 0]));
  });
});

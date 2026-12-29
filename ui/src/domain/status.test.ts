import { describe, expect, it } from "vitest";
import columnIssues from "../test/fixtures/column-issues.json";
import columns from "../test/fixtures/columns.json";
import issues from "../test/fixtures/issues.json";
import timelines from "../test/fixtures/timelines.json";
import { places, pullsOf, storyStatus } from "./status";

const board = places(
  columns.map((column) => ({
    title: column.title,
    issues: columnIssues[String(column.id) as keyof typeof columnIssues],
  })),
  "club/plan",
);

// the status of a story of the recorded project
function statusOf(number: number) {
  const issue = issues.find((issue) => issue.number === number)!;
  const timeline = timelines[String(number) as keyof typeof timelines];
  return storyStatus(issue, board.get(number), pullsOf(timeline, `club/plan#${number}`));
}

const pull = (body: string, state: string, merged = false) => ({
  type: "pull_ref",
  ref_issue: { html_url: "http://gitea.test/1", body, state, pull_request: { merged } },
});

describe("the status of a story", () => {
  it.each([
    [1, "open", "in Todo"],
    [2, "working", "in progress, without a pull request"],
    [3, "review", "with an open pull request"],
    [4, "to-test", "in To test"],
    [5, "done", "closed"],
    [6, "to-test", "merged, and not moved on the board"],
  ])("of story %i is %s: %s", (number, status) => {
    expect(statusOf(number)).toBe(status);
  });

  it("is open for a story that is not on the board", () => {
    expect(storyStatus({ state: "open" }, undefined, [])).toBe("open");
  });

  it("is open in Todo, also after a merged pull request", () => {
    expect(storyStatus({ state: "open" }, "todo", [{ url: "u", state: "MERGED" }])).toBe("open");
  });

  it("is done when closed, also with an open pull request", () => {
    expect(storyStatus({ state: "closed" }, "in-progress", [{ url: "u", state: "OPEN" }])).toBe(
      "done",
    );
  });

  it("is review when reopened in To test with an open pull request", () => {
    expect(storyStatus({ state: "open" }, "to-test", [{ url: "u", state: "OPEN" }])).toBe("review");
  });
});

describe("the pull requests of a story", () => {
  it("are those with its For line, not those that only mention it", () => {
    const timeline = [
      pull("Builds on club/plan#2", "open"),
      pull("For club/plan#20", "open"),
      pull("Text\r\nFor club/plan#2\r\n", "closed"),
    ];
    expect(pullsOf(timeline, "club/plan#2")).toEqual([
      { url: "http://gitea.test/1", state: "CLOSED" },
    ]);
  });
});

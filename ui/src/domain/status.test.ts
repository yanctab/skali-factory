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

const pull = (body: string, state: string, merged = false, draft = false) => ({
  type: "pull_ref",
  ref_issue: { html_url: "http://gitea.test/1", body, state, pull_request: { merged, draft } },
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

// the status of a story whose timeline has these pull requests, each at an address of its own
function statusWith(column: string, ...timeline: ReturnType<typeof pull>[]) {
  const own = timeline.map((entry, at) => ({
    ...entry,
    ref_issue: { ...entry.ref_issue, html_url: `http://gitea.test/${at}` },
  }));
  return storyStatus({ state: "open" }, column, pullsOf(own, "club/plan#2"));
}

const draft = pull("For club/plan#2", "open", false, true);

describe("the status of a story with draft pull requests", () => {
  it.each(["todo", "in-progress", "to-test", "done"])(
    "is working in the column %s when every open one is a draft",
    (column) => {
      expect(statusWith(column, draft, draft)).toBe("working");
    },
  );

  const ready = pull("For club/plan#2", "open");
  const merged = pull("For club/plan#2", "closed", true);
  const closed = pull("For club/plan#2", "closed", false, true);

  it("is review when one of the open ones is not a draft", () => {
    expect(statusWith("in-progress", draft, ready)).toBe("review");
  });

  it.each([
    ["in-progress", "merged", [merged], "to-test"],
    ["in-progress", "closed", [closed], "working"],
    ["in-progress", "no", [], "working"],
    ["todo", "closed", [closed], "open"],
    ["to-test", "closed", [closed], "to-test"],
  ])("in %s with %s pull request is as before", (column, _, pulls, status) => {
    expect(statusWith(column, ...pulls)).toBe(status);
  });

  it("is working with a draft beside a merged one", () => {
    expect(statusWith("in-progress", merged, draft)).toBe("working");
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
      { url: "http://gitea.test/1", state: "CLOSED", draft: false },
    ]);
  });
});

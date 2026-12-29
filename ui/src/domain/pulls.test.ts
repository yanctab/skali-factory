import { describe, expect, it } from "vitest";
import { createGitea } from "../api/gitea";
import { checkOf, loadPulls, shownTitle } from "./pulls";

const status = (id: number, state: string, context = "just lint and test", description = "") => ({
  id,
  context,
  status: state,
  description,
});

describe("the check of a commit", () => {
  it.each([
    ["missing", []],
    ["missing", [status(1, "success", "another check")]],
    ["running", [status(1, "pending")]],
    ["success", [status(1, "pending"), status(2, "success")]],
    ["failed", [status(2, "failure"), status(1, "success")]],
    ["failed", [status(1, "error")]],
  ])("is %s by the newest status of skali-work pr check", (check, statuses) => {
    expect(checkOf(statuses)).toBe(check);
  });
});

// Gitea, which is outside the app: every pull request is open, only its newest
// commit, "new", has a status, and that passed with the main of now
const gitea = createGitea(
  async (input) => {
    const { pathname, search } = new URL(String(input), "http://interface.test");
    if (pathname.endsWith("/statuses/new")) {
      const passed = status(1, "success", undefined, "passed with main now");
      return Response.json(search.includes("page=1") ? [passed] : []);
    }
    if (pathname.endsWith("/branches/main")) return Response.json({ commit: { id: "now" } });
    return Response.json({
      title: pathname,
      state: "open",
      draft: false,
      merged: false,
      head: { sha: "new" },
      base: { ref: "main" },
    });
  },
  async () => "token",
);

const entry = (pull: string, body: string) => ({
  type: "pull_ref",
  ref_issue: {
    html_url: `http://gitea.test/${pull}`,
    body,
    state: "open",
    pull_request: { merged: false },
  },
});

const found = async (story: number, timeline: ReturnType<typeof entry>[]) =>
  (await loadPulls(gitea, "club", story, timeline)).map((pull) => `${pull.repo} ${pull.number}`);

describe("the pull requests of a story", () => {
  it("are those for its number: #1 is not #12, nor #12 #1", async () => {
    const timeline = [
      entry("club/app/pulls/1", "For club/plan#1"),
      entry("club/app/pulls/2", "For club/plan#12"),
      entry("club/app/pulls/3", "For club/plan#2"),
    ];
    expect(await found(1, timeline)).toEqual(["app 1"]);
    expect(await found(12, timeline)).toEqual(["app 2"]);
  });

  it("are not those for a story of another project", async () => {
    const timeline = [entry("club/app/pulls/1", "For demo/plan#1")];
    expect(await found(1, timeline)).toEqual([]);
  });

  it("are in any repo of the project, and of no other", async () => {
    const timeline = [
      entry("club/web/pulls/1", "For club/plan#1"),
      entry("club/app/pulls/4", "Text\r\nFor club/plan#1\r\n"),
      entry("demo/app/pulls/1", "For club/plan#1"),
    ];
    expect(await found(1, timeline)).toEqual(["app 4", "web 1"]);
  });

  it("have the check of their newest commit", async () => {
    const [pull] = await loadPulls(gitea, "club", 1, [
      entry("club/app/pulls/1", "For club/plan#1"),
    ]);
    expect(pull).toMatchObject({ state: "open", check: "success" });
  });
});

describe("a check that passed", () => {
  const passed = (main: string) => [status(1, "success", undefined, `passed with main ${main}`)];

  it("is outdated when main has changed since, as skali-work says", () => {
    expect(checkOf(passed("old"), "new")).toBe("outdated");
  });

  it("is passed when it was with the main of now", () => {
    expect(checkOf(passed("new"), "new")).toBe("success");
  });

  it("is passed when there is no main to compare it with", () => {
    expect(checkOf(passed("old"))).toBe("success");
  });
});

describe("the title of a pull request", () => {
  it.each([
    ["WIP: feat: send a reminder", true, "feat: send a reminder"],
    ["[WIP] feat: send a reminder", true, "feat: send a reminder"],
    ["WIP: feat: send a reminder", false, "WIP: feat: send a reminder"],
    ["feat: send a reminder", true, "feat: send a reminder"],
  ])("%s, a draft: %s, is shown as %s", (title, draft, shown) => {
    expect(shownTitle(title, draft)).toBe(shown);
  });
});

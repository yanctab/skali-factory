import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGitea } from "../api/gitea";
import { approve, canApprove, loadApproval } from "./approve";

const pull = { state: "open", merged: false, draft: false, mergeable: true };
const others = { ...pull, own: false };

describe("a pull request can be approved", () => {
  it("when it is open, mergeable and its check passed", () => {
    expect(canApprove(others, "success")).toEqual({ ok: true });
  });

  it.each([
    ["missing", "It has not been checked"],
    ["running", "Tests are still running"],
    ["failed", "The check failed"],
    ["older-commit", "The check is on an older commit"],
    // passed, but main has changed since: it is tested again before a merge
    ["outdated", "The check passed on an older main"],
  ] as const)("not when its check is %s", (check, reason) => {
    expect(canApprove(others, check)).toEqual({ ok: false, reason });
  });

  it.each([
    [{ mergeable: false }, "It conflicts with main"],
    // Gitea calls a draft not mergeable too
    [{ draft: true, mergeable: false }, "It is a draft"],
    [{ state: "closed" }, "It is not open"],
    [{ state: "closed", merged: true }, "It is not open"],
  ])("not when it is %j", (change, reason) => {
    expect(canApprove({ ...others, ...change }, "success")).toEqual({ ok: false, reason });
  });
});

type Status = { status: string; description?: string };

// Gitea, which is outside the app, holding pull request 3 of club/app, whose
// commits have these statuses, the newest commit first
function club(...commits: (Status | null)[]) {
  const shas = commits.map((_, index) => `commit-${index}`);
  const answer = (path: string) => {
    if (path === "/user") return { login: "developer" };
    if (path === "/repos/club/app/pulls/3") {
      return {
        title: "feat: pay",
        body: "For club/plan#4",
        head: { sha: shas[0] },
        base: { ref: "main" },
        user: { login: "agent" },
        ...pull,
      };
    }
    if (path === "/repos/club/app/branches/main") return { commit: { id: "tip" } };
    if (path === "/repos/club/app/pulls/3/commits") return shas.map((sha) => ({ sha }));
    const of = path.match(/^\/repos\/club\/app\/statuses\/commit-(\d)$/);
    if (of) {
      const status = commits[Number(of[1])];
      return status ? [{ id: 1, context: "just lint and test", ...status }] : [];
    }
    throw new Error(`not expected: ${path}`);
  };
  return createGitea(
    async (input) => {
      const path = new URL(String(input), "http://interface.test").pathname.replace("/api/v1", "");
      return Response.json(answer(path));
    },
    async () => "token",
  );
}

const passed = { status: "success", description: "passed with main tip" };
const ref = { project: "club", repo: "app", number: 3 };

describe("the check of a pull request, as Gitea holds it", () => {
  it.each([
    [[passed], { ok: true }],
    [[null, passed], { ok: false, reason: "The check is on an older commit" }],
    [[null, null], { ok: false, reason: "It has not been checked" }],
    [
      [{ status: "failure", description: "conflicts with main tip" }],
      { ok: false, reason: "It conflicts with main" },
    ],
  ])("of the commits %j gives %j", async (commits, verdict) => {
    await expect(loadApproval(club(...commits), ref)).resolves.toMatchObject({ verdict });
  });
});

type Fake = {
  body?: string;
  draft?: boolean;
  head?: string;
  story?: string;
  // who opened it; "developer" is who is logged in
  author?: string;
  // what its next answers say, before it says that it can be merged
  mergeable?: boolean[];
  // what Gitea answers with a refusal, by the end of the path that is changed
  refuses?: string;
};

// Gitea, which is outside the app, holding pull request 3 of club/app for story 4,
// with a passing check, and what was changed in it
function approving(fake: Fake = {}) {
  const { body = "For club/plan#4", draft, head, story, refuses } = fake;
  const mergeable = [...(fake.mergeable ?? [])];
  const changes: [string, string, unknown?][] = [];
  const columns = ["Todo", "In progress", "To test", "Done"].map((title, index) => ({
    id: index + 1,
    title,
  }));
  const answer = (path: string) => {
    if (path === "/user") return { login: "developer" };
    if (path === "/repos/club/app/pulls/3") {
      return {
        ...pull,
        mergeable: mergeable.shift() ?? true,
        draft: draft ?? false,
        title: "feat: pay",
        body,
        head: { sha: head ?? "abc" },
        base: { ref: "main" },
        user: { login: fake.author ?? "agent" },
      };
    }
    if (path === "/repos/club/app/branches/main") return { commit: { id: "tip" } };
    if (path.startsWith("/repos/club/app/statuses/")) {
      return [{ id: 1, context: "just lint and test", ...passed }];
    }
    const issue = path.match(/^\/repos\/club\/plan\/issues\/(\d)$/);
    if (issue) return { id: Number(issue[1]) * 10, state: story ?? "open" };
    if (path === "/orgs/club/projects") return [{ id: 9, title: "Stories" }];
    if (path === "/orgs/club/projects/9/columns") return columns;
    if (/^\/orgs\/club\/projects\/9\/columns\/\d\/issues$/.test(path)) return [];
    throw new Error(`not expected: ${path}`);
  };
  const gitea = createGitea(
    async (input, init) => {
      const path = new URL(String(input), "http://interface.test").pathname.replace("/api/v1", "");
      if (!init?.method) return Response.json(answer(path));
      if (refuses && path.endsWith(refuses)) {
        return Response.json({ message: "Gitea says no" }, { status: 405 });
      }
      changes.push([init.method, path, init.body && JSON.parse(String(init.body))]);
      return new Response(null, { status: 204 });
    },
    async () => "token",
  );
  return { gitea, changes };
}

const shown = { ...ref, title: "feat: pay", head: "abc" };
const reviewed = [
  "POST",
  "/repos/club/app/pulls/3/reviews",
  { event: "APPROVED", commit_id: "abc" },
];
const merged = (message: string) => [
  "POST",
  "/repos/club/app/pulls/3/merge",
  {
    Do: "squash",
    MergeTitleField: "feat: pay (#3)",
    MergeMessageField: message,
    head_commit_id: "abc",
    delete_branch_after_merge: true,
  },
];
const moved = (story: number) => [
  "POST",
  `/orgs/club/projects/9/columns/3/issues/${story * 10}`,
  undefined,
];

describe("approving a pull request", () => {
  it("reviews it, squash-merges it and then moves its story's card to To test", async () => {
    const { gitea, changes } = approving();
    await expect(approve(gitea, shown, "Members can pay.")).resolves.toEqual([
      { step: "Approve the pull request", status: "done" },
      { step: "Squash-merge into main and remove the branch", status: "done" },
      { step: "Move story 4 to To test", story: 4, status: "done" },
    ]);
    // nothing else: the story stays open
    expect(changes).toEqual([reviewed, merged("Members can pay."), moved(4)]);
  });

  // as skali-work pr merged reads them
  it("moves every story that the pull request is for", async () => {
    const { gitea, changes } = approving({ body: "For club/plan#4\r\nFor club/plan#5" });
    await approve(gitea, shown, "");
    expect(changes.slice(2)).toEqual([moved(4), moved(5)]);
  });

  it.each([{ story: "closed" }, { body: "For other/plan#4" }])(
    "moves no card with %j",
    async (fake) => {
      const { gitea, changes } = approving(fake);
      await expect(approve(gitea, shown, "")).resolves.toHaveLength(2);
      expect(changes).toEqual([reviewed, merged("")]);
    },
  );

  it.each([
    [{ draft: true }, "It is a draft"],
    [{ head: "def" }, "A commit was pushed after you opened this"],
  ])("is refused, and changes nothing, when it has become %j", async (fake, refusal) => {
    const { gitea, changes } = approving(fake);
    await expect(approve(gitea, shown, "")).rejects.toThrow(refusal);
    expect(changes).toEqual([]);
  });
});

describe("when a step of approving fails", () => {
  const no = "Gitea says no";

  it.each([
    ["/reviews", ["failed", "not done", "not done"], 0],
    ["/merge", ["done", "failed", "not done"], 1],
    ["/issues/40", ["done", "done", "failed"], 2],
  ])("at %s, says which were done and does no more", async (refuses, statuses, changed) => {
    const { gitea, changes } = approving({ refuses });
    const results = await approve(gitea, shown, "");
    expect(results.map((result) => result.status)).toEqual(statuses);
    expect(results.find((result) => result.status === "failed")!.error).toBe(no);
    // nothing is tried again
    expect(changes).toHaveLength(changed);
  });
});

// Gitea refuses the review of whoever opened the pull request
describe("a pull request that whoever is logged in opened", () => {
  it("cannot be approved, though its check passed", async () => {
    const { gitea } = approving({ author: "developer" });
    await expect(loadApproval(gitea, ref)).resolves.toMatchObject({
      verdict: { ok: false, reason: "It is your own pull request" },
    });
  });
});

// Gitea calls a pull request not mergeable while it looks for conflicts anew,
// which it does for each open one after a merge
describe("right after a merge, when Gitea has not looked for conflicts yet", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("does not say that the pull request conflicts with main", async () => {
    const { gitea } = approving({ mergeable: [false, false] });
    const loaded = loadApproval(gitea, ref);
    await vi.runAllTimersAsync();
    await expect(loaded).resolves.toMatchObject({ verdict: { ok: true } });
  });

  it("still says so when it really conflicts", async () => {
    const { gitea } = approving({ mergeable: Array<boolean>(20).fill(false) });
    const loaded = loadApproval(gitea, ref);
    await vi.runAllTimersAsync();
    await expect(loaded).resolves.toMatchObject({
      verdict: { ok: false, reason: "It conflicts with main" },
    });
  });
});

describe("the commit message that is offered", () => {
  const summary = "Members pay by bank transfer.\n\nThe file comes every night,\n**once**.";

  it.each([
    "## Acceptance criteria",
    "- **Pays.** Done in abc.",
    "* a list",
    "1. a list",
    "![screenshot](shot.png)",
    "[![screenshot](shot.png)](shot.png)",
    '<img src="shot.png">',
    "| a | table |",
    "```\ncode\n```",
    "> a quote",
  ])("starts with the text of the pull request before %j", async (rest) => {
    const body = `${summary}\n\n${rest}\n\n## Choices to look at\n\nFor club/plan#4`;
    const { gitea } = approving({ body: body.replaceAll("\n", "\r\n") });
    await expect(loadApproval(gitea, ref)).resolves.toMatchObject({
      summary: `${summary}\n\nFor club/plan#4`,
    });
  });

  it("is all of a text that is only paragraphs", async () => {
    const { gitea } = approving({ body: "#4 is why.\n\nFor club/plan#4\n" });
    await expect(loadApproval(gitea, ref)).resolves.toMatchObject({
      summary: "#4 is why.\n\nFor club/plan#4",
    });
  });

  it.each([
    ["Pays.\n- a list\nFor club/plan#4", "Pays.\n\nFor club/plan#4"],
    ["Pays.\nFor club/plan#4", "Pays.\n\nFor club/plan#4"],
    ["For club/plan#4\n\nPays.\n\n- a list", "Pays.\n\nFor club/plan#4"],
    [
      "Pays.\n\n- a list\n\nFor club/plan#4\nFor club/plan#5",
      "Pays.\n\nFor club/plan#4\nFor club/plan#5",
    ],
    ["- a list\n\nFor club/plan#4", "For club/plan#4"],
  ])("ends with the line for its story, after a blank line: %j", async (body, summary) => {
    const { gitea } = approving({ body });
    await expect(loadApproval(gitea, ref)).resolves.toMatchObject({ summary });
  });

  it.each([
    [
      "## Summary\n\nPays by bank,\nevery night.\n\nMore.\n\nFor club/plan#4",
      "Pays by bank,\nevery night.",
    ],
    ["## Summary\r\nPays.\r\n- a list\r\nFor club/plan#4", "Pays."],
    [
      "# Title\n\n## Summary\n\n- a list\n  that goes on\n\n  and on\n\n## Why\n\nPays.\n\nFor club/plan#4",
      "Pays.",
    ],
    ["## Summary\n\n```\ncode\n\nmore code\n```\n\nPays.\n\nFor club/plan#4", "Pays."],
    ["<!-- say what\n\nit does -->\n## Summary\n\nPays.\n\nFor club/plan#4", "Pays."],
  ])("is the first paragraph of %j, which does not open with one", async (body, paragraph) => {
    const { gitea } = approving({ body });
    await expect(loadApproval(gitea, ref)).resolves.toMatchObject({
      summary: `${paragraph}\n\nFor club/plan#4`,
    });
  });
  // the dialog then has an empty field to write in
  it.each(["", "## Summary", "- a list\n\n![shot](shot.png)"])(
    "is empty for %j, which has no paragraph and no line for a story",
    async (body) => {
      const { gitea } = approving({ body });
      await expect(loadApproval(gitea, ref)).resolves.toMatchObject({ summary: "" });
    },
  );
  const generated = "🤖 Generated with [Claude Code](https://claude.com/claude-code)";
  const designed = "Frontend designed with the frontend-design skill.";

  it.each([
    `## Summary\n\n- a list\n\n${generated}\n\nFor club/plan#4`,
    `## Summary\n\n${designed}\n\nFor club/plan#4\n\nGenerated with Claude Code`,
    `For club/plan#4\n\n${designed}\n${generated}`,
  ])("is only the line for the story when %j has nothing else but footers", async (body) => {
    const { gitea } = approving({ body });
    await expect(loadApproval(gitea, ref)).resolves.toMatchObject({ summary: "For club/plan#4" });
  });

  it("is a paragraph after a footer, not the footer", async () => {
    const { gitea } = approving({ body: `## Summary\n\n${designed}\nPays.\n${generated}` });
    await expect(loadApproval(gitea, ref)).resolves.toMatchObject({ summary: "Pays." });
  });
});

import { describe, expect, it } from "vitest";
import { createGitea } from "../api/gitea";
import recorded from "../test/fixtures/inbox.json";
import { loadInbox } from "./inbox";

type Project = keyof typeof recorded.boards;

// Gitea, which is outside the app, answering with what it said about two projects
function answer(url: URL) {
  const path = url.pathname.replace("/api/v1", "");
  if (path === "/repos/issues/search") {
    const type = url.searchParams.get("type");
    const state = url.searchParams.get("state");
    if (type === "issues" && state === "open") return recorded["issues-open"];
    if (type === "pulls" && state === "open") return recorded["pulls-open"];
    if (type === "pulls" && state === "closed") return recorded["pulls-closed"];
  }
  const board = path.match(/^\/orgs\/(\w+)\/projects(?:\/1\/columns(?:\/(\d+)\/issues)?)?$/);
  if (board) {
    const columns = recorded.boards[board[1] as Project];
    if (path.endsWith("/projects")) return [{ id: 1, title: "Stories" }];
    if (path.endsWith("/columns")) return columns;
    return columns.find((column) => column.id === Number(board[2]))!.issues;
  }
  throw new Error(`not recorded: ${path}${url.search}`);
}

// Gitea, and what was asked of it
function recordedGitea() {
  const asked: URL[] = [];
  const gitea = createGitea(
    async (input) => {
      const url = new URL(String(input), "http://interface.test");
      asked.push(url);
      return Response.json(answer(url));
    },
    async () => "token",
  );
  return { gitea, asked };
}

const read = async (projects = ["club", "demo"]) =>
  (await loadInbox(recordedGitea().gitea, projects)).map(
    ({ kind, project, story, title, pull }) => [kind, project, story, title, pull],
  );

describe("what needs the developer", () => {
  it("is the pull requests to approve, the stories to test and those sent back", async () => {
    expect(await read()).toEqual([
      ["approve", "club", 5, "Pay by bank transfer", { repo: "app", number: 1 }],
      ["approve", "club", 5, "Pay by bank transfer", { repo: "web", number: 4 }],
      ["test", "club", 4, "Pay with a real card", undefined],
      ["sent-back", "demo", 1, "Send the newsletter", undefined],
    ]);
  });

  it("is only that of the projects it is asked for", async () => {
    expect((await read(["demo"])).map(([kind]) => kind)).toEqual(["sent-back"]);
  });

  it("is read with one search per kind, and none per story", async () => {
    const { gitea, asked } = recordedGitea();
    await loadInbox(gitea, ["club", "demo"]);
    // the rest is each project's board
    const others = asked.filter((url) => !url.pathname.startsWith("/api/v1/orgs/"));
    expect(
      others
        .map((url) => `${url.searchParams.get("type")} ${url.searchParams.get("state")}`)
        .sort(),
    ).toEqual(["issues open", "pulls closed", "pulls open"]);
    expect(others.every((url) => url.pathname === "/api/v1/repos/issues/search")).toBe(true);
  });
});

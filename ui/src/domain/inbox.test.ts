import { afterEach, describe, expect, it, vi } from "vitest";
import { createGitea } from "../api/gitea";
import recorded from "../test/fixtures/inbox.json";
import { loadInbox } from "./inbox";

type Project = keyof typeof recorded.boards;

type Closed = (typeof recorded)["pulls-closed"][number] & { updated_at?: string };

// Gitea's search: what has changed since then, one page of it
function searched(pulls: Closed[], url: URL) {
  const since = url.searchParams.get("since");
  const limit = Number(url.searchParams.get("limit"));
  const page = Number(url.searchParams.get("page"));
  return pulls
    .filter(
      (pull) => !since || !pull.updated_at || Date.parse(pull.updated_at) >= Date.parse(since),
    )
    .slice((page - 1) * limit, page * limit);
}

// Gitea, which is outside the app, answering with what it said about two projects
function answer(url: URL, closed: Closed[]) {
  const path = url.pathname.replace("/api/v1", "");
  if (path === "/repos/issues/search") {
    const type = url.searchParams.get("type");
    const state = url.searchParams.get("state");
    if (type === "issues" && state === "open") return recorded["issues-open"];
    if (type === "pulls" && state === "open") return recorded["pulls-open"];
    if (type === "pulls" && state === "closed") return searched(closed, url);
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
function recordedGitea(closed: Closed[] = recorded["pulls-closed"]) {
  const asked: URL[] = [];
  const gitea = createGitea(
    async (input) => {
      const url = new URL(String(input), "http://interface.test");
      asked.push(url);
      return Response.json(answer(url, closed));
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

describe("the closed pull requests", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // more than one page of them, none changed within the bound
  const old = Array.from({ length: 60 }, (_, at) => ({
    ...recorded["pulls-closed"][0],
    number: 100 + at,
    updated_at: "2026-01-01T12:00:00Z",
  }));

  it("are read only when they changed in the last 90 days", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-30T12:00:00Z") });
    const { gitea, asked } = recordedGitea([...recorded["pulls-closed"], ...old]);
    await loadInbox(gitea, ["club", "demo"]);
    const closed = asked.filter((url) => url.searchParams.get("state") === "closed");
    expect(
      closed.map((url) => [url.searchParams.get("since"), url.searchParams.get("page")]),
    ).toEqual([["2026-10-01T12:00:00.000Z", "1"]]);
  });
});

describe("a story whose pull request was merged long ago", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const kindsAfter = async (days: number) => {
    vi.useFakeTimers({ now: new Date("2026-12-30T12:00:00Z") });
    const updated_at = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    const closed = recorded["pulls-closed"].map((pull) => ({ ...pull, updated_at }));
    const items = await loadInbox(recordedGitea(closed).gitea, ["club", "demo"]);
    return items.map((item) => item.kind);
  };

  it("is shown as before within the bound", async () => {
    expect(await kindsAfter(89)).toEqual(["approve", "approve", "test", "sent-back"]);
  });

  it("is not under Sent back beyond it, and the rest is as before", async () => {
    expect(await kindsAfter(91)).toEqual(["approve", "approve", "test"]);
  });
});

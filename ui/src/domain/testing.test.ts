import { describe, expect, it } from "vitest";
import { createGitea } from "../api/gitea";
import { fail, pass, testable } from "./testing";

const story = (state = "open", type = "story") => ({
  state,
  labels: [{ name: `type/${type}` }],
});

describe("a story can be passed or failed", () => {
  it("when its card is in To test", () => {
    expect(testable(story(), "to-test")).toBe(true);
  });

  // skali-work takes it; the interface shows it as Building, and offers nothing
  it("not when it is a manual test in In progress", () => {
    expect(testable(story("open", "test"), "in-progress")).toBe(false);
  });

  it.each(["in-progress", "todo", "done", undefined])("not when its card is in %s", (column) => {
    expect(testable(story(), column)).toBe(false);
  });

  it("not when it is closed", () => {
    expect(testable(story("closed"), "to-test")).toBe(false);
  });
});

type Fake = {
  state?: string;
  column?: string;
  blockers?: { number: number; title: string; state: string }[];
};

// Gitea, which is outside the app, holding story 4 of club, and what was
// changed in it
function club({ state = "open", column = "To test", blockers = [] }: Fake = {}) {
  const changes: [string, string, unknown?][] = [];
  const columns = ["Todo", "In progress", "To test", "Done"].map((title, index) => ({
    id: index + 1,
    title,
  }));
  const answer = (path: string) => {
    if (path === "/repos/club/plan/issues/4") return { id: 40, number: 4, state, labels: [] };
    if (path === "/repos/club/plan/issues/4/dependencies") {
      return blockers.map((blocker) => ({ ...blocker, html_url: "" }));
    }
    if (path === "/orgs/club/projects") return [{ id: 9, title: "Stories" }];
    if (path === "/orgs/club/projects/9/columns") return columns;
    const of = path.match(/^\/orgs\/club\/projects\/9\/columns\/(\d)\/issues$/);
    if (of) {
      return columns[Number(of[1]) - 1].title === column
        ? [{ number: 4, repository: { full_name: "club/plan" } }]
        : [];
    }
    throw new Error(`not expected: ${path}`);
  };
  const gitea = createGitea(
    async (input, init) => {
      const path = new URL(String(input), "http://interface.test").pathname.replace("/api/v1", "");
      if (!init?.method) return Response.json(answer(path));
      const body = init.body ? (JSON.parse(String(init.body)) as unknown) : undefined;
      changes.push(body === undefined ? [init.method, path] : [init.method, path, body]);
      return new Response(null, { status: 204 });
    },
    async () => "token",
  );
  return { gitea, changes };
}

const comment = (body: string) => ["POST", "/repos/club/plan/issues/4/comments", { body }];
const closed = ["PATCH", "/repos/club/plan/issues/4", { state: "closed" }];
const moved = (column: number) => ["POST", `/orgs/club/projects/9/columns/${column}/issues/40`];

describe("passing a story", () => {
  it("is refused, naming them, while stories that it is blocked by are open", async () => {
    const { gitea, changes } = club({
      blockers: [
        { number: 7, title: "Refunds", state: "open" },
        { number: 2, title: "Member table", state: "closed" },
        { number: 3, title: "Payment is taken twice", state: "open" },
      ],
    });
    await expect(pass(gitea, "club", 4, "Good.")).rejects.toThrow(
      "Story 4 builds on 3 Payment is taken twice and 7 Refunds, which must pass first.",
    );
    expect(changes).toEqual([]);
  });

  it("comments the note, closes the story and moves its card to Done", async () => {
    const { gitea, changes } = club();
    await pass(gitea, "club", 4, "Paid with my own card.");
    expect(changes).toEqual([comment("Paid with my own card."), closed, moved(4)]);
  });

  it.each([undefined, "", "  \n "])("adds no comment for the note %j", async (note) => {
    const { gitea, changes } = club();
    await pass(gitea, "club", 4, note);
    expect(changes).toEqual([closed, moved(4)]);
  });

  it.each([
    [{ state: "closed" }, "Story 4 is closed."],
    [{ column: "Todo" }, "Story 4 is not to be tested: its card is not in To test."],
  ])("is refused, and changes nothing, when it is %j", async (fake, refusal) => {
    const { gitea, changes } = club(fake);
    await expect(pass(gitea, "club", 4, "Good.")).rejects.toThrow(refusal);
    expect(changes).toEqual([]);
  });
});

describe("failing a story", () => {
  it("comments the note and moves its card to Todo, leaving it open", async () => {
    const { gitea, changes } = club();
    await fail(gitea, "club", 4, "The card was charged twice.");
    expect(changes).toEqual([comment("The card was charged twice."), moved(1)]);
  });

  it("is not held by a blocker", async () => {
    const { gitea, changes } = club({ blockers: [{ number: 3, title: "A bug", state: "open" }] });
    await fail(gitea, "club", 4, "Broken.");
    expect(changes).toEqual([comment("Broken."), moved(1)]);
  });

  it.each(["", "  \n "])("is refused, and changes nothing, with the note %j", async (note) => {
    const { gitea, changes } = club();
    await expect(fail(gitea, "club", 4, note)).rejects.toThrow("needs a note");
    expect(changes).toEqual([]);
  });

  it("is refused, and changes nothing, when it is not to be tested", async () => {
    const { gitea, changes } = club({ column: "Done" });
    await expect(fail(gitea, "club", 4, "Broken.")).rejects.toThrow("is not to be tested");
    expect(changes).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { createGitea } from "../api/gitea";
import columnIssues from "../test/fixtures/column-issues.json";
import columns from "../test/fixtures/columns.json";
import recorded from "../test/fixtures/order.json";
import { loadBlockers } from "./blockers";
import { chainOf, holdsBack, orderOf } from "./order";
import { loadStories } from "./stories";

// Gitea, which is outside the app, answering with a recorded plan whose stories
// wait on each other
function answer(path: string) {
  if (path === "/orgs/club/projects") return [{ id: 7, title: "Stories" }];
  if (path === "/orgs/club/projects/7/columns") return columns;
  const column = path.match(/^\/orgs\/club\/projects\/7\/columns\/(\d+)\/issues$/);
  if (column) return columnIssues[column[1] as keyof typeof columnIssues];
  if (path === "/repos/club/plan/issues") return recorded.issues;
  if (path.endsWith("/timeline")) return [];
  const story = path.match(/^\/repos\/club\/plan\/issues\/(\d+)\/dependencies$/);
  if (story) {
    return recorded.dependencies[story[1] as keyof typeof recorded.dependencies] ?? [];
  }
  throw new Error(`not recorded: ${path}`);
}

const gitea = createGitea(
  async (input) => {
    const { pathname } = new URL(String(input), "http://interface.test");
    return Response.json(answer(pathname.replace("/api/v1", "")));
  },
  async () => "token",
);

async function order() {
  const stories = await loadStories(gitea, "club");
  const numbers = stories.filter((story) => story.feature?.id === 1).map((story) => story.number);
  return orderOf("club", 1, stories, await loadBlockers(gitea, "club", numbers));
}

const numbers = (cards: { story: { number: number } }[]) => cards.map((card) => card.story.number);

describe("the order of work of a feature", () => {
  it("puts each story in the column after what still holds it back", async () => {
    const { columns } = await order();
    expect(columns.map((column) => [column.name, numbers(column.cards)])).toEqual([
      // a blocker that is shipped, or merged and in testing, holds nothing back
      ["Can start now", [4, 10, 16, 23, 25]],
      ["After those", [11, 22, 24]],
      ["Then", [12]],
      ["Last", [13, 14]],
    ]);
  });

  it("shows stories that wait on each other, and what waits on them, apart", async () => {
    const { stuck } = await order();
    expect(numbers(stuck)).toEqual([18, 19, 20, 21]);
  });

  it("says where a blocker is that is not in the feature", async () => {
    const { columns } = await order();
    const after = (number: number) =>
      columns.flatMap((column) => column.cards).find((card) => card.story.number === number)!.after;
    expect(after(22)).toEqual([{ number: 30, where: "F9" }]);
    expect(after(24)).toEqual([{ number: 3, where: "club/app" }]);
    expect(after(11)).toEqual([{ number: 10, where: null }]);
  });

  it("counts the stories without an order, and the shipped ones it leaves out", async () => {
    const { unordered, shipped } = await order();
    expect([unordered, shipped]).toEqual([1, 1]);
  });
});

describe("the chain of a story in the order of work", () => {
  async function chain(number: number) {
    const { columns, stuck } = await order();
    const cards = [...columns.flatMap((column) => column.cards), ...stuck];
    return [...chainOf(cards, number)].sort((a, b) => a - b);
  }

  it("is the story, what it builds on and what waits for it", async () => {
    expect(await chain(12)).toEqual([10, 11, 12, 13, 14]);
    expect(await chain(4)).toEqual([4, 25]);
  });

  it("ends when stories wait on each other", async () => {
    expect(await chain(21)).toEqual([18, 19, 20, 21]);
  });
});

describe("whether a blocker holds a story back", () => {
  async function held(number: number, url = `http://gitea.test/club/plan/issues/${number}`) {
    const stories = new Map(
      (await loadStories(gitea, "club")).map((story) => [story.number, story]),
    );
    const status = stories.get(number)?.status;
    return { status, held: holdsBack("club", { number, title: "", url, open: true }, stories) };
  }

  it("does until its work is merged, as for skali-work", async () => {
    expect(await held(10)).toEqual({ status: "open", held: true });
    expect(await held(4)).toEqual({ status: "to-test", held: false });
    expect(await held(15)).toEqual({ status: "done", held: false });
  });

  it("goes by the issue's state for one in another repo", async () => {
    const other = await held(4, "http://gitea.test/club/app/issues/4");
    expect(other.held).toBe(true);
  });
});

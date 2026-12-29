import { describe, expect, it } from "vitest";
import { createGitea } from "../api/gitea";
import dependencies from "../test/fixtures/dependencies.json";
import { loadBlockers } from "./blockers";

// Gitea, which is outside the app: what each story of club/plan depends on
const gitea = createGitea(
  async (input) => {
    const { pathname } = new URL(String(input), "http://interface.test");
    const story = pathname.match(/\/repos\/club\/plan\/issues\/(\d+)\/dependencies$/)![1];
    return Response.json(dependencies[story as keyof typeof dependencies]);
  },
  async () => "token",
);

const blockers = await loadBlockers(gitea, "club", [1, 3, 5]);

describe("what a story is blocked by", () => {
  it("is the story that it depends on, open when that one is", () => {
    expect(blockers.get(5)).toEqual([
      {
        number: 3,
        title: "Payment is taken twice",
        url: "http://skali-gitea.localhost:3000/club/plan/issues/3",
        open: true,
      },
    ]);
  });

  it("is not open when the story it depends on is closed", () => {
    expect(blockers.get(1)!.map((blocker) => [blocker.number, blocker.open])).toEqual([[2, false]]);
  });

  it("is nothing for a story that depends on none", () => {
    expect(blockers.get(3)).toEqual([]);
  });
});

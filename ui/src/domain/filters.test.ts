import { describe, expect, it } from "vitest";
import { filterStories } from "./filters";
import type { Story } from "./stories";

const signUp = { id: 1, title: "Members can sign up" };
const payments = { id: 2, title: "Members can pay" };

const story = (number: number, rest: Partial<Story>): Story => ({
  number,
  title: `Story ${number}`,
  status: "open",
  testable: false,
  type: "story",
  repo: "app",
  feature: signUp,
  assignee: null,
  ...rest,
});

const stories = [
  story(1, {}),
  story(2, { type: "bug" }),
  story(3, { repo: "web", feature: payments }),
  story(4, { repo: "web", type: "test" }),
  story(5, { type: null, repo: null, feature: null }),
];

const numbers = (filters: Parameters<typeof filterStories>[1]) =>
  filterStories(stories, filters).map((story) => story.number);

describe("the filters", () => {
  it("keep every story when none is set", () => {
    expect(numbers({})).toEqual([1, 2, 3, 4, 5]);
  });

  it("narrow by feature", () => {
    expect(numbers({ feature: 2 })).toEqual([3]);
  });

  it("narrow by repo", () => {
    expect(numbers({ repo: "web" })).toEqual([3, 4]);
  });

  it.each([
    ["story", [1, 3]],
    ["bug", [2]],
    ["test", [4]],
  ] as const)("narrow by the type %s", (type, expected) => {
    expect(numbers({ type })).toEqual(expected);
  });

  it("can be combined", () => {
    expect(numbers({ feature: 1, repo: "web", type: "test" })).toEqual([4]);
    expect(numbers({ feature: 2, type: "bug" })).toEqual([]);
  });
});

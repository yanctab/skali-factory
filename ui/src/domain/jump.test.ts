import { describe, expect, it } from "vitest";
import { jump, type Entry } from "./jump";

const story = (number: number, title: string): Entry => ({
  kind: "story",
  number,
  title,
  project: "club",
  to: `/club/stories?story=${number}`,
});

const entries: Entry[] = [
  story(1, "Sign-up form"),
  story(12, "Pay by bank transfer"),
  story(2, "Send the 12 reminders"),
  { kind: "feature", number: 2, title: "Members can pay", project: "club", to: "/club/features/2" },
  { kind: "project", number: null, title: "club", project: "club", to: "/club" },
];

const found = (query: string) =>
  jump(entries, query).map((group) => [group.name, group.entries.map((entry) => entry.title)]);

describe("jump", () => {
  it("finds by the words of a title, in any order and case", () => {
    expect(found("TRANSFER bank")).toEqual([["Stories", ["Pay by bank transfer"]]]);
  });

  it("finds by number, the number itself first", () => {
    expect(found("1")).toEqual([
      ["Stories", ["Sign-up form", "Pay by bank transfer", "Send the 12 reminders"]],
    ]);
    expect(found("12")).toEqual([["Stories", ["Pay by bank transfer", "Send the 12 reminders"]]]);
  });

  it("takes F before a number as a feature's", () => {
    expect(found("f2")).toEqual([["Features", ["Members can pay"]]]);
  });

  it("finds a story and a feature with the same number", () => {
    expect(found("2").map(([name]) => name)).toEqual(["Stories", "Features"]);
  });

  it("shows the stories that are going on and the projects with nothing typed", () => {
    const going: Entry = { ...story(3, "Read the bank file"), status: "review" };
    expect(
      jump([...entries, going], " ").map((g) => g.entries.map((entry) => entry.title)),
    ).toEqual([["Read the bank file"], ["club"]]);
  });

  it("finds a project by its name", () => {
    expect(found("clu")).toEqual([["Projects", ["club"]]]);
  });
});

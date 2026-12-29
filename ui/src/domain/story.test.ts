import { describe, expect, it } from "vitest";
import { labelWords } from "./story";

describe("a label of a story", () => {
  it.each([
    ["repo/web", "web"],
    ["type/story", "Story"],
    ["type/bug", "Bug"],
    ["type/test", "Test by hand"],
    ["urgent", "urgent"],
  ])("%s reads %s", (label, words) => {
    expect(labelWords(label)).toBe(words);
  });
});

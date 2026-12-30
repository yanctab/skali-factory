import { expect, test } from "vitest";
import { inboxInterval } from "./refresh";

test("Needs you is read every 15 seconds while the tab is visible", () => {
  expect(inboxInterval(true)).toBe(15_000);
});

test("a hidden tab reads it once a minute, for the count in its title", () => {
  expect(inboxInterval(false)).toBe(60_000);
});

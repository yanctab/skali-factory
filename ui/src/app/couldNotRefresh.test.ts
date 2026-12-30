import { describe, expect, test } from "vitest";
import { couldNotRefresh } from "./couldNotRefresh";

// local time, as the developer reads it
const now = new Date(2026, 11, 30, 15, 0).getTime();
const error = new Error("Gitea is away");

describe("what is said when a refresh failed", () => {
  test("says when what is shown was read", () => {
    const read = new Date(2026, 11, 30, 14, 2).getTime();
    expect(couldNotRefresh(read, error, now)).toBe(
      "Could not refresh, showing what was read at 14:02: Gitea is away",
    );
  });

  test("says the day too when that was not today", () => {
    const read = new Date(2026, 11, 29, 23, 59).getTime();
    expect(couldNotRefresh(read, error, now)).toBe(
      "Could not refresh, showing what was read on 29 Dec 2026 at 23:59: Gitea is away",
    );
  });
});

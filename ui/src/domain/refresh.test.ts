import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { expect, test } from "vitest";
import { inboxInterval, readAnew } from "./refresh";

test("Needs you is read every 15 seconds while the tab is visible", () => {
  expect(inboxInterval(true)).toBe(15_000);
});

test("a hidden tab reads it once a minute, for the count in its title", () => {
  expect(inboxInterval(false)).toBe(60_000);
});

test("an action waits for what is read anew, but not for a check of a pull request", async () => {
  const queries = new QueryClient();
  // what two views on the page have read, and what reading it anew answers
  const shown = (key: string, queryFn: () => Promise<string>) => {
    queries.setQueryData([key], "before");
    new QueryObserver(queries, { queryKey: [key], queryFn, staleTime: Infinity }).subscribe(
      () => {},
    );
  };
  shown("inbox", async () => "after");
  // as long as the one of a pull request that conflicts, or longer
  shown("approval", () => new Promise(() => {}));
  await readAnew(queries);
  expect(queries.getQueryData(["inbox"])).toBe("after");
});

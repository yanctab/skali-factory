import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import type { Gitea } from "../api/gitea";
import { ApproveButton } from "./Approve";

const pull = { project: "club", repo: "app", number: 1 };
const key = ["approval", "club", "app", 1];

// the button after these reads of the check, one after the other
async function after(...reads: ("passed" | "failed")[]) {
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  for (const read of reads) {
    await queries.prefetchQuery({
      queryKey: key,
      queryFn: () =>
        read === "passed" ? { verdict: { ok: true } } : Promise.reject(new Error("Gitea is away")),
    });
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={queries}>
      <ApproveButton gitea={{} as Gitea} pull={pull} onApprove={() => {}} />
    </QueryClientProvider>,
  );
}

const off = /<button[^>]* disabled=""/;

describe("a check that could not be read anew", () => {
  test("is said above the button", async () => {
    expect(await after("passed", "failed")).toMatch(
      /role="alert".*Could not refresh, showing what was read at \d\d:\d\d: Gitea is away.*<button/,
    );
  });

  test("turns the button off", async () => {
    expect(await after("passed", "failed")).toMatch(off);
  });

  // what a screen reader reads with the button
  test("is the button's description", async () => {
    const shown = await after("passed", "failed");
    const id = /<button[^>]* aria-describedby="([^"]+)"/.exec(shown)?.[1];
    expect(shown).toContain(`<div id="${id}"><div role="alert"`);
  });

  test("leaves the button on again once a later read succeeds", async () => {
    const shown = await after("passed", "failed", "passed");
    expect(shown).not.toMatch(off);
    expect(shown).not.toContain("Could not refresh");
  });
});

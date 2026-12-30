import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { ReadView } from "./ReadView";

// read once, at 14:02 today, and not since
const readAt = new Date(new Date().setHours(14, 2, 0, 0)).getTime();
const failed = { error: new Error("Gitea is away"), refetch: () => {}, dataUpdatedAt: readAt };
const neverRead = { ...failed, dataUpdatedAt: 0 };

const view = (data: string[] | undefined, read: typeof failed | { error: null }) =>
  renderToStaticMarkup(
    <ReadView
      data={data}
      reads={[{ what: "The stories", query: { ...failed, ...read } }]}
      loading={<p>Loading.</p>}
    >
      {(stories) => <ul>{stories}</ul>}
    </ReadView>,
  );

describe("a view whose refresh failed", () => {
  test("keeps what it last read, with the error above it", () => {
    expect(view(["Sign-up form"], failed)).toMatch(
      /role="alert".*Could not refresh, showing what was read at 14:02: Gitea is away.*<ul>Sign-up form<\/ul>/,
    );
  });
});

describe("a view whose refresh succeeded again", () => {
  test("shows what was read, and no error", () => {
    expect(view(["Member table"], { error: null })).toBe("<ul>Member table</ul>");
  });
});

describe("a view that has never read anything", () => {
  test("shows that it could not be read, on its own", () => {
    const shown = view(undefined, neverRead);
    expect(shown).toContain("The stories could not be read: Gitea is away");
    expect(shown).not.toContain("Loading.");
  });

  test("says that it is reading, while nothing has gone wrong", () => {
    expect(view(undefined, { error: null })).toBe("<p>Loading.</p>");
  });
});

describe("a view with a part that has never been read", () => {
  test("says which part could not be read", () => {
    expect(view(["Member table"], neverRead)).toContain(
      "The stories could not be read: Gitea is away",
    );
  });
});

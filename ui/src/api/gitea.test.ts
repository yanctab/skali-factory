import { describe, expect, it } from "vitest";
import { createGitea } from "./gitea";

// Gitea, which is outside the app
const answering = (response: () => Response) =>
  createGitea(
    async () => response(),
    async () => "token",
  );

const refused = () => Response.json({ message: "token does not have the scope" }, { status: 403 });

describe("an error from Gitea", () => {
  it.each(["get", "list", "find"] as const)(
    "is thrown by %s with Gitea's message",
    async (method) => {
      await expect(answering(refused)[method]("/user")).rejects.toThrow(
        "token does not have the scope",
      );
    },
  );

  it("names the status when there is no message", async () => {
    const gitea = answering(() => new Response("bad gateway", { status: 502 }));
    await expect(gitea.get("/user")).rejects.toThrow("502");
  });
});

describe("a list", () => {
  const one = (id: number) => ({ id });
  const full = Array.from({ length: 50 }, (_, index) => one(index));
  const paged = (...pages: unknown[]) => answering(() => Response.json(pages.shift()));

  it("is every page of it", async () => {
    await expect(paged(full, [one(50)]).list("/things")).resolves.toEqual([...full, one(50)]);
  });

  // as Gitea answers for the timeline of a story with no events
  it("is empty when Gitea answers null", async () => {
    await expect(paged(null).list("/things")).resolves.toEqual([]);
  });
});

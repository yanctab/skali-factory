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

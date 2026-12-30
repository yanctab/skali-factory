import { describe, expect, it } from "vitest";
import { createGitea } from "../api/gitea";
import { requestChanges } from "./requestChanges";

type Fake = {
  title?: string;
  state?: string;
  // the method of the change that Gitea refuses
  refuses?: string;
};

// Gitea, which is outside the app, holding pull request 3 of club/app, and what
// was changed in it
function club({ title = "feat: pay", state = "open", refuses }: Fake = {}) {
  const changes: [string, string, unknown][] = [];
  const gitea = createGitea(
    async (input, init) => {
      const path = new URL(String(input), "http://interface.test").pathname.replace("/api/v1", "");
      if (!init?.method) {
        if (path !== "/repos/club/app/pulls/3") throw new Error(`not expected: ${path}`);
        return Response.json({ title, state, draft: title.startsWith("WIP:") });
      }
      if (init.method === refuses) {
        return Response.json({ message: "Gitea says no" }, { status: 403 });
      }
      changes.push([init.method, path, JSON.parse(String(init.body))]);
      return new Response(null, { status: 204 });
    },
    async () => "token",
  );
  return { gitea, changes };
}

const ref = { project: "club", repo: "app", number: 3 };
const reviewed = [
  "POST",
  "/repos/club/app/pulls/3/reviews",
  { event: "REQUEST_CHANGES", body: "Show the year." },
];
// what `gt pr ready --undo` sends
const drafted = ["PATCH", "/repos/club/app/pulls/3", { title: "WIP: feat: pay" }];

describe("requesting changes on a pull request", () => {
  it("reviews it with the comment and then turns it into a draft", async () => {
    const { gitea, changes } = club();
    await expect(requestChanges(gitea, ref, "Show the year.")).resolves.toEqual([
      { step: "Send the review that requests changes", status: "done" },
      { step: "Set the pull request back to draft", status: "done" },
    ]);
    expect(changes).toEqual([reviewed, drafted]);
  });

  // as `gt pr ready --undo` leaves it
  it("only reviews one that is a draft by now", async () => {
    const { gitea, changes } = club({ title: "WIP: feat: pay" });
    await requestChanges(gitea, ref, "Show the year.");
    expect(changes).toEqual([reviewed]);
  });

  it.each([
    [{}, " \n", "Write what the agent should change"],
    [{ state: "closed" }, "Show the year.", "It is not open"],
  ])("is refused, and changes nothing, with %j and %j", async (fake, comment, refusal) => {
    const { gitea, changes } = club(fake);
    await expect(requestChanges(gitea, ref, comment)).rejects.toThrow(refusal);
    expect(changes).toEqual([]);
  });
});

describe("when a step of requesting changes fails", () => {
  it.each([
    ["POST", ["failed", "not done"], []],
    ["PATCH", ["done", "failed"], [reviewed]],
  ])("at %s, says which were done and does no more", async (refuses, statuses, done) => {
    const { gitea, changes } = club({ refuses });
    const results = await requestChanges(gitea, ref, "Show the year.");
    expect(results.map((result) => result.status)).toEqual(statuses);
    expect(results.find((result) => result.status === "failed")!.error).toBe("Gitea says no");
    expect(changes).toEqual(done);
  });
});

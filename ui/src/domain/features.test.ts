import { describe, expect, it } from "vitest";
import { createGitea } from "../api/gitea";
import issues from "../test/fixtures/issues.json";
import milestones from "../test/fixtures/milestones.json";
import { features, loadFeatures } from "./features";

const [signUp, invoices] = [1, 2].map((id) =>
  features(milestones, issues).find((feature) => feature.id === id)!,
);

describe("a feature", () => {
  it("has its stories done of all", () => {
    expect([signUp.done, signUp.total]).toEqual([1, 6]);
  });

  it("has the repos of its stories, the done ones too", () => {
    expect(signUp.repos).toEqual(["app", "web"]);
  });

  it("has the time of its last update", () => {
    expect(signUp.updated).toBe("2026-12-29T10:20:01Z");
  });

  it("without stories has 0 of 0 and no repos", () => {
    expect([invoices.done, invoices.total, invoices.repos]).toEqual([0, 0, []]);
  });
});

describe("the features of a project", () => {
  it("are all its milestones, the last updated first", () => {
    expect(features([...milestones].reverse(), issues).map((feature) => feature.title)).toEqual([
      "Members can sign up",
      "Invoices by email",
    ]);
  });

  it("are read from the plan repo, with closed milestones and stories", async () => {
    // Gitea, which is outside the app: without state=all it leaves out what is closed
    const gitea = createGitea(
      async (input) => {
        const url = new URL(String(input), "http://interface.test");
        if (url.searchParams.get("state") !== "all") return Response.json([]);
        const list = url.pathname.endsWith("/repos/club/plan/milestones") ? milestones : issues;
        return Response.json(list);
      },
      async () => "token",
    );
    const read = await loadFeatures(gitea, "club");
    expect(read.map((feature) => [feature.title, feature.repos])).toEqual([
      ["Members can sign up", ["app", "web"]],
      ["Invoices by email", []],
    ]);
  });
});

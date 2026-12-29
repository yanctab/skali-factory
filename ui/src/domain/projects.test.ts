import { describe, expect, it } from "vitest";
import { createGitea } from "../api/gitea";
import { loadProjects, projects } from "./projects";

const plan = (org: string) => ({ name: "plan", owner: { login: org } });

describe("the projects", () => {
  it("are the organisations that have a plan repo", () => {
    expect(projects([{ name: "club" }, { name: "notes" }], [plan("club")])).toEqual([
      { name: "club", madeUp: false },
    ]);
  });

  it("mark demo as made-up data", () => {
    expect(projects([{ name: "demo" }], [plan("demo")])).toEqual([{ name: "demo", madeUp: true }]);
  });

  it("include those after the first page of organisations", async () => {
    const orgs = Array.from({ length: 51 }, (_, i) => ({ name: `org-${i}` }));
    // Gitea, which is outside the app
    const gitea = createGitea(
      async (input) => {
        const url = new URL(String(input), "http://interface.test");
        const repo = url.pathname.match(/\/repos\/(.+)\/plan$/);
        if (repo) return Response.json(plan(repo[1]));
        const page = Number(url.searchParams.get("page"));
        return Response.json(orgs.slice((page - 1) * 50, page * 50));
      },
      async () => "token",
    );
    expect(await loadProjects(gitea)).toHaveLength(51);
  });
});

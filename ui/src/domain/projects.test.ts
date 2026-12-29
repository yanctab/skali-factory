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

  // Gitea, which is outside the app: each organisation has the repos given here
  const giteaWith = (orgs: { name: string }[], reposOf: (org: string) => Response) =>
    createGitea(
      async (input) => {
        const url = new URL(String(input), "http://interface.test");
        const repos = url.pathname.match(/\/orgs\/(.+)\/repos$/);
        if (repos) return reposOf(repos[1]);
        const page = Number(url.searchParams.get("page"));
        return Response.json(orgs.slice((page - 1) * 50, page * 50));
      },
      async () => "token",
    );

  it("include those after the first page of organisations", async () => {
    const orgs = Array.from({ length: 51 }, (_, i) => ({ name: `org-${i}` }));
    const gitea = giteaWith(orgs, (org) => Response.json([plan(org)]));
    expect(await loadProjects(gitea)).toHaveLength(51);
  });

  it("are not read when the repos of an organisation cannot be", async () => {
    const gitea = giteaWith([{ name: "club" }], () =>
      Response.json({ message: "database is locked" }, { status: 500 }),
    );
    await expect(loadProjects(gitea)).rejects.toThrow("database is locked");
  });
});

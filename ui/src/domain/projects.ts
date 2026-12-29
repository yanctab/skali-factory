import type { Gitea } from "../api/gitea";

export type Project = { name: string; madeUp: boolean };

type Org = { name: string };
type Repo = { name: string; owner: { login: string } };

// A project is an organisation with a plan repo.
export function projects(orgs: Org[], repos: Repo[]): Project[] {
  const planned = new Set(
    repos.filter((repo) => repo.name === "plan").map((repo) => repo.owner.login),
  );
  return orgs
    .filter((org) => planned.has(org.name))
    .map((org) => ({ name: org.name, madeUp: org.name === "demo" }));
}

export async function loadProjects(gitea: Gitea) {
  const orgs = await gitea.list<Org>("/user/orgs");
  // the list of repos, and not the plan itself: asking for a repo that is not
  // there is a 404, which the browser logs as an error
  const repos = await Promise.all(orgs.map((org) => gitea.list<Repo>(`/orgs/${org.name}/repos`)));
  return projects(orgs, repos.flat());
}

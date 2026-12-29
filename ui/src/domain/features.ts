import type { Gitea } from "../api/gitea";

export type Feature = {
  id: number;
  title: string;
  done: number;
  total: number;
  repos: string[];
  updated: string;
};

export type Milestone = {
  id: number;
  title: string;
  open_issues: number;
  closed_issues: number;
  updated_at: string;
};

export type Story = { milestone: { id: number } | null; labels: { name: string }[] };

// the repo that a story changes, as its label says
export const repoOf = (story: Pick<Story, "labels">) =>
  story.labels.find((label) => label.name.startsWith("repo/"))?.name.slice("repo/".length);

// A feature is a milestone of the plan, and it counts and sorts as
// `skali-work feature list` does.
export function features(milestones: Milestone[], stories: Story[]): Feature[] {
  return milestones
    .map((milestone) => ({
      id: milestone.id,
      title: milestone.title,
      done: milestone.closed_issues,
      total: milestone.open_issues + milestone.closed_issues,
      repos: [
        ...new Set(
          stories
            .filter((story) => story.milestone?.id === milestone.id)
            .flatMap((story) => repoOf(story) ?? []),
        ),
      ].sort(),
      updated: milestone.updated_at,
    }))
    .sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated));
}

export async function loadFeatures(gitea: Gitea, project: string) {
  const [milestones, stories] = await Promise.all([
    gitea.list<Milestone>(`/repos/${project}/plan/milestones?state=all`),
    gitea.list<Story>(`/repos/${project}/plan/issues?state=all&type=issues`),
  ]);
  return features(milestones, stories);
}

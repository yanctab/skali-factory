import type { Gitea } from "../api/gitea";

// a story that comes before another, as Gitea's dependencies of an issue say
export type Blocker = { number: number; title: string; url: string; open: boolean };

type Dependency = { number: number; title: string; html_url: string; state: string };

// what each of the stories is blocked by, the lowest number first
export async function loadBlockers(gitea: Gitea, project: string, stories: number[]) {
  return new Map(
    await Promise.all(
      stories.map(async (story) => {
        const dependencies = await gitea.list<Dependency>(
          `/repos/${project}/plan/issues/${story}/dependencies`,
        );
        const blockers: Blocker[] = dependencies
          .map(({ number, title, html_url, state }) => ({
            number,
            title,
            url: html_url,
            open: state === "open",
          }))
          .sort((a, b) => a.number - b.number);
        return [story, blockers] as const;
      }),
    ),
  );
}

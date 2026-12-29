import type { Gitea } from "../api/gitea";
import { pullsOf } from "./status";

// outdated: it passed, but with a main that has changed since
export type Check = "missing" | "running" | "failed" | "success" | "outdated";

export type CommitStatus = { id: number; context: string; status: string; description?: string };

// the name that `skali-work pr check` writes its status under
const checkName = "just lint and test";

// What the newest status of that name on a commit says. Its description ends
// with the commit of main that it was tested with, as `skali-work pr view` reads
// it; with no main to compare, a check that passed is passed.
export function checkOf(statuses: CommitStatus[], main?: string): Check {
  const newest = statuses
    .filter((status) => status.context === checkName)
    .sort((a, b) => b.id - a.id)[0];
  if (!newest) return "missing";
  if (newest.status === "pending") return "running";
  if (newest.status !== "success") return "failed";
  return main === undefined || (newest.description ?? "").endsWith(main) ? "success" : "outdated";
}

// A draft says so by its state, so the prefix that Gitea marks one with goes
const draftPrefix = /^\s*(WIP:|\[WIP\])\s*/i;
export const shownTitle = (title: string, draft: boolean) =>
  draft ? title.replace(draftPrefix, "") : title;

export type StoryPull = {
  url: string;
  repo: string;
  number: number;
  title: string;
  state: "open" | "draft" | "merged" | "closed";
  check: Check;
};

type PullRequest = {
  title: string;
  state: string;
  draft: boolean;
  merged: boolean;
  head: { sha: string };
  base: { ref: string };
};

type Branch = { commit: { id: string } };

type Timeline = Parameters<typeof pullsOf>[0];

// The pull requests in the project's repos that are for a story, as its
// timeline knows them, each with the check of its newest commit.
export async function loadPulls(gitea: Gitea, project: string, story: number, timeline: Timeline) {
  const pulls = await Promise.all(
    pullsOf(timeline, `${project}/plan#${story}`).map(async ({ url }) => {
      // .../<owner>/<repo>/pulls/<number>
      const [owner, repo, , number] = new URL(url).pathname.split("/").slice(-4);
      if (owner !== project) return [];
      const path = `/repos/${owner}/${repo}`;
      const pull = await gitea.get<PullRequest>(`${path}/pulls/${number}`);
      const open = pull.state === "open" && !pull.merged;
      const [statuses, main] = await Promise.all([
        gitea.list<CommitStatus>(`${path}/statuses/${pull.head.sha}`),
        // only an open one waits on its check; everything merged is older than main
        open
          ? gitea.get<Branch>(`${path}/branches/${encodeURIComponent(pull.base.ref)}`)
          : undefined,
      ]);
      const state: StoryPull["state"] = pull.merged
        ? "merged"
        : pull.state !== "open"
          ? "closed"
          : pull.draft
            ? "draft"
            : "open";
      return [
        {
          url,
          repo,
          number: Number(number),
          title: shownTitle(pull.title, pull.draft),
          state,
          check: checkOf(statuses, main?.commit.id),
        },
      ];
    }),
  );
  return pulls.flat().sort((a, b) => a.repo.localeCompare(b.repo) || a.number - b.number);
}

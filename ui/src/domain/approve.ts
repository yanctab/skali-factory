// Approving a pull request: the rules for when it can be done. What is done then
// is what a person would do in Gitea, and then what `skali-work pr merged` does.

import type { Gitea } from "../api/gitea";
import { checkOf, shownTitle, type Check, type CommitStatus } from "./pulls";
import { loadBoard } from "./stories";

// which pull request: a repo's owner is its project
export type PullRef = { project: string; repo: string; number: number };

export type Verdict = { ok: true } | { ok: false; reason: string };

type Approvable = { state: string; merged: boolean; draft: boolean; mergeable: boolean };

type ApprovalCheck = Check | "older-commit";

const reasons: Record<Exclude<ApprovalCheck, "success">, string> = {
  missing: "It has not been checked",
  running: "Tests are still running",
  failed: "The check failed",
  "older-commit": "The check is on an older commit",
  outdated: "The check passed on an older main",
};

export function canApprove(pull: Approvable, check: ApprovalCheck): Verdict {
  const no = (reason: string): Verdict => ({ ok: false, reason });
  if (pull.merged || pull.state !== "open") return no("It is not open");
  // before conflicts: Gitea calls each draft not mergeable
  if (pull.draft) return no("It is a draft");
  if (!pull.mergeable) return no("It conflicts with main");
  return check === "success" ? { ok: true } : no(reasons[check]);
}

type PullRequest = Approvable & {
  title: string;
  body: string;
  head: { sha: string };
  base: { ref: string };
};

const repoPath = ({ project, repo }: PullRef) => `/repos/${project}/${repo}`;

// a line that starts something else than a paragraph: a heading, a list, an
// image, a table, code, a quote or HTML
const notProse = /^\s*(#{1,6}\s|[-*+]\s|\d+[.)]\s|\[?!\[|\||```|~~~|>|<)/;

// the paragraphs that a pull request's text opens with
function openingSummary(body: string) {
  const lines = body.split(/\r?\n/);
  const end = lines.findIndex((line) => notProse.test(line));
  return lines
    .slice(0, end < 0 ? lines.length : end)
    .join("\n")
    .trim();
}

// whether an earlier commit of the pull request was checked, when its newest was not
async function checkedBefore(gitea: Gitea, pull: PullRef, head: string) {
  const path = repoPath(pull);
  const commits = await gitea.list<{ sha: string }>(`${path}/pulls/${pull.number}/commits`);
  for (const { sha } of commits) {
    if (sha === head) continue;
    const statuses = await gitea.list<CommitStatus>(`${path}/statuses/${sha}`);
    if (checkOf(statuses) !== "missing") return true;
  }
  return false;
}

// The pull request as it is now, and whether it can be approved.
export async function loadApproval(gitea: Gitea, ref: PullRef) {
  const path = repoPath(ref);
  const pull = await gitea.get<PullRequest>(`${path}/pulls/${ref.number}`);
  const [statuses, main] = await Promise.all([
    gitea.list<CommitStatus>(`${path}/statuses/${pull.head.sha}`),
    gitea.get<{ commit: { id: string } }>(`${path}/branches/${encodeURIComponent(pull.base.ref)}`),
  ]);
  let check: ApprovalCheck = checkOf(statuses, main.commit.id);
  if (check === "missing" && (await checkedBefore(gitea, ref, pull.head.sha))) {
    check = "older-commit";
  }
  // the check finds conflicts too, which Gitea may not have looked for yet
  const newest = [...statuses].sort((a, b) => b.id - a.id)[0];
  const conflicts = check === "failed" && newest.description?.startsWith("conflicts");
  return {
    ...ref,
    title: shownTitle(pull.title, pull.draft),
    body: pull.body,
    // what main's commit says about it, unless the developer changes it
    summary: openingSummary(pull.body),
    head: pull.head.sha,
    verdict: canApprove({ ...pull, mergeable: pull.mergeable && !conflicts }, check),
  };
}

export type Approval = Awaited<ReturnType<typeof loadApproval>>;

// what became of a step; the error is what Gitea said
export type StepResult = {
  step: string;
  status: "done" | "failed" | "not done";
  error?: string;
  // the story whose card the step moves
  story?: number;
};

// the stories that the pull request is for, by its lines "For <project>/plan#N"
function storiesOf(project: string, body: string) {
  const line = new RegExp(`^For ${project}/plan#([1-9]\\d*)\r?$`, "gm");
  return [...new Set([...body.matchAll(line)].map((match) => Number(match[1])))];
}

async function moveToTest(gitea: Gitea, project: string, issue: number) {
  const board = await loadBoard(gitea, project);
  const column = board.columns.find((column) => column.title === "To test");
  if (!column) throw new Error(`The board of ${project} has no column "To test".`);
  await gitea.send("POST", `${board.path}/${column.id}/issues/${issue}`);
}

// Approves the pull request that the developer confirmed, merges it with the
// message they wrote, and hands its stories over to testing. They stay open.
export async function approve(
  gitea: Gitea,
  confirmed: Pick<Approval, "project" | "repo" | "number" | "title" | "head">,
  message: string,
): Promise<StepResult[]> {
  const { project, number, title, head } = confirmed;
  // it may have changed since the page was read
  const pull = await loadApproval(gitea, confirmed);
  if (!pull.verdict.ok) throw new Error(pull.verdict.reason);
  if (pull.head !== head) throw new Error("A commit was pushed after you opened this");
  const stories = await Promise.all(
    storiesOf(project, pull.body).map(async (story) => ({
      story,
      ...(await gitea.get<{ id: number; state: string }>(`/repos/${project}/plan/issues/${story}`)),
    })),
  );
  const path = `${repoPath(confirmed)}/pulls/${number}`;
  const steps = [
    {
      step: "Approve the pull request",
      run: () => gitea.send("POST", `${path}/reviews`, { event: "APPROVED", commit_id: head }),
    },
    {
      step: "Squash-merge into main and remove the branch",
      run: () =>
        gitea.send("POST", `${path}/merge`, {
          Do: "squash",
          // the number as Gitea's own merge button adds it
          MergeTitleField: `${title} (#${number})`,
          MergeMessageField: message,
          // not a commit that was pushed just now, and has not been checked
          head_commit_id: head,
          delete_branch_after_merge: true,
        }),
    },
    // a story that is closed has been tested already
    ...stories
      .filter(({ state }) => state === "open")
      .map(({ story, id }) => ({
        step: `Move story ${story} to To test`,
        story,
        run: () => moveToTest(gitea, project, id),
      })),
  ];
  const results: StepResult[] = [];
  let failed = false;
  for (const { run, ...named } of steps) {
    if (failed) {
      results.push({ ...named, status: "not done" });
      continue;
    }
    try {
      await run();
      results.push({ ...named, status: "done" });
    } catch (error) {
      failed = true;
      results.push({ ...named, status: "failed", error: (error as Error).message });
    }
  }
  return results;
}

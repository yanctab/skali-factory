// Approving a pull request: the rules for when it can be done. What is done then
// is what a person would do in Gitea, and then what `skali-work pr merged` does.

import type { Gitea } from "../api/gitea";
import { checkOf, shownTitle, type Check, type CommitStatus } from "./pulls";
import { runSteps, type StepResult } from "./steps";
import { loadBoard } from "./stories";

// which pull request: a repo's owner is its project
export type PullRef = { project: string; repo: string; number: number };

export type Verdict = { ok: true } | { ok: false; reason: string };

type Approvable = {
  state: string;
  merged: boolean;
  draft: boolean;
  mergeable: boolean;
  // opened by whoever is logged in
  own: boolean;
};

type ApprovalCheck = Check | "older-commit";

const reasons: Record<Exclude<ApprovalCheck, "success">, string> = {
  missing: "It has not been checked",
  running: "Tests are still running",
  failed: "The check failed",
  "older-commit": "The check is on an older commit",
  outdated: "The check passed on an older main",
};

// Gitea refuses a review, to approve or to request changes, of one's own
export const ownReason = "It is your own pull request";

export function canApprove(pull: Approvable, check: ApprovalCheck): Verdict {
  const no = (reason: string): Verdict => ({ ok: false, reason });
  if (pull.merged || pull.state !== "open") return no("It is not open");
  // before the rest, which can change: this never does, as Gitea refuses the review
  if (pull.own) return no(ownReason);
  // before conflicts: Gitea calls each draft not mergeable
  if (pull.draft) return no("It is a draft");
  if (!pull.mergeable) return no("It conflicts with main");
  return check === "success" ? { ok: true } : no(reasons[check]);
}

type PullRequest = Omit<Approvable, "own"> & {
  user: { login: string };
  title: string;
  body: string;
  head: { sha: string };
  base: { ref: string };
};

const repoPath = ({ project, repo }: PullRef) => `/repos/${project}/${repo}`;

// a line that starts something else than a paragraph: a heading, a list, an
// image, a table, code, a quote or HTML
const notProse = /^\s*(#{1,6}\s|[-*+]\s|\d+[.)]\s|\[?!\[|\||```|~~~|>|<)/;

// the lines "For <project>/plan#N", which tie a pull request to its stories
const storyLine = (project: string) => new RegExp(`^For ${project}/plan#([1-9]\\d*)$`);

// comments, such as a template's, which nobody sees in Gitea
const comments = /^[ \t]*<!--[\s\S]*?-->/gm;

const fence = /^\s*(```|~~~)/;

// lines that tools add to a text, which say nothing about the change
const footers = [
  /^(🤖 )?Generated with \[?Claude Code/,
  /^Frontend designed with the frontend-design skill/,
];
const isFooter = (line: string) => footers.some((footer) => footer.test(line));

// The first paragraph of a text that does not open with one. A line that goes on
// from a list or a quote, or is inside code, does not start a paragraph. Stories'
// lines and footers are not part of one.
function firstParagraph(lines: string[], isStoryLine: (line: string) => boolean) {
  const isAside = (line: string) => isStoryLine(line) || isFooter(line);
  const paragraph: string[] = [];
  let code = false;
  let apart = true;
  for (const line of lines) {
    const ends = !line.trim() || notProse.test(line) || isAside(line);
    if (paragraph.length) {
      if (ends) break;
      paragraph.push(line);
      continue;
    }
    if (fence.test(line)) code = !code;
    else if (!code && apart && !ends && !/^\s/.test(line)) paragraph.push(line);
    apart = !line.trim() || /^#{1,6}\s/.test(line) || isAside(line) || (fence.test(line) && !code);
  }
  return paragraph.join("\n").trim();
}

// The message that is offered: the paragraphs that the pull request's text opens
// with, or else its first one, and then its stories' lines, wherever they are.
function offeredMessage(project: string, body: string) {
  const isStoryLine = (line: string) => storyLine(project).test(line);
  const lines = body.replace(comments, "").split(/\r?\n/);
  const end = lines.findIndex((line) => notProse.test(line));
  const opening = lines.slice(0, end < 0 ? lines.length : end).filter((line) => !isStoryLine(line));
  // an opening of footers only says nothing either
  const summary = opening.every((line) => !line.trim() || isFooter(line))
    ? firstParagraph(lines, isStoryLine)
    : opening.join("\n").trim();
  return [summary, lines.filter(isStoryLine).join("\n")].filter(Boolean).join("\n\n");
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

// how long to wait between the reads of a pull request that is not mergeable
const recheckDelays = [1000, 2000, 3000, 4000];

// The pull request, read until it is mergeable or has stayed not mergeable for
// ten seconds. After a merge, Gitea calls the others not mergeable while it looks
// for conflicts anew, and does not say which of the two it is.
async function settledPull(gitea: Gitea, path: string) {
  let pull = await gitea.get<PullRequest>(path);
  for (const delay of recheckDelays) {
    // a draft or a closed one is refused for that, whatever Gitea finds
    if (pull.mergeable || pull.draft || pull.state !== "open") break;
    await new Promise((resolve) => setTimeout(resolve, delay));
    pull = await gitea.get<PullRequest>(path);
  }
  return pull;
}

// The pull request as it is now, and whether it can be approved.
export async function loadApproval(gitea: Gitea, ref: PullRef) {
  const path = repoPath(ref);
  const pull = await settledPull(gitea, `${path}/pulls/${ref.number}`);
  const [user, statuses, main] = await Promise.all([
    gitea.get<{ login: string }>("/user"),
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
  const own = pull.user.login === user.login;
  return {
    ...ref,
    own,
    title: shownTitle(pull.title, pull.draft),
    body: pull.body,
    // what main's commit says about it, unless the developer changes it
    summary: offeredMessage(ref.project, pull.body),
    head: pull.head.sha,
    verdict: canApprove({ ...pull, own, mergeable: pull.mergeable && !conflicts }, check),
  };
}

export type Approval = Awaited<ReturnType<typeof loadApproval>>;

// the stories that the pull request is for
function storiesOf(project: string, body: string) {
  const matches = body.split(/\r?\n/).map((line) => line.match(storyLine(project)));
  return [...new Set(matches.flatMap((match) => (match ? [Number(match[1])] : [])))];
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
  return runSteps(steps);
}

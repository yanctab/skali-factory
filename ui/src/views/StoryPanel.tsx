import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import type { Gitea } from "../api/gitea";
import { Markdown } from "../app/Markdown";
import { ReadView } from "../app/ReadView";
import { StatusRing } from "../app/StatusRing";
import type { Approval, PullRef } from "../domain/approve";
import type { Blocker } from "../domain/blockers";
import { otherFeatureOf, waitsOn } from "../domain/order";
import { loadStories, stations, type Story } from "../domain/stories";
import { labelFilter, labelWords, loadStory, type Label } from "../domain/story";
import type { Check, StoryPull } from "../domain/pulls";
import { ApproveDialog } from "./Approve";
import { CommentForm } from "./CommentForm";
import { PassFailDialog, Result, VerdictButtons, type Verdict } from "./PassFail";
import { PullActions } from "./PullActions";
import { RequestChangesDialog } from "./RequestChanges";
import { useStoryPanel } from "./useStoryPanel";

type Props = { gitea: Gitea; giteaAddress: string; project: string };

// a stage's chip, in its colour
const stages: Record<Story["status"], string> = {
  open: "border-queued/40 bg-queued/10 text-queued",
  working: "border-building/40 bg-building/10 text-building",
  review: "border-needs-you/40 bg-needs-you/10 text-needs-you-text",
  "to-test": "border-needs-you/40 bg-needs-you/10 text-needs-you-text",
  done: "border-shipped/40 bg-shipped/10 text-shipped",
};

function Stage({ status }: { status: Story["status"] }) {
  const { name } = stations.find((station) => station.status === status)!;
  const waitsOnYou = status === "review" || status === "to-test";
  return (
    <span className={`rounded-full border px-3 text-xs leading-6 ${stages[status]}`}>
      {waitsOnYou ? `${name}, waits on you` : name}
    </span>
  );
}

// a chip that leads somewhere, and looks like the control that it is
const chip =
  "flex min-h-10 max-w-full items-center rounded-full border border-strong px-3.5 py-1 text-xs text-secondary hover:bg-hover";

type LabelChipProps = { label: Label; project: string; giteaAddress: string };

// to the stories with the same label: here when Stories can filter on it, and
// in Gitea when it cannot
function LabelChip({ label, project, giteaAddress }: LabelChipProps) {
  const filter = labelFilter(label.name);
  return filter ? (
    <Link to={`/${project}/stories?${filter}`} className={chip}>
      {labelWords(label.name)}
    </Link>
  ) : (
    // also the stories that are done, which Gitea leaves out by itself
    <a
      href={`${giteaAddress}/${project}/plan/issues?state=all&labels=${label.id}`}
      className={chip}
    >
      {labelWords(label.name)}
    </a>
  );
}

const day = (at: string) =>
  new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

const states: Record<StoryPull["state"], string> = {
  open: "Open",
  draft: "Draft",
  merged: "Merged",
  closed: "Closed",
};

// what a check says, in words, a colour and a mark: never by colour alone
const checks: Record<Check, { words: string; colour: string; mark: string }> = {
  success: { words: "Check passed", colour: "text-shipped", mark: "M3 8.5l3.5 3.5L13 4.5" },
  failed: { words: "Check failed", colour: "text-wrong", mark: "M4 4l8 8M12 4l-8 8" },
  running: { words: "Check running", colour: "text-building", mark: "M8 2a6 6 0 1 1-6 6" },
  missing: { words: "Not checked", colour: "text-muted", mark: "M3 8h10" },
  // passed, but main has changed since: it is tested again before a merge
  outdated: {
    words: "Passed on an older main",
    colour: "text-secondary",
    mark: "M3 8.5l3.5 3.5L13 4.5",
  },
};

type PullCardProps = { pull: StoryPull; waits: boolean; action: ReactNode };

function PullCard({ pull, waits, action }: PullCardProps) {
  const check = checks[pull.check];
  return (
    // turquoise while it waits on the developer
    <li
      className={`rounded-[10px] border bg-raised p-3 ${waits ? "border-needs-you" : "border-border"}`}
    >
      <a href={pull.url} className="font-semibold break-words hover:underline">
        {pull.title}
      </a>
      <p className="mt-1 flex flex-wrap items-center gap-x-4 text-xs">
        <span className="text-muted">
          {pull.repo} {pull.number}
        </span>
        <span className="text-secondary">{states[pull.state]}</span>
        <span className={`ml-auto flex items-center gap-1 ${check.colour}`}>
          <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4">
            <path d={check.mark} fill="none" stroke="currentColor" strokeWidth="1.8" />
          </svg>
          {check.words}
        </span>
      </p>
      {action && <div className="mt-3">{action}</div>}
    </li>
  );
}

type Read = Awaited<ReturnType<typeof loadStory>>;

type DetailsProps = {
  read: Read;
  status: Story["status"];
  holds: (blocker: Blocker) => boolean;
  // the feature of a blocker that is not in the story's
  where: (blocker: Blocker) => string | null;
  // what can be done with an open pull request
  action: (pull: StoryPull) => ReactNode;
  // the box to write a comment in, at the end
  comment: ReactNode;
};

// what Gitea holds about the story, in the order that the developer needs it
function Details({ read, status, holds, where, action, comment }: DetailsProps) {
  return (
    <>
      {read.blockers.length > 0 && (
        <ul aria-label="Blockers" className="mt-4 flex flex-col items-start gap-1">
          {read.blockers.map((blocker) => (
            <li key={blocker.url}>
              <a
                href={blocker.url}
                className={`flex min-h-10 items-center hover:underline ${
                  holds(blocker)
                    ? "rounded-full border border-strong px-4 text-text hover:bg-hover"
                    : "text-muted"
                }`}
              >
                {holds(blocker) ? "Waits on" : "After"} {blocker.number} {blocker.title}
                {where(blocker) && `, in ${where(blocker)}`}
              </a>
            </li>
          ))}
        </ul>
      )}
      <section aria-labelledby="story-pulls" className="mt-6">
        <h3 id="story-pulls" className="pb-3 text-base font-semibold">
          Pull requests
        </h3>
        {read.pulls.length === 0 ? (
          <p className="text-muted">No pull request yet.</p>
        ) : (
          <ul aria-labelledby="story-pulls" className="flex flex-col gap-2">
            {read.pulls.map((pull) => (
              <PullCard
                key={pull.url}
                pull={pull}
                waits={status === "review" && pull.state === "open"}
                action={(pull.state === "open" || pull.state === "draft") && action(pull)}
              />
            ))}
          </ul>
        )}
      </section>
      <div className="mt-6 border-t border-hairline pt-6">
        {read.body.trim() ? (
          <Markdown text={read.body} from={read.url} />
        ) : (
          <p className="text-muted">This story has no text.</p>
        )}
      </div>
      <section aria-labelledby="story-comments" className="mt-8 border-t border-hairline pt-6">
        <h3 id="story-comments" className="pb-3 text-base font-semibold">
          Comments
        </h3>
        {read.comments.length === 0 ? (
          <p className="text-muted">No comments yet.</p>
        ) : (
          <ul aria-labelledby="story-comments" className="flex flex-col gap-3">
            {read.comments.map((comment) => (
              <li key={comment.url} className="rounded-[10px] border border-border bg-raised p-3">
                <a
                  href={comment.url}
                  className="mb-1 inline-block text-xs text-muted hover:underline"
                >
                  {comment.author} on {day(comment.at)}
                </a>
                <Markdown text={comment.body} from={comment.url} />
              </li>
            ))}
          </ul>
        )}
        {comment}
      </section>
    </>
  );
}

// the panel of the story that the address names, over the page that lists it
export function StoryPanel(props: Props) {
  const { open, close } = useStoryPanel();
  if (open === null) return null;
  return <Panel key={open} {...props} number={open} onClose={close} />;
}

type PanelProps = Props & { number: number; onClose: () => void };

function Panel({ gitea, giteaAddress, project, number, onClose }: PanelProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  // the same as the list reads
  const stories = useQuery({
    queryKey: ["stories", project],
    queryFn: () => loadStories(gitea, project),
  });
  const story = stories.data?.find((story) => story.number === number);
  const all = new Map(stories.data?.map((story) => [story.number, story]));
  const details = useQuery({
    queryKey: ["story", project, number],
    queryFn: () => loadStory(gitea, project, number),
    // asking for a story that is not there would log an error
    enabled: story !== undefined,
  });
  // the story and what Gitea holds about it, or that there is no such story
  const read =
    stories.data && (!story ? { story } : details.data && { story, details: details.data });
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [approving, setApproving] = useState<Approval | null>(null);
  const [returning, setReturning] = useState<PullRef | null>(null);
  const [result, setResult] = useState("");
  // kept here, so that it outlasts the form, should the story leave the list
  const [draft, setDraft] = useState("");

  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    dialog.current!.showModal();
    // by itself the dialog takes its first control: the link to Gitea, once
    // the story has been read
    closeButton.current!.focus();
    // back to the row that opened it, without moving the page
    return () => from?.focus({ preventScroll: true });
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="story-title"
      className="story-panel"
      // Escape
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // a press beside the panel is one on the dialog itself
      onClick={(event) => event.target === dialog.current && onClose()}
    >
      <div className="flex min-h-full flex-col">
        <header className="sticky top-0 flex min-h-12 items-center gap-3 border-b border-hairline bg-pane px-5">
          {story && <StatusRing status={story.status} />}
          <span className="text-muted">Story {number}</span>
          {details.data && (
            <a
              href={details.data.url}
              className="ml-auto flex min-h-10 items-center text-needs-you-text hover:underline"
            >
              Open in Gitea
            </a>
          )}
          <button
            ref={closeButton}
            type="button"
            aria-label="Close"
            className={`${details.data ? "" : "ml-auto "}flex size-10 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-text`}
            onClick={onClose}
          >
            <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </button>
        </header>
        <div className="px-5 py-6">
          <h2 id="story-title" className="text-[22px] leading-snug font-bold text-balance">
            {story?.title ?? `Story ${number}`}
          </h2>
          {story && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Stage status={story.status} />
              {story.feature && (
                <Link to={`/${project}/features/${story.feature.id}`} className={chip}>
                  F{story.feature.id} {story.feature.title}
                </Link>
              )}
              {details.data && details.data.labels.length > 0 && (
                <ul aria-label="Labels" className="contents">
                  {details.data.labels.map((label) => (
                    <li key={label.id} className="flex max-w-full">
                      <LabelChip label={label} project={project} giteaAddress={giteaAddress} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <Result text={result} />
          {story?.testable && (
            // turquoise, since it waits on the developer
            <div className="mt-5 flex flex-wrap items-center gap-3 rounded-[10px] border border-needs-you bg-raised p-3">
              <p className="mr-auto">
                {story.type === "test" ? "Test by hand" : "Waits on your test"}
              </p>
              <VerdictButtons
                story={number}
                onChoose={(next) => {
                  setResult("");
                  setVerdict(next);
                }}
              />
            </div>
          )}
          {story?.status === "to-test" && !story.testable && (
            <p className="mt-5 text-secondary">No Pass or Fail: its card is not in To test.</p>
          )}
          {verdict && story && (
            <PassFailDialog
              gitea={gitea}
              project={project}
              story={number}
              title={story.title}
              verdict={verdict}
              onClose={() => setVerdict(null)}
              onDone={setResult}
            />
          )}
          {approving && (
            <ApproveDialog
              gitea={gitea}
              approval={approving}
              onClose={() => setApproving(null)}
              onDone={setResult}
            />
          )}
          {returning && (
            <RequestChangesDialog
              gitea={gitea}
              pull={returning}
              onClose={() => setReturning(null)}
              onDone={setResult}
            />
          )}
          <ReadView
            data={read}
            reads={[
              { what: "The story", query: stories },
              { what: "The story", query: details },
            ]}
            loading={<p className="mt-4 text-secondary">Loading the story.</p>}
          >
            {(read) =>
              !read.story ? (
                <p className="mt-4 text-secondary">
                  There is no story {number} in {project}/plan.
                </p>
              ) : (
                <Details
                  read={read.details}
                  status={read.story.status}
                  holds={(blocker) => waitsOn(project, read.story, blocker, all)}
                  where={(blocker) => otherFeatureOf(project, blocker, read.story.feature?.id, all)}
                  action={(pull) => (
                    <PullActions
                      gitea={gitea}
                      pull={{ project, repo: pull.repo, number: pull.number }}
                      draft={pull.state === "draft"}
                      onApprove={(next) => {
                        setResult("");
                        setApproving(next);
                      }}
                      onRequestChanges={(next) => {
                        setResult("");
                        setReturning(next);
                      }}
                    />
                  )}
                  comment={
                    <CommentForm
                      gitea={gitea}
                      project={project}
                      story={number}
                      text={draft}
                      onChange={setDraft}
                    />
                  }
                />
              )
            }
          </ReadView>
        </div>
      </div>
    </dialog>
  );
}

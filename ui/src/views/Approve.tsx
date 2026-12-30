import { useEffect, useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Gitea } from "../api/gitea";
import { Alert } from "../app/Alert";
import { StatusRing } from "../app/StatusRing";
import { approve, loadApproval, type Approval, type PullRef } from "../domain/approve";

const button = "h-10 rounded-lg border px-4 font-semibold";
const primary = `${button} cursor-pointer border-needs-you-button bg-needs-you-button text-on-needs-you disabled:cursor-default disabled:opacity-50`;
// off: an outline, so that its words stay readable
const off = `${button} border-strong text-muted`;

type ButtonProps = {
  gitea: Gitea;
  pull: PullRef;
  onApprove: (approval: Approval) => void;
};

// offers to approve a pull request, or says why it cannot be done
export function ApproveButton({ gitea, pull, onApprove }: ButtonProps) {
  const { project, repo, number } = pull;
  const reason = useId();
  const approval = useQuery({
    queryKey: ["approval", project, repo, number],
    queryFn: () => loadApproval(gitea, pull),
    // a check that runs finishes while the page is open
    refetchInterval: 60_000,
  });
  const verdict = approval.data?.verdict;
  const why = approval.error
    ? `The check could not be read: ${approval.error.message}`
    : !verdict
      ? "Reading the check"
      : verdict.ok
        ? null
        : verdict.reason;
  return (
    // the reason under the button, so that the buttons of a list stay in line
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        // said to who cannot see which pull request the button belongs to
        aria-label={`Approve and merge: ${repo} ${number}`}
        aria-describedby={why ? reason : undefined}
        disabled={why !== null}
        className={why === null ? primary : off}
        onClick={() => onApprove(approval.data!)}
      >
        Approve and merge
      </button>
      {why && (
        <p id={reason} className="text-right text-xs text-secondary">
          {why}
        </p>
      )}
    </div>
  );
}

type DialogProps = {
  gitea: Gitea;
  approval: Approval;
  onClose: () => void;
  onDone: (result: string) => void;
};

const marks = {
  done: { word: "Done", colour: "text-shipped" },
  failed: { word: "Failed", colour: "text-wrong" },
  "not done": { word: "Not done", colour: "text-muted" },
};

// Asks for the commit message, then does it. When a step fails, it stays to say
// how far it got.
export function ApproveDialog({ gitea, approval, onClose, onDone }: DialogProps) {
  const { repo, number, title } = approval;
  const dialog = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState(approval.summary);
  const queries = useQueryClient();
  const merge = useMutation({
    mutationFn: () => approve(gitea, approval, message),
    // also after a failure, which may have changed something before it
    onSettled: () => queries.invalidateQueries(),
    onSuccess: (steps) => {
      if (steps.some((step) => step.status !== "done")) return;
      const moved = steps.flatMap((step) =>
        step.story === undefined ? [] : [` Story ${step.story}'s card is in To test.`],
      );
      onDone(`Merged into main: ${repo} ${number}.${moved.join("")}`);
      onClose();
    },
  });
  const failed = merge.data?.some((step) => step.status !== "done");

  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    dialog.current!.showModal();
    return () => from?.focus({ preventScroll: true });
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="approve-title"
      className="verdict-dialog"
      // Escape, which is this dialog's own and not that of a panel under it
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!merge.isPending) onClose();
      }}
    >
      <form
        className="p-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (!merge.isPending && !merge.data) merge.mutate();
        }}
        // Ctrl Enter, also while writing the message
        onKeyDown={(event) => {
          if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey)) return;
          event.preventDefault();
          event.currentTarget.requestSubmit();
        }}
      >
        <h2 id="approve-title" className="text-base font-semibold">
          Approve and merge {repo} {number}
        </h2>
        {/* the commit that main gets */}
        <p className="mt-1 break-words text-secondary">
          {title} (#{number})
        </p>
        {failed ? (
          <ul className="mt-4 flex flex-col gap-2 break-words">
            {merge.data!.map(({ step, status, error }) => (
              <li key={step}>
                <span className={`font-semibold ${marks[status].colour}`}>
                  {marks[status].word}:
                </span>{" "}
                {step}
                {error && `. ${error}`}
              </li>
            ))}
          </ul>
        ) : (
          <>
            {/* where the story goes on the line */}
            <p className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <StatusRing status="review" />
              <span className="text-needs-you-text">Review</span>
              <span className="text-muted">to</span>
              <StatusRing status="to-test" />
              <span className="text-testing">Testing</span>
              <span className="text-muted">and still open</span>
            </p>
            <label htmlFor="commit-message" className="mt-4 block pb-1 text-xs text-muted">
              Commit message
            </label>
            <textarea
              id="commit-message"
              rows={6}
              value={message}
              readOnly={merge.isPending}
              onChange={(event) => setMessage(event.target.value)}
              className="block w-full resize-y rounded-lg border border-strong bg-ground px-3 py-2 text-text"
            />
          </>
        )}
        {merge.error && <Alert>Nothing was changed: {merge.error.message}</Alert>}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            // the button that had the focus is gone when a step failed
            key={failed ? "close" : "cancel"}
            autoFocus={failed}
            type="button"
            className="h-10 cursor-pointer rounded-lg px-4 text-muted hover:bg-hover hover:text-text"
            disabled={merge.isPending}
            onClick={onClose}
          >
            {failed ? "Close" : "Cancel"}
          </button>
          {!failed && (
            <button type="submit" className={primary} disabled={merge.isPending}>
              {merge.isPending ? "Merging" : "Approve and merge"}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}

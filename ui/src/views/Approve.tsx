import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Gitea } from "../api/gitea";
import { Alert } from "../app/Alert";
import { couldNotRefresh } from "../app/couldNotRefresh";
import { StatusRing } from "../app/StatusRing";
import { approve, loadApproval, type Approval, type PullRef } from "../domain/approve";
import { readAnew } from "../domain/refresh";
import { ActionDialog } from "./ActionDialog";
import { useTabVisible } from "./useTabVisible";

const button = "h-10 rounded-lg border px-4 font-semibold";
const primary = `${button} cursor-pointer border-needs-you-button bg-needs-you-button text-on-needs-you disabled:cursor-default disabled:opacity-50`;
// off: an outline, so that its words stay readable
export const off = `${button} border-strong text-muted`;

// the pull request and whether it can be approved, read once for both buttons
export function useApproval(gitea: Gitea, pull: PullRef) {
  const { project, repo, number } = pull;
  // a row that arrives in a hidden tab waits with its check until it is seen
  const visible = useTabVisible();
  return useQuery({
    queryKey: ["approval", project, repo, number],
    queryFn: () => loadApproval(gitea, pull),
    enabled: visible,
  });
}

type ButtonProps = {
  gitea: Gitea;
  pull: PullRef;
  onApprove: (approval: Approval) => void;
};

// offers to approve a pull request, or says why it cannot be done
export function ApproveButton({ gitea, pull, onApprove }: ButtonProps) {
  const { repo, number } = pull;
  const reason = useId();
  const unread = useId();
  const approval = useApproval(gitea, pull);
  const verdict = approval.data?.verdict;
  const { error } = approval;
  const unreadWhy = error ? `The check could not be read: ${error.message}` : "Reading the check";
  const why = !verdict ? unreadWhy : verdict.ok ? null : verdict.reason;
  // what was read stays when a later read fails, but it may no longer be so
  const stale = verdict && error ? couldNotRefresh(approval.dataUpdatedAt, error) : null;
  const on = !stale && why === null;
  const described = [stale && unread, why && reason].filter(Boolean).join(" ");
  return (
    // the reason under the button, so that the buttons of a list stay in line
    <div className="flex flex-col items-end gap-1">
      {stale && (
        <div id={unread}>
          <Alert small>{stale}</Alert>
        </div>
      )}
      <button
        type="button"
        // said to who cannot see which pull request the button belongs to
        aria-label={`Approve and merge: ${repo} ${number}`}
        aria-describedby={described || undefined}
        disabled={!on}
        className={on ? primary : off}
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

// asks for the commit message, then does it
export function ApproveDialog({ gitea, approval, onClose, onDone }: DialogProps) {
  const { repo, number, title } = approval;
  const [message, setMessage] = useState(approval.summary);
  const queries = useQueryClient();
  const merge = useMutation({
    mutationFn: () => approve(gitea, approval, message),
    // also after a failure, which may have changed something before it
    onSettled: () => readAnew(queries),
    onSuccess: (steps) => {
      if (steps.some((step) => step.status !== "done")) return;
      const moved = steps.flatMap((step) =>
        step.story === undefined ? [] : [` Story ${step.story}'s card is in To test.`],
      );
      onDone(`Merged into main: ${repo} ${number}.${moved.join("")}`);
      onClose();
    },
  });

  return (
    <ActionDialog
      title={`Approve and merge ${repo} ${number}`}
      // the commit that main gets
      subtitle={`${title} (#${number})`}
      action="Approve and merge"
      working="Merging"
      ready
      busy={merge.isPending}
      steps={merge.data}
      error={merge.error}
      ctrlEnter
      onSubmit={() => merge.mutate()}
      onClose={onClose}
    >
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
    </ActionDialog>
  );
}

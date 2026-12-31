import { useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Gitea } from "../api/gitea";
import { ownReason, type PullRef } from "../domain/approve";
import { requestChanges } from "../domain/requestChanges";
import { readAnew } from "../domain/refresh";
import { ActionDialog } from "./ActionDialog";
import { off, useApproval } from "./Approve";

const button = "h-10 rounded-lg border px-4 font-semibold";
const secondary = `${button} cursor-pointer border-strong text-text hover:bg-hover`;

type ButtonProps = { gitea: Gitea; pull: PullRef; onChoose: () => void };

// offers to send a pull request back, unless it is the developer's own
export function RequestChangesButton({ gitea, pull, onChoose }: ButtonProps) {
  const reason = useId();
  // on until it is known to be their own: most are not
  const own = useApproval(gitea, pull).data?.own;
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        // said to who cannot see which pull request the button belongs to
        aria-label={`Request changes: ${pull.repo} ${pull.number}`}
        aria-describedby={own ? reason : undefined}
        disabled={own}
        className={own ? off : secondary}
        onClick={onChoose}
      >
        Request changes
      </button>
      {own && (
        <p id={reason} className="text-right text-xs text-secondary">
          {ownReason}
        </p>
      )}
    </div>
  );
}

type DialogProps = {
  gitea: Gitea;
  pull: PullRef;
  onClose: () => void;
  onDone: (result: string) => void;
};

// asks what the agent should change
export function RequestChangesDialog({ gitea, pull, onClose, onDone }: DialogProps) {
  const { repo, number } = pull;
  const [comment, setComment] = useState("");
  const queries = useQueryClient();
  const send = useMutation({
    mutationFn: () => requestChanges(gitea, pull, comment),
    // also after a failure, which may have changed something before it
    onSettled: () => readAnew(queries),
    onSuccess: (steps) => {
      if (steps.some((step) => step.status !== "done")) return;
      onDone(`Changes requested: ${repo} ${number} is back to draft.`);
      onClose();
    },
  });

  return (
    <ActionDialog
      title={`Request changes on ${repo} ${number}`}
      subtitle="The pull request becomes a draft, for the agent to take up again."
      action="Send and set back to draft"
      working="Sending"
      ready={comment.trim() !== ""}
      busy={send.isPending}
      steps={send.data}
      error={send.error}
      onSubmit={() => send.mutate()}
      onClose={onClose}
    >
      <label htmlFor="changes-comment" className="mt-4 block pb-1 text-xs text-muted">
        What should the agent change?
      </label>
      <textarea
        id="changes-comment"
        rows={6}
        required
        value={comment}
        readOnly={send.isPending}
        onChange={(event) => setComment(event.target.value)}
        className="block w-full resize-y rounded-lg border border-strong bg-ground px-3 py-2 text-text"
      />
    </ActionDialog>
  );
}

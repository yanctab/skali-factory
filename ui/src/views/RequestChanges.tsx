import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Gitea } from "../api/gitea";
import type { PullRef } from "../domain/approve";
import { requestChanges } from "../domain/requestChanges";
import { readAnew } from "../domain/refresh";
import { ActionDialog } from "./ActionDialog";

type ButtonProps = { pull: PullRef; onChoose: () => void };

export function RequestChangesButton({ pull, onChoose }: ButtonProps) {
  return (
    <button
      type="button"
      // said to who cannot see which pull request the button belongs to
      aria-label={`Request changes: ${pull.repo} ${pull.number}`}
      className="h-10 cursor-pointer rounded-lg border border-strong px-4 font-semibold text-text hover:bg-hover"
      onClick={onChoose}
    >
      Request changes
    </button>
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

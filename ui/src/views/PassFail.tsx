import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Gitea } from "../api/gitea";
import { Alert } from "../app/Alert";
import { StatusRing } from "../app/StatusRing";
import { loadBlockers } from "../domain/blockers";
import { canPass, fail, pass } from "../domain/testing";
import { readAnew } from "../domain/refresh";

export type Verdict = "pass" | "fail";

const button = "h-10 cursor-pointer rounded-lg border px-4 font-semibold disabled:cursor-default";
const looks: Record<Verdict, string> = {
  pass: `${button} border-shipped bg-pass text-on-pass disabled:opacity-50`,
  fail: `${button} border-strong text-text enabled:hover:bg-hover disabled:opacity-50`,
};
const words: Record<Verdict, string> = { pass: "Pass", fail: "Fail with a note" };

// the two decisions on a story to test
export function VerdictButtons({
  story,
  onChoose,
}: {
  // said to who cannot see which story the buttons belong to
  story: number;
  onChoose: (verdict: Verdict) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {(["pass", "fail"] as const).map((verdict) => (
        <button
          key={verdict}
          type="button"
          aria-label={`${words[verdict]}: story ${story}`}
          className={looks[verdict]}
          onClick={() => onChoose(verdict)}
        >
          {words[verdict]}
        </button>
      ))}
    </div>
  );
}

// What was decided, in the same words. It takes the focus, since the buttons
// that had it are gone.
export function Result({ text }: { text: string }) {
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (text) line.current!.focus({ preventScroll: true });
  }, [text]);
  return (
    <p ref={line} role="status" tabIndex={-1} className={text ? "mt-4 text-secondary" : "sr-only"}>
      {text}
    </p>
  );
}

type Props = {
  gitea: Gitea;
  project: string;
  story: number;
  title: string;
  verdict: Verdict;
  onClose: () => void;
  onDone: (result: string) => void;
};

// asks for the note, and passes or fails the story
export function PassFailDialog({ gitea, project, story, title, verdict, onClose, onDone }: Props) {
  const passing = verdict === "pass";
  const dialog = useRef<HTMLDialogElement>(null);
  const [note, setNote] = useState("");
  const queries = useQueryClient();
  // read when the dialog opens, to say at once why a pass would be refused
  const blockers = useQuery({
    queryKey: ["blockers", project, story],
    queryFn: async () => (await loadBlockers(gitea, project, [story])).get(story)!,
    enabled: passing,
    gcTime: 0,
  });
  const refusal = passing && blockers.data ? canPass(story, blockers.data) : null;
  const decide = useMutation({
    mutationFn: () =>
      passing ? pass(gitea, project, story, note) : fail(gitea, project, story, note),
    // also after a failure, which may have changed something before it
    onSettled: () => readAnew(queries),
    onSuccess: () => {
      onDone(passing ? `Passed: story ${story}.` : `Failed: story ${story} is back in Queued.`);
      onClose();
    },
  });
  const ready = passing ? blockers.data !== undefined && !refusal : note.trim() !== "";
  const error = decide.error ?? blockers.error;

  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    dialog.current!.showModal();
    return () => from?.focus({ preventScroll: true });
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="verdict-title"
      className="verdict-dialog"
      // Escape, which is this dialog's own and not that of a panel under it
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!decide.isPending) onClose();
      }}
    >
      <form
        className="p-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready && !decide.isPending) decide.mutate();
        }}
      >
        <h2 id="verdict-title" className="text-base font-semibold">
          {passing ? `Pass story ${story}` : `Fail story ${story}`}
        </h2>
        <p className="mt-1 text-secondary">{title}</p>
        {/* where the story goes on the line */}
        <p className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <StatusRing status="to-test" />
          <span className="text-testing">Testing</span>
          <span className="text-muted">to</span>
          <StatusRing status={passing ? "done" : "open"} />
          <span className={passing ? "text-shipped" : "text-queued"}>
            {passing ? "Shipped" : "Queued"}
          </span>
          <span className="text-muted">{passing ? "and closed" : "and still open"}</span>
        </p>
        <label htmlFor="verdict-note" className="mt-4 block pb-1 text-xs text-muted">
          {passing ? "Note (optional)" : "What went wrong"}
        </label>
        <textarea
          id="verdict-note"
          rows={4}
          required={!passing}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          className="block w-full resize-y rounded-lg border border-strong bg-ground px-3 py-2 text-text"
        />
        {/* not red: nothing has gone wrong */}
        {refusal && (
          <p role="alert" className="mt-3 text-secondary">
            {refusal}
          </p>
        )}
        {error && <Alert>{error.message}</Alert>}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className="h-10 cursor-pointer rounded-lg px-4 text-muted hover:bg-hover hover:text-text"
            disabled={decide.isPending}
            onClick={onClose}
          >
            Cancel
          </button>
          <button type="submit" className={looks[verdict]} disabled={!ready || decide.isPending}>
            {words[verdict]}
          </button>
        </div>
      </form>
    </dialog>
  );
}

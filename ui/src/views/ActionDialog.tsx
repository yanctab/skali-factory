import { useEffect, useId, useRef, type ReactNode } from "react";
import { Alert } from "../app/Alert";
import type { StepResult } from "../domain/steps";

const marks = {
  done: { word: "Done", colour: "text-shipped" },
  failed: { word: "Failed", colour: "text-wrong" },
  "not done": { word: "Not done", colour: "text-muted" },
};

type Props = {
  title: string;
  // what it is done to
  subtitle: string;
  // the words of the button, and what it says while it works
  action: string;
  working: string;
  ready: boolean;
  busy: boolean;
  // how far it got, when a step failed; it is not tried again from here
  steps?: StepResult[];
  // why nothing was done at all
  error: Error | null;
  // whether Ctrl Enter is the button, also while writing
  ctrlEnter?: boolean;
  onSubmit: () => void;
  onClose: () => void;
  // what the developer is asked
  children: ReactNode;
};

// Asks before something that takes more than one step, and stays to say how
// far it got when one of them fails.
export function ActionDialog(props: Props) {
  const { title, subtitle, action, working, ready, busy, steps, error, onClose } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const failed = steps?.some((step) => step.status !== "done");

  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    dialog.current!.showModal();
    return () => from?.focus({ preventScroll: true });
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={heading}
      className="verdict-dialog"
      // Escape, which is this dialog's own and not that of a panel under it
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!busy) onClose();
      }}
    >
      <form
        className="p-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready && !busy && !steps) props.onSubmit();
        }}
        onKeyDown={(event) => {
          if (!props.ctrlEnter || event.key !== "Enter") return;
          if (!event.ctrlKey && !event.metaKey) return;
          event.preventDefault();
          event.currentTarget.requestSubmit();
        }}
      >
        <h2 id={heading} className="text-base font-semibold">
          {title}
        </h2>
        <p className="mt-1 break-words text-secondary">{subtitle}</p>
        {failed ? (
          <ul className="mt-4 flex flex-col gap-2 break-words">
            {steps!.map(({ step, status, error }) => (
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
          props.children
        )}
        {error && <Alert>Nothing was changed: {error.message}</Alert>}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            // the button that had the focus is gone when a step failed
            key={failed ? "close" : "cancel"}
            autoFocus={failed}
            type="button"
            className="h-10 cursor-pointer rounded-lg px-4 text-muted hover:bg-hover hover:text-text"
            disabled={busy}
            onClick={onClose}
          >
            {failed ? "Close" : "Cancel"}
          </button>
          {!failed && (
            <button
              type="submit"
              className="h-10 cursor-pointer rounded-lg border border-needs-you-button bg-needs-you-button px-4 font-semibold text-on-needs-you disabled:cursor-default disabled:opacity-50"
              disabled={!ready || busy}
            >
              {busy ? working : action}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}

import { useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Gitea } from "../api/gitea";
import { Alert } from "../app/Alert";
import { postComment } from "../domain/story";

type Props = {
  gitea: Gitea;
  project: string;
  story: number;
  text: string;
  onChange: (text: string) => void;
};

// writes a comment on the story, as whoever is logged in
export function CommentForm({ gitea, project, story, text, onChange }: Props) {
  const box = useRef<HTMLTextAreaElement>(null);
  const queries = useQueryClient();
  const send = useMutation({
    mutationFn: () => postComment(gitea, project, story, text),
    // sending lasts until the panel has the comment
    onSuccess: async () => {
      await queries.invalidateQueries({ queryKey: ["story", project, story] });
      onChange("");
    },
    // the button that had the focus was off meanwhile
    onSettled: () => box.current?.focus(),
  });

  return (
    <form
      className="mt-4"
      onSubmit={(event) => {
        event.preventDefault();
        send.mutate();
      }}
    >
      <label htmlFor="new-comment" className="block pb-1 text-xs text-muted">
        New comment
      </label>
      <textarea
        ref={box}
        id="new-comment"
        rows={3}
        value={text}
        // what is typed while it is sent would be cleared with the rest
        readOnly={send.isPending}
        onChange={(event) => onChange(event.target.value)}
        className="block w-full resize-y rounded-lg border border-strong bg-ground px-3 py-2 text-text"
      />
      {send.error && <Alert>The comment was not sent: {send.error.message}</Alert>}
      {/* not turquoise: no decision waits on it, unlike Pass above */}
      <div className="mt-2 flex justify-end">
        <button
          type="submit"
          disabled={!text.trim() || send.isPending}
          className="h-10 cursor-pointer rounded-lg border border-strong px-4 font-semibold text-text enabled:hover:bg-hover disabled:cursor-default disabled:opacity-50"
        >
          Comment
        </button>
      </div>
    </form>
  );
}

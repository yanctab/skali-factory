// Sending a pull request back to the agent: a review that requests changes, and
// the pull request a draft again, which the agent takes as its work.

import type { Gitea } from "../api/gitea";
import type { PullRef } from "./approve";
import { runSteps } from "./steps";

export async function requestChanges(gitea: Gitea, pull: PullRef, comment: string) {
  if (!comment.trim()) throw new Error("Write what the agent should change");
  const path = `/repos/${pull.project}/${pull.repo}/pulls/${pull.number}`;
  // it may have changed since the page was read
  const now = await gitea.get<{ title: string; state: string; draft: boolean }>(path);
  // a merged one is closed too
  if (now.state !== "open") throw new Error("It is not open");
  const steps = [
    {
      step: "Send the review that requests changes",
      run: () => gitea.send("POST", `${path}/reviews`, { event: "REQUEST_CHANGES", body: comment }),
    },
    // Gitea takes a title that starts so for a draft: `gt pr ready --undo` adds
    // the same, and leaves one that is a draft as it is
    ...(now.draft
      ? []
      : [
          {
            step: "Set the pull request back to draft",
            run: () => gitea.send("PATCH", path, { title: `WIP: ${now.title}` }),
          },
        ]),
  ];
  return runSteps(steps);
}

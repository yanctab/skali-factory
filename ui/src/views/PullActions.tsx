import type { Gitea } from "../api/gitea";
import type { Approval, PullRef } from "../domain/approve";
import { ApproveButton } from "./Approve";
import { RequestChangesButton } from "./RequestChanges";

type Props = {
  gitea: Gitea;
  pull: PullRef;
  // a draft is the agent's already: nothing to send back
  draft: boolean;
  onApprove: (approval: Approval) => void;
  onRequestChanges: (pull: PullRef) => void;
};

// the developer's two decisions on a pull request
export function PullActions({ gitea, pull, draft, onApprove, onRequestChanges }: Props) {
  return (
    <div className="flex flex-wrap items-start justify-end gap-2">
      {!draft && (
        <RequestChangesButton gitea={gitea} pull={pull} onChoose={() => onRequestChanges(pull)} />
      )}
      {/* as wide with a reason under it as without, so that the buttons stay in line */}
      <div className="w-44">
        <ApproveButton gitea={gitea} pull={pull} onApprove={onApprove} />
      </div>
    </div>
  );
}

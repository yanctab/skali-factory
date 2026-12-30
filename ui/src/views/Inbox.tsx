import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { Gitea } from "../api/gitea";
import { Page } from "../app/Page";
import { ProjectTile } from "../app/ProjectList";
import { ReadView } from "../app/ReadView";
import { StatusRing } from "../app/StatusRing";
import { useListKeys } from "../app/useListKeys";
import { TypeLetter } from "../app/StoryMarks";
import type { Approval, PullRef } from "../domain/approve";
import { kinds, type InboxItem, type Kind } from "../domain/inbox";
import type { Project } from "../domain/projects";
import type { Status } from "../domain/status";
import { ApproveDialog } from "./Approve";
import { PassFailDialog, Result, VerdictButtons, type Verdict } from "./PassFail";
import { PullActions } from "./PullActions";
import { RequestChangesDialog } from "./RequestChanges";
import { StoryPanel } from "./StoryPanel";
import { useInbox } from "./useInbox";
import { useProjects } from "./useProjects";
import { fromList, useStoryPanel } from "./useStoryPanel";

// what each group is called, and the stage that its stories are in
const groups: Record<Kind, { name: string; status: Status }> = {
  approve: { name: "Approve", status: "review" },
  test: { name: "Test", status: "to-test" },
  "sent-back": { name: "Sent back", status: "open" },
};

function Note({ item }: { item: InboxItem }) {
  // red only for what went wrong
  if (item.kind === "sent-back") return <span className="text-wrong">Failed a test</span>;
  if (item.pull) {
    return (
      <span className="text-muted">
        {item.pull.repo} {item.pull.number}
      </span>
    );
  }
  return (
    <span className="text-muted">
      {item.type === "test" ? "Test by hand" : "Merged, waits on your test"}
    </span>
  );
}

// the story that is being passed or failed
type Deciding = { item: InboxItem; verdict: Verdict };

type Actions = {
  gitea: Gitea;
  onDecide: (deciding: Deciding) => void;
  onApprove: (approval: Approval) => void;
  onRequestChanges: (pull: PullRef) => void;
};

type RowProps = Actions & {
  item: InboxItem;
  project: Project;
  index: number;
};

function Row({ item, project, index, gitea, onDecide, onApprove, onRequestChanges }: RowProps) {
  const panel = useStoryPanel();
  const what = item.pull ? `${item.pull.repo} ${item.pull.number}` : `story ${item.story}`;
  return (
    <li className="flex flex-wrap items-center gap-x-4 border-t border-hairline hover:bg-hover">
      <Link
        data-row
        to={panel.to(item.story, item.project)}
        state={fromList}
        className="group/item flex min-h-11 min-w-0 flex-1 basis-96 flex-wrap items-center gap-x-3 gap-y-1 px-2 py-2"
      >
        <StatusRing status={groups[item.kind].status} />
        <span className="w-8 flex-none text-muted">{item.story}</span>
        <TypeLetter type={item.type} />
        <span className="min-w-40 flex-1 group-hover/item:underline">{item.title}</span>
        <span className="text-xs">
          <Note item={item} />
        </span>
        <span className="flex w-24 items-center gap-2 text-xs text-muted">
          <ProjectTile project={project} index={index} />
          <span className="truncate">{item.project}</span>
        </span>
      </Link>
      {item.testable && (
        <div className="px-2 py-1">
          <VerdictButtons story={item.story} onChoose={(verdict) => onDecide({ item, verdict })} />
        </div>
      )}
      {item.pull && (
        <div className="ml-auto px-2 py-1.5">
          <PullActions
            gitea={gitea}
            pull={{ project: item.project, ...item.pull }}
            draft={false}
            onApprove={onApprove}
            onRequestChanges={onRequestChanges}
          />
        </div>
      )}
      <a
        href={item.url}
        aria-label={`Open in Gitea: ${what}`}
        className="ml-auto flex min-h-11 flex-none items-center px-2 text-xs text-needs-you-text hover:underline"
      >
        Open in Gitea
      </a>
    </li>
  );
}

type ItemsProps = Actions & {
  items: InboxItem[];
  projects: Project[];
};

function Items({ items, projects, ...actions }: ItemsProps) {
  return (
    <div className="mt-6 tabular-nums">
      {kinds.map((kind) => {
        const its = items.filter((item) => item.kind === kind);
        if (its.length === 0) return null;
        return (
          <section key={kind} aria-labelledby={`kind-${kind}`} className="mt-4">
            <h2 id={`kind-${kind}`} className="flex items-baseline gap-2 px-2 pb-2">
              <span className="text-base font-semibold">{groups[kind].name}</span>
              <span aria-hidden="true" className="text-muted">
                {its.length}
              </span>
            </h2>
            <ul>
              {its.map((item) => {
                const index = projects.findIndex((project) => project.name === item.project);
                return (
                  <Row
                    key={item.url}
                    item={item}
                    project={projects[index]}
                    index={index}
                    {...actions}
                  />
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

// the start page: what waits on the developer, in every project
export function Inbox({ gitea, giteaAddress }: { gitea: Gitea; giteaAddress: string }) {
  const projects = useProjects(gitea);
  const items = useInbox(gitea);
  const [search] = useSearchParams();
  // only a project that is in the sidebar opens a panel
  const asked = projects.data?.find((project) => project.name === search.get("project"));
  const [deciding, setDeciding] = useState<Deciding | null>(null);
  const [approving, setApproving] = useState<Approval | null>(null);
  const [returning, setReturning] = useState<PullRef | null>(null);
  const [result, setResult] = useState("");
  // both have been read, or there is no project and so nothing more to read
  const read =
    projects.data && (items.data || projects.data.length === 0)
      ? { projects: projects.data, items: items.data ?? [] }
      : undefined;
  useListKeys();
  return (
    <Page breadcrumb={["skáli"]} inGitea={giteaAddress} title="Needs you">
      <Result text={result} />
      <ReadView
        data={read}
        reads={[
          { what: "What needs you", query: projects },
          { what: "What needs you", query: items },
        ]}
        loading={<p className="mt-2 text-secondary">Loading what needs you.</p>}
      >
        {(read) =>
          read.projects.length === 0 ? (
            <p className="mt-2 max-w-md text-secondary">
              You are not in a project yet. just project &lt;name&gt; makes one, in skali-factory.
            </p>
          ) : read.items.length === 0 ? (
            <p className="mt-2 max-w-md text-secondary">Nothing waits on you.</p>
          ) : (
            <Items
              items={read.items}
              projects={read.projects}
              gitea={gitea}
              onApprove={(next) => {
                setResult("");
                setApproving(next);
              }}
              onRequestChanges={(next) => {
                setResult("");
                setReturning(next);
              }}
              onDecide={(next) => {
                setResult("");
                setDeciding(next);
              }}
            />
          )
        }
      </ReadView>
      {deciding && (
        <PassFailDialog
          gitea={gitea}
          project={deciding.item.project}
          story={deciding.item.story}
          title={deciding.item.title}
          verdict={deciding.verdict}
          onClose={() => setDeciding(null)}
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
      {asked && <StoryPanel gitea={gitea} giteaAddress={giteaAddress} project={asked.name} />}
    </Page>
  );
}

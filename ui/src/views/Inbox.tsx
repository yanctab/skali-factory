import { Link, useSearchParams } from "react-router";
import type { Gitea } from "../api/gitea";
import { Page } from "../app/Page";
import { ProjectTile } from "../app/ProjectList";
import { ReadError } from "../app/ReadError";
import { StatusRing } from "../app/StatusRing";
import { TypeLetter } from "../app/StoryMarks";
import { kinds, type InboxItem, type Kind } from "../domain/inbox";
import type { Project } from "../domain/projects";
import type { Status } from "../domain/status";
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

function Row({ item, project, index }: { item: InboxItem; project: Project; index: number }) {
  const panel = useStoryPanel();
  const what = item.pull ? `${item.pull.repo} ${item.pull.number}` : `story ${item.story}`;
  return (
    <li className="flex flex-wrap items-center gap-x-4 border-t border-hairline hover:bg-hover">
      <Link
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

function Items({ items, projects }: { items: InboxItem[]; projects: Project[] }) {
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
                return <Row key={item.url} item={item} project={projects[index]} index={index} />;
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
  const failed = projects.error ? projects : items.error ? items : null;
  return (
    <Page breadcrumb={["skáli"]} inGitea={giteaAddress} title="Needs you">
      {failed ? (
        <ReadError
          what="What needs you"
          error={failed.error!}
          onRetry={() => void failed.refetch()}
        />
      ) : projects.data?.length === 0 ? (
        <p className="mt-2 max-w-md text-secondary">
          You are not in a project yet. just project &lt;name&gt; makes one, in skali-factory.
        </p>
      ) : !items.data ? (
        <p className="mt-2 text-secondary">Loading what needs you.</p>
      ) : items.data.length === 0 ? (
        <p className="mt-2 max-w-md text-secondary">Nothing waits on you.</p>
      ) : (
        <Items items={items.data} projects={projects.data!} />
      )}
      {asked && <StoryPanel gitea={gitea} giteaAddress={giteaAddress} project={asked.name} />}
    </Page>
  );
}

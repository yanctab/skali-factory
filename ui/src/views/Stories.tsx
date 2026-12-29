import { useQuery } from "@tanstack/react-query";
import { useParams, useSearchParams } from "react-router";
import type { Gitea } from "../api/gitea";
import { Page } from "../app/Page";
import { ReadError } from "../app/ReadError";
import { StatusRing } from "../app/StatusRing";
import { FeatureChip, TypeLetter } from "../app/StoryMarks";
import { filterStories } from "../domain/filters";
import { byStation, loadStories, type Story } from "../domain/stories";
import { Board } from "./Board";
import { FilterBar, readFilters } from "./FilterBar";

function Row({ story, href }: { story: Story; href: string }) {
  return (
    <a
      href={href}
      className="group/story flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 px-2 py-2 hover:bg-hover"
    >
      <StatusRing status={story.status} />
      <span className="w-8 flex-none text-muted">{story.number}</span>
      <TypeLetter type={story.type} />
      <span className="min-w-40 flex-1 group-hover/story:underline">{story.title}</span>
      {/* on a narrow screen it goes under the title */}
      <span className="ml-auto flex">
        <FeatureChip feature={story.feature} />
      </span>
    </a>
  );
}

function List({ stories, issues }: { stories: Story[]; issues: string }) {
  return (
    <div className="mt-6 tabular-nums">
      {byStation(stories).map((group) => (
        <section key={group.status} aria-labelledby={`station-${group.status}`}>
          {/* what is shipped needs nobody: folded at first */}
          <details open={group.status !== "done"} className="group border-t border-hairline">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-2 hover:bg-hover [&::-webkit-details-marker]:hidden">
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                className="size-4 flex-none text-muted group-open:rotate-90"
              >
                <path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" />
              </svg>
              <h2 id={`station-${group.status}`} className="text-base font-semibold">
                {group.name}
              </h2>
              <span className="text-muted">{group.stories.length}</span>
            </summary>
            <ul className="pb-3 pl-6">
              {group.stories.map((story) => (
                <li key={story.number} className="border-t border-hairline">
                  <Row story={story} href={`${issues}/${story.number}`} />
                </li>
              ))}
            </ul>
          </details>
        </section>
      ))}
    </div>
  );
}

export function Stories({ gitea, giteaAddress }: { gitea: Gitea; giteaAddress: string }) {
  const project = useParams().project!;
  const [search, setSearch] = useSearchParams();
  const onBoard = search.get("view") === "board";
  const filters = readFilters(search);
  // the other view keeps the filters
  const view = (board: boolean) => {
    const next = new URLSearchParams(search);
    if (board) next.set("view", "board");
    else next.delete("view");
    return `/${project}/stories${next.size ? `?${next}` : ""}`;
  };
  const stories = useQuery({
    queryKey: ["stories", project],
    queryFn: () => loadStories(gitea, project),
  });
  const shown = filterStories(stories.data ?? [], filters);
  // where the stories are in Gitea
  const issues = `${giteaAddress}/${project}/plan/issues`;
  return (
    <Page
      breadcrumb={[project, "Stories"]}
      inGitea={issues}
      title="Stories"
      views={[
        { name: "List", to: view(false), current: !onBoard },
        { name: "Board", to: view(true), current: onBoard },
      ]}
    >
      {stories.error ? (
        <ReadError
          what="The stories"
          error={stories.error}
          onRetry={() => void stories.refetch()}
        />
      ) : !stories.data ? (
        <p className="mt-2 text-secondary">Loading the stories.</p>
      ) : stories.data.length === 0 ? (
        <p className="mt-2 max-w-md text-secondary">
          No stories yet. A story is an issue in {project}/plan.
        </p>
      ) : (
        <>
          <FilterBar
            stories={stories.data}
            shown={shown.length}
            filters={filters}
            search={search}
            onChange={(next) => setSearch(next, { replace: true })}
          />
          {shown.length === 0 ? (
            <p className="mt-6 text-secondary">No story matches these filters.</p>
          ) : onBoard ? (
            <Board stories={shown} issues={issues} />
          ) : (
            <List stories={shown} issues={issues} />
          )}
        </>
      )}
    </Page>
  );
}

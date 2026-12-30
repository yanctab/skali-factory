import { useQuery } from "@tanstack/react-query";
import { useParams, useSearchParams } from "react-router";
import type { Gitea } from "../api/gitea";
import { Page } from "../app/Page";
import { ReadView } from "../app/ReadView";
import { filterStories } from "../domain/filters";
import { loadStories } from "../domain/stories";
import { Board } from "./Board";
import { FilterBar, readFilters } from "./FilterBar";
import { StoryList } from "./StoryList";
import { StoryPanel } from "./StoryPanel";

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
  return (
    <Page
      breadcrumb={[{ name: project, to: `/${project}` }, "Stories"]}
      inGitea={`${giteaAddress}/${project}/plan/issues`}
      title="Stories"
      views={[
        { name: "List", to: view(false), current: !onBoard },
        { name: "Board", to: view(true), current: onBoard },
      ]}
    >
      <ReadView
        data={stories.data}
        reads={[{ what: "The stories", query: stories }]}
        loading={<p className="mt-2 text-secondary">Loading the stories.</p>}
      >
        {(all) =>
          all.length === 0 ? (
            <p className="mt-2 max-w-md text-secondary">
              No stories yet. A story is an issue in {project}/plan.
            </p>
          ) : (
            <>
              <FilterBar
                stories={all}
                shown={shown.length}
                filters={filters}
                search={search}
                onChange={(next) => setSearch(next, { replace: true })}
              />
              {shown.length === 0 ? (
                <p className="mt-6 text-secondary">No story matches these filters.</p>
              ) : onBoard ? (
                <Board stories={shown} />
              ) : (
                <StoryList stories={shown} />
              )}
            </>
          )
        }
      </ReadView>
      <StoryPanel gitea={gitea} giteaAddress={giteaAddress} project={project} />
    </Page>
  );
}

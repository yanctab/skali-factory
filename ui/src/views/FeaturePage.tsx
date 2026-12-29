import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router";
import type { Gitea } from "../api/gitea";
import { Markdown } from "../app/Markdown";
import { Page } from "../app/Page";
import { ReadError } from "../app/ReadError";
import { loadBlockers, type Blocker } from "../domain/blockers";
import { leadOf, loadFeature, textFile } from "../domain/features";
import { loadStories } from "../domain/stories";
import { StoryList } from "./StoryList";

// an open blocker is marked: the story waits on it
function Blockers({ blockers }: { blockers: Blocker[] }) {
  if (blockers.length === 0) return null;
  return (
    // in line with the story's title: the row's padding, ring, number and type
    // letter, and the gaps between them, are 6.5rem
    <div className="flex flex-wrap gap-x-2 gap-y-1 pb-1 pl-[6.5rem]">
      {blockers.map((blocker) => (
        <a
          key={blocker.url}
          href={blocker.url}
          className={`flex min-h-10 items-center text-xs hover:underline ${
            blocker.open
              ? "rounded-full border border-strong px-3 text-text hover:bg-hover"
              : "text-muted"
          }`}
        >
          {blocker.open ? "Waits on" : "After"} {blocker.number} {blocker.title}
        </a>
      ))}
    </div>
  );
}

function FeatureStories({ gitea, project, id, issues }: StoriesProps) {
  // the same as the page of all stories reads
  const stories = useQuery({
    queryKey: ["stories", project],
    queryFn: () => loadStories(gitea, project),
  });
  const its = stories.data?.filter((story) => story.feature?.id === id);
  const numbers = its?.map((story) => story.number) ?? [];
  const blockers = useQuery({
    queryKey: ["blockers", project, numbers],
    queryFn: () => loadBlockers(gitea, project, numbers),
    enabled: numbers.length > 0,
  });
  if (stories.error) {
    return (
      <ReadError what="The stories" error={stories.error} onRetry={() => void stories.refetch()} />
    );
  }
  if (!its) return <p className="mt-6 text-secondary">Loading the stories.</p>;
  if (its.length === 0)
    return <p className="mt-6 text-secondary">No stories in this feature yet.</p>;
  return (
    <>
      {blockers.error && (
        <ReadError
          what="What blocks the stories"
          error={blockers.error}
          onRetry={() => void blockers.refetch()}
        />
      )}
      <StoryList
        stories={its}
        issues={issues}
        showFeature={false}
        below={(story) => <Blockers blockers={blockers.data?.get(story.number) ?? []} />}
      />
    </>
  );
}

type StoriesProps = { gitea: Gitea; project: string; id: number; issues: string };

export function FeaturePage({ gitea, giteaAddress }: { gitea: Gitea; giteaAddress: string }) {
  const { project, n } = useParams() as { project: string; n: string };
  const feature = useQuery({
    queryKey: ["feature", project, n],
    queryFn: () => loadFeature(gitea, project, n),
  });
  const plan = `${giteaAddress}/${project}/plan`;
  const id = feature.data?.id;
  const text = feature.data?.text;
  // the first paragraph says what the feature brings, under its title
  const { lead, rest } = typeof text === "string" ? leadOf(text) : { lead: null, rest: null };
  const from = id === undefined ? plan : `${plan}/src/branch/main/${textFile(id)}`;
  return (
    <Page
      breadcrumb={[
        { name: project, to: `/${project}` },
        { name: "Features", to: `/${project}` },
        `Feature F${n}`,
      ]}
      inGitea={`${plan}/milestone/${n}`}
      title={feature.data ? `F${feature.data.id} ${feature.data.title}` : `Feature F${n}`}
    >
      {feature.error ? (
        <ReadError
          what="The feature"
          error={feature.error}
          onRetry={() => void feature.refetch()}
        />
      ) : feature.data === undefined ? (
        <p className="mt-2 text-secondary">Loading the feature.</p>
      ) : feature.data === null ? (
        <p className="mt-2 max-w-md text-secondary">
          There is no feature F{n} in {project}/plan.
        </p>
      ) : (
        <>
          {lead && (
            <div className="mt-2 max-w-2xl text-secondary">
              <Markdown text={lead} from={from} />
            </div>
          )}
          <FeatureStories
            gitea={gitea}
            project={project}
            id={feature.data.id}
            issues={`${plan}/issues`}
          />
          {/* a text that is only its first paragraph has nothing more to show */}
          {(rest === null || rest.trim() !== "") && (
            <section aria-labelledby="text" className="mt-8 border-t border-hairline pt-6">
              <h2 id="text" className="pb-3 text-base font-semibold">
                The text
              </h2>
              {rest === null ? (
                <p className="max-w-md text-secondary">
                  There is no {textFile(id!)} in {project}/plan. Write the feature's text in that
                  file.
                </p>
              ) : (
                <Markdown text={rest} from={from} />
              )}
            </section>
          )}
        </>
      )}
    </Page>
  );
}

import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router";
import type { Gitea } from "../api/gitea";
import { Markdown } from "../app/Markdown";
import { Page } from "../app/Page";
import { ReadError } from "../app/ReadError";
import { loadBlockers, type Blocker } from "../domain/blockers";
import { leadOf, loadFeature, textFile } from "../domain/features";
import { holdsBack, otherFeatureOf } from "../domain/order";
import { loadStories } from "../domain/stories";
import { FeatureProgress } from "./FeatureProgress";
import { FeatureSide } from "./FeatureSide";
import { OrderOfWork } from "./OrderOfWork";
import { FeatureText } from "./FeatureText";
import { StoryList } from "./StoryList";
import { StoryPanel } from "./StoryPanel";

// a blocker that holds the story back is marked: the story waits on it
function Blockers({
  blockers,
  holds,
  where,
}: {
  blockers: Blocker[];
  holds: (blocker: Blocker) => boolean;
  // the feature to name after a blocker, when it is not this one
  where: (blocker: Blocker) => string | null;
}) {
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
            holds(blocker)
              ? "rounded-full border border-strong px-3 text-text hover:bg-hover"
              : "text-muted"
          }`}
        >
          {holds(blocker) ? "Waits on" : "After"} {blocker.number} {blocker.title}
          {where(blocker) && `, in ${where(blocker)}`}
        </a>
      ))}
    </div>
  );
}

// the feature's stories, all of the project's and what blocks the feature's
function useFeatureStories(gitea: Gitea, project: string, id?: number) {
  // the same as the page of all stories reads
  const stories = useQuery({
    queryKey: ["stories", project],
    queryFn: () => loadStories(gitea, project),
    enabled: id !== undefined,
  });
  const its = stories.data?.filter((story) => story.feature?.id === id);
  const numbers = its?.map((story) => story.number) ?? [];
  const blockers = useQuery({
    queryKey: ["blockers", project, numbers],
    queryFn: () => loadBlockers(gitea, project, numbers),
    enabled: numbers.length > 0,
  });
  return { stories, its, blockers };
}

type StoriesProps = { project: string; id: number } & ReturnType<typeof useFeatureStories>;

// how far the feature has come, in what order, and its stories
function FeatureStories({ project, id, stories, its, blockers }: StoriesProps) {
  if (stories.error) {
    return (
      <ReadError what="The stories" error={stories.error} onRetry={() => void stories.refetch()} />
    );
  }
  if (!its) return <p className="mt-6 text-secondary">Loading the stories.</p>;
  const all = new Map(stories.data!.map((story) => [story.number, story]));
  if (its.length === 0)
    return (
      <>
        <FeatureProgress stories={its} />
        <p className="mt-6 text-secondary">No stories in this feature yet.</p>
      </>
    );
  return (
    <>
      <FeatureProgress stories={its} />
      {blockers.data && (
        <OrderOfWork
          project={project}
          feature={id}
          stories={stories.data!}
          blockers={blockers.data}
        />
      )}
      {blockers.error && (
        <ReadError
          what="What blocks the stories"
          error={blockers.error}
          onRetry={() => void blockers.refetch()}
        />
      )}
      <StoryList
        stories={its}
        showFeature={false}
        below={(story) => (
          <Blockers
            blockers={blockers.data?.get(story.number) ?? []}
            holds={(blocker) => holdsBack(project, blocker, all)}
            // only the chips under a queued story name another feature
            where={(blocker) =>
              story.status === "open" ? otherFeatureOf(project, blocker, id, all) : null
            }
          />
        )}
      />
    </>
  );
}

export function FeaturePage({ gitea, giteaAddress }: { gitea: Gitea; giteaAddress: string }) {
  const { project, n } = useParams() as { project: string; n: string };
  const feature = useQuery({
    queryKey: ["feature", project, n],
    queryFn: () => loadFeature(gitea, project, n),
  });
  const featureStories = useFeatureStories(gitea, project, feature.data?.id);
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
        // the column about the feature is on the right, and under the rest when narrow
        <div className="grid gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="min-w-0">
            {lead && (
              <div className="mt-2 max-w-2xl text-secondary">
                <Markdown text={lead} from={from} />
              </div>
            )}
            <FeatureStories project={project} id={feature.data.id} {...featureStories} />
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
                  <FeatureText key={from} text={rest} from={from} />
                )}
              </section>
            )}
          </div>
          <div className="min-w-0 xl:pt-8">
            <FeatureSide
              project={project}
              giteaAddress={giteaAddress}
              planned={feature.data.planned}
              stories={featureStories.its}
            />
          </div>
        </div>
      )}
      <StoryPanel gitea={gitea} giteaAddress={giteaAddress} project={project} />
    </Page>
  );
}

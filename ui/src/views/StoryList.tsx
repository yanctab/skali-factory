import type { ReactNode } from "react";
import { Link } from "react-router";
import { StatusRing } from "../app/StatusRing";
import { FeatureChip, TypeLetter } from "../app/StoryMarks";
import { useListKeys } from "../app/useListKeys";
import { byStation, type Story } from "../domain/stories";
import { fromList, useStoryPanel } from "./useStoryPanel";

type RowProps = { story: Story; showFeature: boolean };

function Row({ story, showFeature }: RowProps) {
  const panel = useStoryPanel();
  return (
    <Link
      data-row
      to={panel.to(story.number)}
      state={fromList}
      className="group/story flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 px-2 py-2 hover:bg-hover"
    >
      <StatusRing status={story.status} />
      <span className="w-8 flex-none text-muted">{story.number}</span>
      <TypeLetter type={story.type} />
      <span className="min-w-40 flex-1 group-hover/story:underline">{story.title}</span>
      {/* on a narrow screen it goes under the title */}
      {showFeature && (
        <span className="ml-auto flex">
          <FeatureChip feature={story.feature} />
        </span>
      )}
    </Link>
  );
}

type Props = {
  stories: Story[];
  // not on a feature's own page
  showFeature?: boolean;
  // what a page says about a story under its row
  below?: (story: Story) => ReactNode;
};

// the stories grouped by station, the most urgent first
export function StoryList({ stories, showFeature = true, below }: Props) {
  useListKeys();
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
                  <Row story={story} showFeature={showFeature} />
                  {below?.(story)}
                </li>
              ))}
            </ul>
          </details>
        </section>
      ))}
    </div>
  );
}

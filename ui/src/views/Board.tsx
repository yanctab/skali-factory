import { Link } from "react-router";
import { StatusRing } from "../app/StatusRing";
import { FeatureChip, TypeLetter } from "../app/StoryMarks";
import { byColumn, type Story } from "../domain/stories";
import type { Status } from "../domain/status";
import { fromList, useStoryPanel } from "./useStoryPanel";

// how many of a long column of shipped stories show before the rest fold
const few = 3;

// the stations that wait on the developer
const waitsOnYou: Status[] = ["review", "to-test"];

function Card({ story }: { story: Story }) {
  const panel = useStoryPanel();
  return (
    <Link
      to={panel.to(story.number)}
      state={fromList}
      className={`group flex flex-col gap-2 rounded-[10px] border bg-pane p-3 hover:bg-hover ${
        story.status === "review" ? "border-needs-you" : "border-border"
      }`}
    >
      <div className="flex items-center gap-2">
        <StatusRing status={story.status} />
        <span className="text-muted">{story.number}</span>
        <TypeLetter type={story.type} />
      </div>
      <span className="break-words group-hover:underline">{story.title}</span>
      <div className="flex">
        <FeatureChip feature={story.feature} />
      </div>
    </Link>
  );
}

function Cards({ stories }: { stories: Story[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {stories.map((story) => (
        <li key={story.number}>
          <Card story={story} />
        </li>
      ))}
    </ul>
  );
}

// Read-only: where a story is follows from the work on it, not from a drag.
export function Board({ stories }: { stories: Story[] }) {
  return (
    <div className="mt-6 grid gap-3 tabular-nums sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      {byColumn(stories).map((column) => {
        const id = `column-${column.status}`;
        // the newest of what is shipped show first
        const shipped = column.status === "done";
        const shown = shipped ? column.stories.slice(-few).reverse() : column.stories;
        const folded = shipped ? column.stories.slice(0, -few).reverse() : [];
        return (
          <section
            key={column.status}
            aria-labelledby={id}
            className={`flex flex-col gap-2 self-start rounded-[10px] p-2 ${
              waitsOnYou.includes(column.status) ? "bg-needs-you/5" : "bg-raised"
            }`}
          >
            <div className="flex items-baseline gap-2 px-1 py-1">
              <h2 id={id} className="text-base font-semibold">
                {column.name}
              </h2>
              <span className="text-muted">{column.stories.length}</span>
            </div>
            {column.stories.length === 0 ? (
              <p className="px-1 pb-1 text-muted">None</p>
            ) : (
              <Cards stories={shown} />
            )}
            {folded.length > 0 && (
              <details>
                <summary className="flex min-h-10 cursor-pointer items-center px-1 text-muted hover:text-text">
                  {folded.length} more shipped
                </summary>
                <Cards stories={folded} />
              </details>
            )}
          </section>
        );
      })}
    </div>
  );
}

import { StatusRing } from "../app/StatusRing";
import { shares, type Story } from "../domain/stories";
import type { Status } from "../domain/status";

const bars: Record<Status, string> = {
  open: "bg-queued-bar",
  working: "bg-building-bar",
  review: "bg-needs-you",
  "to-test": "bg-testing-bar",
  done: "bg-shipped-bar",
};

// how far the feature has come: one bar split by station, and the counts under it
export function FeatureProgress({ stories }: { stories: Story[] }) {
  const parts = shares(stories);
  const shipped = parts.find((part) => part.status === "done")!.count;
  return (
    <section aria-labelledby="progress" className="mt-8 tabular-nums">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 pb-3">
        <h2 id="progress" className="text-base font-semibold">
          Progress
        </h2>
        <p className="text-secondary">
          {shipped} of {stories.length} shipped
        </p>
      </div>
      {/* the counts under it say the same in words */}
      <div
        aria-hidden="true"
        data-testid="bar"
        className="flex h-2.5 overflow-hidden rounded-full bg-border"
      >
        {parts
          .filter((part) => part.count > 0)
          .map((part) => (
            <div
              key={part.status}
              data-testid={`bar-${part.status}`}
              // a line of the pane between two stations, within the station's share
              className={`border-pane not-first:border-l-2 ${bars[part.status]}`}
              style={{ width: `${100 * part.share}%` }}
            />
          ))}
      </div>
      <ul aria-label="Stories by station" className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
        {parts.map((part) => (
          <li key={part.status} className="flex items-center gap-2">
            <StatusRing status={part.status} />
            <span className="text-secondary">{part.name}</span>{" "}
            <span className="font-semibold">{part.count}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

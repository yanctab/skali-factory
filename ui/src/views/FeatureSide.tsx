import type { ReactNode } from "react";
import { Link } from "react-router";
import { day } from "../app/day";
import { StatusRing } from "../app/StatusRing";
import { byStation, stations, type Story } from "../domain/stories";
import { fromList, useStoryPanel } from "./useStoryPanel";

function Part({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="border-t border-hairline pt-4">
      <h2 id={id} className="pb-1 text-xs font-semibold text-faint">
        {title}
      </h2>
      {children}
    </section>
  );
}

type RowsProps = { stories: Story[]; note: (story: Story) => ReactNode };

// stories in a narrow column, each opening its panel
function Rows({ stories, note }: RowsProps) {
  const panel = useStoryPanel();
  return (
    <ul>
      {stories.map((story) => (
        <li key={story.number}>
          <Link
            to={panel.to(story.number)}
            state={fromList}
            className="group grid min-h-11 grid-cols-[1rem_minmax(0,1fr)] items-start gap-x-2 rounded-lg py-2 hover:bg-hover"
          >
            <span className="pt-0.5">
              <StatusRing status={story.status} />
            </span>
            <span>
              <span className="block leading-snug">
                <span className="text-muted">{story.number}</span>{" "}
                <span className="group-hover:underline">{story.title}</span>
              </span>
              <span className="block text-xs text-muted">{note(story)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const station = (story: Story) => stations.find((station) => station.status === story.status)!.name;

type Props = {
  project: string;
  giteaAddress: string;
  planned: string;
  // the feature's own; nothing while they are read
  stories?: Story[];
};

// What Gitea holds about the feature beside its stories and its text. It holds
// nothing that says what done means for a feature, so that is not shown.
export function FeatureSide({ project, giteaAddress, planned, stories }: Props) {
  // Review and Testing are the stations that wait on the developer
  const needsYou = byStation(stories ?? [])
    .filter((group) => group.status === "review" || group.status === "to-test")
    .flatMap((group) => group.stories);
  const atWork = (stories ?? []).filter((story) => story.status === "working");
  const repos = [...new Set((stories ?? []).flatMap((story) => story.repo ?? []))].sort();
  return (
    <aside aria-label="About the feature" className="flex min-w-0 flex-col gap-5 tabular-nums">
      {stories && (
        <>
          <Part id="needs-you" title="Needs you">
            {needsYou.length ? (
              <Rows stories={needsYou} note={station} />
            ) : (
              <p className="text-secondary">Nothing waits on you.</p>
            )}
          </Part>
          <Part id="at-work" title="Agents at work">
            {atWork.length ? (
              <Rows stories={atWork} note={(story) => story.assignee} />
            ) : (
              <p className="text-secondary">No story is being built.</p>
            )}
          </Part>
          {repos.length > 0 && (
            <Part id="repos" title="Repos">
              <ul className="flex flex-wrap gap-2">
                {repos.map((repo) => (
                  <li key={repo}>
                    <a
                      href={`${giteaAddress}/${project}/${repo}`}
                      className="flex min-h-10 items-center rounded-full border border-strong px-3.5 text-secondary hover:bg-hover"
                    >
                      {repo}
                    </a>
                  </li>
                ))}
              </ul>
            </Part>
          )}
        </>
      )}
      <Part id="planned" title="Planned">
        <p>
          <time dateTime={planned}>{day(planned)}</time>
        </p>
      </Part>
    </aside>
  );
}

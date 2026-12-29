import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import type { Gitea } from "../api/gitea";
import { Page } from "../app/Page";
import { ReadError } from "../app/ReadError";
import { loadFeatures, type Feature } from "../domain/features";

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

type RowProps = { feature: Feature; to: string; inGitea: string };

function Row({ feature, to, inGitea }: RowProps) {
  const shipped = feature.total ? (100 * feature.done) / feature.total : 0;
  const page = (
    <Link
      to={to}
      className="group grid min-h-11 min-w-0 flex-1 items-center gap-x-6 gap-y-2 px-2 py-3 hover:bg-hover lg:grid-cols-[minmax(0,1fr)_10rem_8rem_10rem]"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-muted">F{feature.id}</span>
        <span className="font-semibold group-hover:underline">{feature.title}</span>
        {feature.repos.length > 0 && (
          <ul aria-label="Repos" className="flex flex-wrap gap-1.5">
            {feature.repos.map((repo) => (
              <li key={repo} className="rounded-full border border-border px-2 text-xs text-muted">
                {repo}
              </li>
            ))}
          </ul>
        )}
      </div>
      {/* the figures beside it say the same in words */}
      <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-border">
        <div className="h-full bg-shipped-bar" style={{ width: `${shipped}%` }} />
      </div>
      <span className="text-secondary">
        {feature.done} of {feature.total} shipped
      </span>
      <span className="text-muted lg:text-right">
        Updated <time dateTime={feature.updated}>{day.format(new Date(feature.updated))}</time>
      </span>
    </Link>
  );
  const gitea = (
    <a
      href={inGitea}
      className="flex min-h-10 flex-none items-center px-2 text-needs-you-text hover:underline"
    >
      Open in Gitea
    </a>
  );
  return (
    <div className="flex flex-wrap items-center gap-x-2">
      {page}
      {gitea}
    </div>
  );
}

export function Features({ gitea, giteaAddress }: { gitea: Gitea; giteaAddress: string }) {
  const project = useParams().project!;
  const features = useQuery({
    queryKey: ["features", project],
    queryFn: () => loadFeatures(gitea, project),
  });
  return (
    <Page
      breadcrumb={[project, "Features"]}
      inGitea={`${giteaAddress}/${project}/plan/milestones`}
      title="Features"
    >
      {features.error ? (
        <ReadError
          what="The features"
          error={features.error}
          onRetry={() => void features.refetch()}
        />
      ) : !features.data ? (
        <p className="mt-2 text-secondary">Loading the features.</p>
      ) : features.data.length === 0 ? (
        <p className="mt-2 max-w-md text-secondary">
          No features yet. A feature is a milestone in {project}/plan.
        </p>
      ) : (
        <ul
          aria-label="Features"
          className="mt-6 tabular-nums divide-y divide-hairline border-y border-hairline"
        >
          {features.data.map((feature) => (
            <li key={feature.id}>
              <Row
                feature={feature}
                to={`/${project}/features/${feature.id}`}
                // Gitea's API gives no address for a milestone
                inGitea={`${giteaAddress}/${project}/plan/milestone/${feature.id}`}
              />
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

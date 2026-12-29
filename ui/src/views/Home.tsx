import type { Gitea } from "../api/gitea";
import { Page } from "../app/Page";
import { ReadError } from "../app/ReadError";
import type { Project } from "../domain/projects";
import { useProjects } from "./useProjects";

function hint(projects?: Project[]) {
  if (!projects) return "Loading your projects.";
  if (projects.length === 0)
    return "You are not in a project yet. just project <name> makes one, in skali-factory.";
  return "Choose a project in the sidebar to see its features.";
}

export function Home({ gitea, giteaAddress }: { gitea: Gitea; giteaAddress: string }) {
  const projects = useProjects(gitea);
  return (
    <Page breadcrumb={["skáli"]} inGitea={giteaAddress} title="Your projects">
      {projects.error ? (
        <ReadError
          what="Your projects"
          error={projects.error}
          onRetry={() => void projects.refetch()}
        />
      ) : (
        <p className="mt-2 max-w-md text-secondary">{hint(projects.data)}</p>
      )}
    </Page>
  );
}

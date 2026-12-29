import { useQuery } from "@tanstack/react-query";
import type { Gitea } from "../api/gitea";
import { loadProjects, type Project } from "../domain/projects";
import { ProjectList } from "./ProjectList";
import { Alert } from "./Alert";
import { Wordmark } from "./Wordmark";

function hint(projects?: Project[]) {
  if (!projects) return "Loading your projects.";
  if (projects.length === 0)
    return "You are not in a project yet. just project <name> makes one, in skali-factory.";
  return "Choose a project in the sidebar to open it in Gitea.";
}

type Props = { gitea: Gitea; giteaAddress: string; onLogOut: () => void };

export function Shell({ gitea, giteaAddress, onLogOut }: Props) {
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => loadProjects(gitea) });
  return (
    <div className="grid min-h-screen grid-cols-1 content-start gap-3 p-3 md:grid-cols-[15rem_minmax(0,1fr)] md:content-stretch">
      <aside className="flex flex-col gap-5 pt-2">
        <div className="px-2">
          <Wordmark />
        </div>
        <div>
          <h2 id="projects" className="px-2 pb-1 text-xs font-semibold text-faint">
            Projects
          </h2>
          <nav aria-labelledby="projects">
            <ProjectList projects={projects.data ?? []} gitea={giteaAddress} />
          </nav>
        </div>
        <button
          type="button"
          className="h-10 cursor-pointer self-start rounded-[7px] px-2 text-muted hover:bg-hover hover:text-text md:mt-auto"
          onClick={onLogOut}
        >
          Log out
        </button>
      </aside>
      <main className="min-w-0 rounded-xl border border-border bg-pane shadow-pane">
        <header className="flex min-h-12 items-center justify-between gap-4 border-b border-hairline px-5 md:px-8">
          <nav aria-label="Breadcrumb">
            <span aria-current="page">skáli</span>
          </nav>
          <a
            className="flex min-h-10 items-center text-needs-you-text hover:underline"
            href={giteaAddress}
          >
            Open in Gitea
          </a>
        </header>
        <div className="px-5 py-10 md:px-8">
          <h1 className="text-[30px] leading-tight font-bold tracking-[-0.03em] text-balance">
            Your projects
          </h1>
          {projects.error ? (
            <Alert>
              <p>Your projects could not be read: {projects.error.message}</p>
              <button
                type="button"
                className="mt-2 h-10 cursor-pointer rounded-lg border border-strong px-4 font-semibold text-text hover:bg-hover"
                onClick={() => void projects.refetch()}
              >
                Try again
              </button>
            </Alert>
          ) : (
            <p className="mt-2 max-w-md text-secondary">{hint(projects.data)}</p>
          )}
        </div>
      </main>
    </div>
  );
}

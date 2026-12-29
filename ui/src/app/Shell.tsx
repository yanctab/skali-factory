import { Outlet } from "react-router";
import type { Gitea } from "../api/gitea";
import { useProjects } from "../views/useProjects";
import { ProjectList } from "./ProjectList";
import { Wordmark } from "./Wordmark";

type Props = { gitea: Gitea; onLogOut: () => void };

export function Shell({ gitea, onLogOut }: Props) {
  const projects = useProjects(gitea);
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
            <ProjectList projects={projects.data ?? []} />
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
        <Outlet />
      </main>
    </div>
  );
}

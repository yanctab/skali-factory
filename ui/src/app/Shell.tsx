import { NavLink, Outlet } from "react-router";
import type { Gitea } from "../api/gitea";
import { CommandPalette } from "../components/CommandPalette";
import { useInbox } from "../views/useInbox";
import { useProjects } from "../views/useProjects";
import { ProjectList } from "./ProjectList";
import { useTabTitle } from "./useTabTitle";
import { Wordmark } from "./Wordmark";

type Props = { gitea: Gitea; onLogOut: () => void };

export function Shell({ gitea, onLogOut }: Props) {
  const projects = useProjects(gitea);
  const waiting = useInbox(gitea).data?.length ?? 0;
  useTabTitle(waiting);
  return (
    <div className="grid min-h-screen grid-cols-1 content-start gap-3 p-3 md:grid-cols-[15rem_minmax(0,1fr)] md:content-stretch">
      <aside className="flex flex-col gap-5 pt-2">
        <div className="flex items-center justify-between px-2">
          <Wordmark />
          <CommandPalette gitea={gitea} projects={projects.data ?? []} />
        </div>
        <nav aria-label="Overview">
          <NavLink
            to="/"
            end
            className="flex min-h-10 items-center justify-between rounded-[7px] px-2 hover:bg-hover aria-[current=page]:bg-hover"
          >
            Needs you
            {waiting > 0 && (
              <span className="rounded-full border border-needs-you/40 bg-needs-you/10 px-2 text-xs leading-5 text-needs-you-text tabular-nums">
                {waiting}
              </span>
            )}
          </NavLink>
        </nav>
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

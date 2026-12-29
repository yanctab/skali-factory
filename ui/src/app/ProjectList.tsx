import { NavLink } from "react-router";
import type { Project } from "../domain/projects";

// a tile colour of its own for each project, and grey for made-up data
const tiles = ["bg-needs-you/15 text-needs-you-text", "bg-building/15 text-building"];
const madeUpTile = "bg-queued/15 text-queued";

export function ProjectList({ projects }: { projects: Project[] }) {
  return (
    <ul>
      {projects.map((project, index) => (
        <li key={project.name}>
          <NavLink
            to={`/${project.name}`}
            className="flex min-h-10 items-center gap-2.5 rounded-[7px] px-2 hover:bg-hover aria-[current=page]:bg-hover"
          >
            <span
              aria-hidden="true"
              className={`grid size-5 flex-none place-items-center rounded-[5px] text-xs font-bold ${
                project.madeUp ? madeUpTile : tiles[index % tiles.length]
              }`}
            >
              {project.name[0]}
            </span>
            <span className="truncate">{project.name}</span>
            {project.madeUp && (
              <span className="ml-auto flex-none text-xs text-muted">made-up data</span>
            )}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

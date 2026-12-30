import { NavLink, useMatch } from "react-router";
import type { Project } from "../domain/projects";

// a tile colour of its own for each project, and grey for made-up data
const tiles = ["bg-needs-you/15 text-needs-you-text", "bg-building/15 text-building"];
const madeUpTile = "bg-queued/15 text-queued";

const row =
  "flex min-h-10 items-center rounded-[7px] px-2 hover:bg-hover aria-[current=page]:bg-hover";

export function ProjectTile({ project, index }: { project: Project; index: number }) {
  return (
    <span
      aria-hidden="true"
      className={`grid size-5 flex-none place-items-center rounded-[5px] text-xs font-bold ${
        project.madeUp ? madeUpTile : tiles[index % tiles.length]
      }`}
    >
      {project.name[0]}
    </span>
  );
}

// the views of a project, under its row while you are in it
function Views({ project }: { project: string }) {
  return (
    <ul className="ml-[18px] border-l border-border pl-2">
      <li>
        <NavLink to={`/${project}/stories`} className={row}>
          Stories
        </NavLink>
      </li>
      <li>
        <NavLink to={`/${project}`} end className={row}>
          Features
        </NavLink>
      </li>
    </ul>
  );
}

export function ProjectList({ projects }: { projects: Project[] }) {
  const current = useMatch("/:project/*")?.params.project;
  return (
    <ul>
      {projects.map((project, index) => (
        <li key={project.name}>
          <NavLink to={`/${project.name}`} end className={`${row} gap-2.5`}>
            <ProjectTile project={project} index={index} />
            <span className="truncate">{project.name}</span>
            {project.madeUp && (
              <span className="ml-auto flex-none text-xs text-muted">made-up data</span>
            )}
          </NavLink>
          {project.name === current && <Views project={project.name} />}
        </li>
      ))}
    </ul>
  );
}

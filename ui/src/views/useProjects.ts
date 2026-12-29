import { useQuery } from "@tanstack/react-query";
import type { Gitea } from "../api/gitea";
import { loadProjects } from "../domain/projects";

// read once for the sidebar and the home page
export const useProjects = (gitea: Gitea) =>
  useQuery({ queryKey: ["projects"], queryFn: () => loadProjects(gitea) });

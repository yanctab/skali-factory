import { useQuery } from "@tanstack/react-query";
import type { Gitea } from "../api/gitea";
import { loadInbox } from "../domain/inbox";
import { useProjects } from "./useProjects";

// read once for the start page, the sidebar and the tab's title
export function useInbox(gitea: Gitea) {
  const projects = useProjects(gitea).data?.map((project) => project.name);
  return useQuery({
    queryKey: ["inbox", projects],
    queryFn: () => loadInbox(gitea, projects!),
    enabled: projects !== undefined,
    // the tab's title is read while you are elsewhere, so it is read anew there
    refetchInterval: 60_000,
    refetchIntervalInBackground: true,
  });
}

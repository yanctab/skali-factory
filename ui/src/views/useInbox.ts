import { useQuery } from "@tanstack/react-query";
import type { Gitea } from "../api/gitea";
import { loadInbox } from "../domain/inbox";
import { inboxInterval } from "../domain/refresh";
import { useProjects } from "./useProjects";
import { useTabVisible } from "./useTabVisible";

// read once for the start page, the sidebar and the tab's title
export function useInbox(gitea: Gitea) {
  const projects = useProjects(gitea).data?.map((project) => project.name);
  const visible = useTabVisible();
  return useQuery({
    queryKey: ["inbox", projects],
    queryFn: () => loadInbox(gitea, projects!),
    enabled: projects !== undefined,
    refetchInterval: inboxInterval(visible),
    refetchIntervalInBackground: true,
  });
}

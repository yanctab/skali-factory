import type { Query, QueryClient } from "@tanstack/react-query";

// How often Gitea is read anew, since it cannot say that something changed.
export const visibleInterval = 15_000;

// Needs you is also read in a hidden tab, more seldom, so that the count in the
// tab's title is true when it is seen from another tab. Nothing else is.
export const inboxInterval = (visible: boolean) => (visible ? visibleInterval : 60_000);

const isCheck = (query: Query) => query.queryKey[0] === "approval";

// Reads everything anew after an action. The checks of the pull requests are not
// waited for: that of one which conflicts takes ten seconds.
export function readAnew(queries: QueryClient) {
  void queries.invalidateQueries({ predicate: isCheck });
  return queries.invalidateQueries({ predicate: (query) => !isCheck(query) });
}

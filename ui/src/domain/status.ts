// The status of a story, derived as `skali-work feature stories` derives it.
// Where they differ, skali-work is right.

export type Status = "open" | "working" | "review" | "to-test" | "done";

export type Pull = { url: string; state: "OPEN" | "MERGED" | "CLOSED"; draft?: boolean };

type Column = {
  title: string;
  issues: { number: number; repository: { full_name: string } }[];
};

type TimelineEntry = {
  type: string;
  ref_issue?: {
    html_url: string;
    body: string;
    state: string;
    pull_request: { merged: boolean; draft?: boolean };
  } | null;
};

// The column of each story of the plan, such as "in-progress". The board is the
// organisation's, so it may hold issues of other repos.
export function places(columns: Column[], plan: string) {
  return new Map(
    columns.flatMap((column) => {
      const place = column.title.toLowerCase().replaceAll(" ", "-");
      return column.issues
        .filter((issue) => issue.repository.full_name === plan)
        .map((issue) => [issue.number, place] as const);
    }),
  );
}

// The pull requests in a story's timeline that have the line "For <ref>",
// where ref is such as club/plan#12.
export function pullsOf(timeline: TimelineEntry[], ref: string): Pull[] {
  const pulls = timeline.flatMap((entry) => {
    const pull = entry.type === "pull_ref" ? entry.ref_issue : null;
    if (!pull?.body.replaceAll("\r", "").split("\n").includes(`For ${ref}`)) return [];
    const state: Pull["state"] = pull.pull_request.merged
      ? "MERGED"
      : pull.state === "open"
        ? "OPEN"
        : "CLOSED";
    return { url: pull.html_url, state, draft: pull.pull_request.draft };
  });
  return [...new Map(pulls.map((pull) => [pull.url, pull])).values()];
}

// a story that is not on the board is in Todo
export function storyStatus(issue: { state: string }, column = "todo", pulls: Pull[]): Status {
  if (issue.state === "closed") return "done";
  const open = pulls.filter((pull) => pull.state === "OPEN");
  // a draft is still the agent's work, wherever the board has the story
  if (open.length > 0) return open.every((pull) => pull.draft) ? "working" : "review";
  if (column === "to-test" || column === "done") return "to-test";
  if (column === "todo") return "open";
  // merged, and nobody has moved it on the board
  return pulls.some((pull) => pull.state === "MERGED") ? "to-test" : "working";
}

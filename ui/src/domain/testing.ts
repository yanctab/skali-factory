// Testing a story, by the rules of `skali-work story pass` and `story fail`.
// Where they differ, skali-work is right, but for one choice: see testable.

import type { Gitea } from "../api/gitea";
import { loadBlockers, type Blocker } from "./blockers";
import { places } from "./status";
import { loadBoard } from "./stories";

type Issue = { state: string };

// Whether a story can be passed or failed: its card is in To test. skali-work
// also takes a manual test in In progress; the interface does not, since it
// shows that as Building. A story that is not on the board is in Todo.
export function testable(issue: Issue, column = "todo") {
  return issue.state === "open" && column === "to-test";
}

// Why a story cannot be passed yet, or null when it can: every story that it
// builds on must pass first.
export function canPass(number: number, blockers: Blocker[]) {
  const first = blockers.filter((blocker) => blocker.open);
  if (first.length === 0) return null;
  const names = first.map((blocker) => `${blocker.number} ${blocker.title}`).join(" and ");
  return `Story ${number} builds on ${names}, which must pass first.`;
}

// The story as it is now, when it waits for a test, and what moves its card:
// it may have changed since the page was read.
async function toBeTested(gitea: Gitea, project: string, number: number) {
  const path = `/repos/${project}/plan/issues/${number}`;
  const [issue, board] = await Promise.all([
    gitea.get<Issue & { id: number }>(path),
    loadBoard(gitea, project),
  ]);
  if (issue.state !== "open") throw new Error(`Story ${number} is closed.`);
  if (!testable(issue, places(board.columns, `${project}/plan`).get(number))) {
    throw new Error(`Story ${number} is not to be tested: its card is not in To test.`);
  }
  const say = (body: string) => gitea.send("POST", `${path}/comments`, { body });
  async function move(title: string) {
    const column = board.columns.find((column) => column.title === title);
    if (!column) throw new Error(`The board of ${project} has no column "${title}".`);
    await gitea.send("POST", `${board.path}/${column.id}/issues/${issue.id}`);
  }
  return { path, say, move };
}

// Tested and good: the note, if there is one, is a comment, the story is closed
// and its card is in Done.
export async function pass(gitea: Gitea, project: string, number: number, note = "") {
  const story = await toBeTested(gitea, project, number);
  const blockers = await loadBlockers(gitea, project, [number]);
  const refusal = canPass(number, blockers.get(number)!);
  if (refusal) throw new Error(refusal);
  if (note.trim()) await story.say(note.trim());
  await gitea.send("PATCH", story.path, { state: "closed" });
  await story.move("Done");
}

// Tested and not good: what went wrong is a comment, and the card goes back to
// Todo. The story stays open.
export async function fail(gitea: Gitea, project: string, number: number, note: string) {
  if (!note.trim()) throw new Error("A story that fails needs a note about what went wrong.");
  const story = await toBeTested(gitea, project, number);
  await story.say(note.trim());
  await story.move("Todo");
}

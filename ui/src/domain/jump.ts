import type { Status } from "./status";

// somewhere that the command menu can go
export type Entry = {
  kind: "story" | "feature" | "project";
  // a story's or a feature's
  number: number | null;
  title: string;
  project: string;
  // the address in the interface
  to: string;
  // a story's stage
  status?: Status;
};

const groups = [
  { kind: "story", name: "Stories" },
  { kind: "feature", name: "Features" },
  { kind: "project", name: "Projects" },
] as const;

// the stations where something is going on
const active: (Status | undefined)[] = ["working", "review", "to-test"];

// how a number can be written: a feature's also as F9
const written = ({ kind, number }: Entry) =>
  number === null ? [] : kind === "feature" ? [`${number}`, `f${number}`] : [`${number}`];

// Every word of what is typed is in the title, or begins the number. With
// nothing typed: the stories that are going on, and the projects.
export function jump(entries: Entry[], query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (entry: Entry) =>
    words.length === 0
      ? entry.kind === "project" || active.includes(entry.status)
      : words.every(
          (word) =>
            entry.title.toLowerCase().includes(word) ||
            written(entry).some((number) => number.startsWith(word)),
        );
  // the number that was typed comes before the longer ones that begin with it
  const rank = (entry: Entry) => (written(entry).some((n) => words.includes(n)) ? 0 : 1);
  const found = entries.filter(matches).sort((a, b) => rank(a) - rank(b));
  return groups
    .map(({ kind, name }) => ({ name, entries: found.filter((entry) => entry.kind === kind) }))
    .filter((group) => group.entries.length > 0);
}

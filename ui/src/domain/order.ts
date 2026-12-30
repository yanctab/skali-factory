import type { Blocker } from "./blockers";
import type { Story } from "./stories";

// a story that a card comes after; where it is, when it is not in the feature
export type After = { number: number; where: string | null };
export type Card = { story: Story; after: After[] };

const columnNames = ["Can start now", "After those", "Then", "Last"];

// the plan's story that a blocker is, unless it is an issue of another repo
function storyOf(project: string, blocker: Blocker, stories: Map<number, Story>) {
  const [owner, repo] = new URL(blocker.url).pathname.split("/").slice(-4);
  if (owner === project && repo === "plan") return { story: stories.get(blocker.number) };
  return { repo: `${owner}/${repo}` };
}

// the feature of a blocker that is in another one than the story, as F1
export function otherFeatureOf(
  project: string,
  blocker: Blocker,
  feature: number | undefined,
  stories: Map<number, Story>,
) {
  const other = storyOf(project, blocker, stories).story?.feature;
  return other && other.id !== feature ? `F${other.id}` : null;
}

// As for `skali-work`, a blocker holds a story back until its work is merged:
// a story of the plan until it is in testing, an issue elsewhere while it is open
export function holdsBack(project: string, blocker: Blocker, stories: Map<number, Story>) {
  const { story } = storyOf(project, blocker, stories);
  return story ? story.status !== "done" && story.status !== "to-test" : blocker.open;
}

// whether a story is shown to wait on a blocker of its own: a shipped one waits
// on nothing, also while the blocker's work is not merged
export function waitsOn(
  project: string,
  story: Story,
  blocker: Blocker,
  stories: Map<number, Story>,
) {
  return story.status !== "done" && holdsBack(project, blocker, stories);
}

// The order of work of a feature: its stories that are not shipped and wait on
// a story, or are waited on, in columns by what still holds them back. As for
// `skali-work`, a blocker holds a story back until its work is merged.
export function orderOf(
  project: string,
  feature: number,
  stories: Story[],
  blockers: Map<number, Blocker[]>,
) {
  const all = new Map(stories.map((story) => [story.number, story]));
  const its = stories.filter((story) => story.feature?.id === feature);
  const left = its.filter((story) => story.status !== "done");
  const waitedOn = new Set(
    left.flatMap((story) =>
      (blockers.get(story.number) ?? []).flatMap(
        (blocker) => storyOf(project, blocker, all).story?.number ?? [],
      ),
    ),
  );

  const waiting = left
    .filter((story) => blockers.get(story.number)?.length || waitedOn.has(story.number))
    .map((story) => {
      const after: After[] = [];
      // the stories of the feature, and whether there is one outside it, that hold it
      const holders: number[] = [];
      let heldOutside = false;
      for (const blocker of blockers.get(story.number) ?? []) {
        const { story: other, repo } = storyOf(project, blocker, all);
        const inside = other?.feature?.id === feature;
        const where = inside
          ? null
          : (repo ?? (other?.feature ? `F${other.feature.id}` : "no feature"));
        after.push({ number: blocker.number, where });
        if (!holdsBack(project, blocker, all)) continue;
        if (inside) holders.push(other.number);
        else heldOutside = true;
      }
      return { card: { story, after }, holders, heldOutside };
    });

  // a card is placed when everything that holds it is, one column after the last
  const columnOf = new Map<number, number>();
  let rest = waiting;
  for (let before = -1; before !== rest.length;) {
    before = rest.length;
    rest = rest.filter(({ card, holders, heldOutside }) => {
      if (!holders.every((holder) => columnOf.has(holder))) return true;
      const column = Math.max(
        heldOutside ? 1 : 0,
        ...holders.map((holder) => columnOf.get(holder)! + 1),
      );
      columnOf.set(card.story.number, column);
      return false;
    });
  }

  const last = columnNames.length - 1;
  const used = Math.min(last, Math.max(0, ...columnOf.values()));
  return {
    columns: columnNames.slice(0, used + 1).map((name, column) => ({
      name,
      cards: waiting
        .map(({ card }) => card)
        .filter((card) => Math.min(last, columnOf.get(card.story.number) ?? -1) === column),
    })),
    // these wait on each other, or on one that does: no column is true for them
    stuck: rest.map(({ card }) => card),
    unordered: left.length - waiting.length,
    shipped: its.length - left.length,
  };
}

// a story's chain: itself, what it builds on and what waits for it, all the way
export function chainOf(cards: Card[], story: number) {
  const builtOn = new Map(
    cards.map(({ story: { number }, after }) => [
      number,
      after.flatMap((blocker) => (blocker.where === null ? blocker.number : [])),
    ]),
  );
  const waiters = (number: number) =>
    [...builtOn].filter(([, on]) => on.includes(number)).map(([waiter]) => waiter);
  // a story is followed once, so that a circle ends
  const reach = (next: (number: number) => number[]) => {
    const found = new Set([story]);
    for (const number of found) {
      // a shipped blocker has no card
      for (const other of next(number)) if (builtOn.has(other)) found.add(other);
    }
    return found;
  };
  return new Set([...reach((number) => builtOn.get(number) ?? []), ...reach(waiters)]);
}

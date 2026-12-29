import { useEffect, useState } from "react";
import { Link } from "react-router";
import { StatusRing } from "../app/StatusRing";
import type { Blocker } from "../domain/blockers";
import { chainOf, orderOf, type Card } from "../domain/order";
import { stations, type Story } from "../domain/stories";
import type { Status } from "../domain/status";

const stationText: Record<Status, string> = {
  open: "text-queued",
  working: "text-building",
  review: "text-needs-you-text",
  "to-test": "text-testing",
  done: "text-shipped",
};

const afterWords = (card: Card) =>
  card.after.map(({ number, where }) => (where ? `${number} in ${where}` : number)).join(", ");

// how a card stands to the selected one; nothing when none is selected
type InChain = "selected" | "lit" | "dimmed" | undefined;

const looks = {
  none: "border-strong bg-raised hover:bg-hover",
  selected: "border-needs-you bg-needs-you/10 ring-1 ring-needs-you",
  lit: "border-needs-you bg-needs-you/5",
  // no fill and muted text, which stays readable
  dimmed: "border-strong text-muted hover:bg-hover",
};

type Select = { chainOfCard: (card: Card) => InChain; onSelect: (story: number) => void };

function StoryCard({ card, chainOfCard, onSelect }: { card: Card } & Select) {
  const { number, title, status } = card.story;
  const chain = chainOfCard(card);
  return (
    <button
      type="button"
      aria-pressed={chain === "selected"}
      data-chain={chain}
      onClick={() => onSelect(number)}
      className={`block w-full cursor-pointer rounded-[10px] border px-3 py-2.5 text-left ${looks[chain ?? "none"]}`}
    >
      <span className="flex items-center gap-2 text-xs">
        <StatusRing status={status} />
        <span className="font-semibold">{number}</span>
        <span className={`ml-auto ${chain === "dimmed" ? "" : stationText[status]}`}>
          {stations.find((station) => station.status === status)!.name}
        </span>
      </span>
      <span className="mt-1.5 block leading-snug">{title}</span>
      {card.after.length > 0 && (
        <span className="mt-1.5 block text-xs text-muted">After {afterWords(card)}</span>
      )}
    </button>
  );
}

function Column({ name, cards, ...select }: { name: string; cards: Card[] } & Select) {
  return (
    <div className="min-w-0">
      <h3 className="pb-2 text-xs font-semibold text-faint">{name}</h3>
      <ul aria-label={name} className="flex flex-col gap-2">
        {cards.map((card) => (
          <li key={card.story.number}>
            <StoryCard card={card} {...select} />
          </li>
        ))}
      </ul>
      {cards.length === 0 && <p className="text-muted">Nothing.</p>}
    </div>
  );
}

// the selected card, which a second selection or Escape clears
function useSelection(cards: Card[]) {
  const [picked, setPicked] = useState<number | null>(null);
  // the card may have left the order since
  const selected = cards.some((card) => card.story.number === picked) ? picked : null;
  useEffect(() => {
    if (selected === null) return;
    const clear = (event: KeyboardEvent) => {
      // in a story's panel, Escape closes the panel and nothing else
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) setPicked(null);
    };
    document.addEventListener("keydown", clear);
    return () => document.removeEventListener("keydown", clear);
  }, [selected]);

  const chain = selected === null ? null : chainOf(cards, selected);
  const chainOfCard = ({ story: { number } }: Card): InChain => {
    if (!chain) return undefined;
    if (number === selected) return "selected";
    return chain.has(number) ? "lit" : "dimmed";
  };
  return {
    selected,
    others: chain ? [...chain].filter((number) => number !== selected).sort((a, b) => a - b) : [],
    chainOfCard,
    onSelect: (story: number) => setPicked(story === selected ? null : story),
  };
}

const list = new Intl.ListFormat("en-GB");

const plural = (count: number) => (count === 1 ? "story" : "stories");

type Props = {
  project: string;
  feature: number;
  // all of the project's, for the blockers that are in another feature
  stories: Story[];
  blockers: Map<number, Blocker[]>;
};

export function OrderOfWork({ project, feature, stories, blockers }: Props) {
  const { columns, stuck, unordered, shipped } = orderOf(project, feature, stories, blockers);
  const cards = [...columns.flatMap((column) => column.cards), ...stuck];
  const { selected, others, ...select } = useSelection(cards);
  return (
    <section
      aria-labelledby="order"
      className="@container mt-8 border-t border-hairline pt-6 tabular-nums"
    >
      <h2 id="order" className="pb-3 text-base font-semibold">
        Order of work
      </h2>
      {cards.length > 0 ? (
        <div className="grid gap-x-3 gap-y-5 @md:grid-cols-2 @2xl:grid-cols-4">
          {columns.map((column) => (
            <Column key={column.name} {...column} {...select} />
          ))}
        </div>
      ) : (
        <p className="text-secondary">No story waits on another.</p>
      )}
      {stuck.length > 0 && (
        <div className="mt-5">
          <p className="pb-2 text-wrong">
            These wait on each other, or on one that does. Remove a dependency in Gitea.
          </p>
          <ul
            aria-label="Waiting on each other"
            className="grid gap-2 @md:grid-cols-2 @2xl:grid-cols-4"
          >
            {stuck.map((card) => (
              <li key={card.story.number}>
                <StoryCard card={card} {...select} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {/* what the light on the cards says, for who does not see it */}
      <p role="status" className="sr-only">
        {selected !== null &&
          `Story ${selected} is selected, with ${
            others.length ? list.format(others.map(String)) : "no other story"
          } in its chain.`}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 text-muted">
        {unordered > 0 && (
          <Link
            to={`/${project}/stories?feature=${feature}`}
            className="flex min-h-10 items-center text-needs-you-text underline underline-offset-4"
          >
            {unordered} {plural(unordered)} {unordered === 1 ? "has" : "have"} no order: see Stories
          </Link>
        )}
        {shipped > 0 && (
          <p>
            {shipped} shipped {plural(shipped)} {shipped === 1 ? "is" : "are"} left out.
          </p>
        )}
      </div>
    </section>
  );
}

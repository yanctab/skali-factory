import type { Story } from "../domain/stories";

const names = { story: "Story", bug: "Bug", test: "Test by hand" };

// a letter for what a story is; a bug is something that went wrong
export function TypeLetter({ type }: { type: Story["type"] }) {
  // the room stays, so that the titles of a list line up
  if (!type) return <span className="w-3 flex-none" />;
  return (
    <span
      title={names[type]}
      className={`w-3 flex-none text-xs font-bold ${type === "bug" ? "text-wrong" : "text-muted"}`}
    >
      <span aria-hidden="true">{type[0].toUpperCase()}</span>
      <span className="sr-only">{names[type]}</span>
    </span>
  );
}

export function FeatureChip({ feature }: { feature: Story["feature"] }) {
  if (!feature) return null;
  return (
    <span
      title={feature.title}
      className="max-w-56 flex-none truncate rounded-full border border-border px-2 text-xs text-muted"
    >
      F{feature.id} {feature.title}
    </span>
  );
}

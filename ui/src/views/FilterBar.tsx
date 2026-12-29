import type { Filters } from "../domain/filters";
import { storyTypes, type Story } from "../domain/stories";

const typeNames = { story: "Story", bug: "Bug", test: "Test by hand" };

// the filters are in the address, so that a filtered view can be kept and sent
export function readFilters(search: URLSearchParams): Filters {
  const feature = search.get("feature");
  return {
    feature: feature ? Number(feature) : undefined,
    repo: search.get("repo") ?? undefined,
    type: storyTypes.find((type) => type === search.get("type")),
  };
}

type Choice = { value: string; name: string; count?: number };

type Props = {
  stories: Story[];
  shown: number;
  filters: Filters;
  search: URLSearchParams;
  onChange: (search: URLSearchParams) => void;
};

export function FilterBar({ stories, shown, filters, search, onChange }: Props) {
  const features = new Map(stories.flatMap((s) => (s.feature ? [[s.feature.id, s.feature]] : [])));
  const repos = [...new Set(stories.flatMap((story) => story.repo ?? []))].sort();
  const groups: { key: keyof Filters; label: string; choices: Choice[] }[] = [
    {
      key: "feature",
      label: "Feature",
      choices: [...features.values()]
        .sort((a, b) => a.id - b.id)
        .map((feature) => ({
          value: String(feature.id),
          name: `F${feature.id} ${feature.title}`,
          count: stories.filter((story) => story.feature?.id === feature.id).length,
        })),
    },
    { key: "repo", label: "Repo", choices: repos.map((repo) => ({ value: repo, name: repo })) },
    {
      key: "type",
      label: "Type",
      choices: storyTypes.map((type) => ({ value: type, name: typeNames[type] })),
    },
  ];
  // one choice of each at a time; choosing it again switches it off
  const choose = (key: keyof Filters, value: string) => {
    const next = new URLSearchParams(search);
    if (next.get(key) === value) next.delete(key);
    else next.set(key, value);
    onChange(next);
  };
  return (
    <div className="mt-5 flex flex-col gap-2">
      {groups.map(
        ({ key, label, choices }) =>
          choices.length > 0 && (
            <div key={key} role="group" aria-label={label} className="flex gap-3">
              <span aria-hidden="true" className="w-14 flex-none pt-2.5 text-xs text-faint">
                {label}
              </span>
              <div className="flex min-w-0 flex-wrap gap-1.5">
                {choices.map((choice) => (
                  <button
                    key={choice.value}
                    type="button"
                    aria-pressed={String(filters[key]) === choice.value}
                    onClick={() => choose(key, choice.value)}
                    className="flex min-h-10 max-w-full cursor-pointer items-center gap-2 rounded-full border border-strong px-3.5 text-secondary hover:bg-hover aria-pressed:border-needs-you aria-pressed:bg-needs-you/10 aria-pressed:font-semibold aria-pressed:text-needs-you-text"
                  >
                    <span className="max-w-64 truncate" title={choice.name}>
                      {choice.name}
                    </span>
                    {choice.count !== undefined && (
                      <span className="tabular-nums text-muted">{choice.count}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          ),
      )}
      <p role="status" className="self-end text-xs text-muted tabular-nums">
        {shown} of {stories.length} shown
      </p>
    </div>
  );
}

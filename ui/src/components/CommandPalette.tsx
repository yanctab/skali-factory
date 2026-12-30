import { useEffect, useRef, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import type { Gitea } from "../api/gitea";
import { loadFeatures } from "../domain/features";
import { jump, type Entry } from "../domain/jump";
import type { Project } from "../domain/projects";
import { loadStories, stations } from "../domain/stories";
import { ProjectTile } from "../app/ProjectList";
import { ReadError } from "../app/ReadError";
import { StatusRing } from "../app/StatusRing";
import { typing } from "../app/useListKeys";

const mac = /Mac|iPhone|iPad/.test(navigator.userAgent);
const shortcut = mac ? "⌘K" : "Ctrl K";

type Props = { gitea: Gitea; projects: Project[] };

// the button in the sidebar and ⌘K, which open the command menu over the page
export function CommandPalette({ gitea, projects }: Props) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      const command = mac ? event.metaKey : event.ctrlKey;
      if (!command || event.altKey || event.shiftKey || event.key.toLowerCase() !== "k") return;
      if (typing(event)) return;
      // the browser's own use of the keys, its search field
      event.preventDefault();
      setOpen(true);
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  return (
    <>
      <button
        type="button"
        aria-label={`Command menu, ${shortcut}`}
        className="flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-strong px-3 text-xs text-muted hover:bg-hover hover:text-text"
        onClick={() => setOpen(true)}
      >
        <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5">
          <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.6" />
        </svg>
        {shortcut}
      </button>
      {open && <Menu gitea={gitea} projects={projects} onClose={() => setOpen(false)} />}
    </>
  );
}

// everything that can be jumped to, read as the pages read it
function useEntries(gitea: Gitea, projects: Project[]) {
  const features = useQueries({
    queries: projects.map(({ name }) => ({
      queryKey: ["features", name],
      queryFn: () => loadFeatures(gitea, name),
    })),
  });
  const stories = useQueries({
    queries: projects.map(({ name }) => ({
      queryKey: ["stories", name],
      queryFn: () => loadStories(gitea, name),
    })),
  });
  const entries: Entry[] = projects.flatMap(({ name }, index) => [
    ...(stories[index].data ?? []).map((story) => ({
      kind: "story" as const,
      number: story.number,
      title: story.title,
      project: name,
      to: `/${name}/stories?story=${story.number}`,
      status: story.status,
    })),
    ...(features[index].data ?? []).map((feature) => ({
      kind: "feature" as const,
      number: feature.id,
      title: feature.title,
      project: name,
      to: `/${name}/features/${feature.id}`,
    })),
    { kind: "project" as const, number: null, title: name, project: name, to: `/${name}` },
  ]);
  const reads = [...features, ...stories];
  return {
    entries,
    loading: reads.some((read) => read.isPending),
    failed: reads.find((read) => read.error),
  };
}

function Mark({ entry, projects }: { entry: Entry; projects: Project[] }) {
  if (entry.status) return <StatusRing status={entry.status} />;
  const index = projects.findIndex((project) => project.name === entry.project);
  if (entry.kind === "project") return <ProjectTile project={projects[index]} index={index} />;
  return <span aria-hidden="true" className="size-4 flex-none" />;
}

type RowProps = {
  id: string;
  entry: Entry;
  projects: Project[];
  selected: boolean;
  onPoint: () => void;
  onChoose: () => void;
};

function Row({ id, entry, projects, selected, onPoint, onChoose }: RowProps) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (selected) ref.current!.scrollIntoView({ block: "nearest" });
  }, [selected]);
  const stage = stations.find((station) => station.status === entry.status)?.name;
  return (
    <li
      ref={ref}
      id={id}
      role="option"
      aria-selected={selected}
      className="flex min-h-11 cursor-pointer scroll-mt-8 items-center gap-3 rounded-lg px-3 py-2 aria-selected:bg-hover aria-selected:outline-2 aria-selected:-outline-offset-2 aria-selected:outline-needs-you"
      onPointerMove={onPoint}
      onClick={onChoose}
    >
      <Mark entry={entry} projects={projects} />
      {entry.number !== null && (
        <span className="w-8 flex-none text-muted">
          {entry.kind === "feature" && "F"}
          {entry.number}
        </span>
      )}
      <span className="min-w-0 flex-1">{entry.title}</span>
      {stage && <span className="hidden flex-none text-xs text-muted sm:inline">{stage}</span>}
      {entry.kind !== "project" && (
        <span className="max-w-24 flex-none truncate text-xs text-muted">{entry.project}</span>
      )}
    </li>
  );
}

type MenuProps = Props & { onClose: () => void };

function Menu({ gitea, projects, onClose }: MenuProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const { entries, loading, failed } = useEntries(gitea, projects);
  const groups = jump(entries, query);
  // in the order that they are shown
  const found = groups.flatMap((group) => group.entries);
  const selected = Math.min(at, found.length - 1);

  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    // the field is the first control, so the dialog focuses it
    dialog.current!.showModal();
    return () => from?.focus({ preventScroll: true });
  }, []);

  const choose = (entry: Entry) => {
    onClose();
    void navigate(entry.to);
  };

  return (
    <dialog
      ref={dialog}
      aria-label="Command menu"
      className="command-menu tabular-nums"
      // Escape
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // a press beside the menu is one on the dialog itself
      onClick={(event) => event.target === dialog.current && onClose()}
    >
      <input
        type="text"
        role="combobox"
        aria-label="Jump to a story, feature or project"
        aria-expanded="true"
        aria-controls="command-results"
        aria-activedescendant={selected < 0 ? undefined : `command-${selected}`}
        autoComplete="off"
        spellCheck={false}
        placeholder="Jump to a story, feature or project"
        className="h-13 w-full flex-none rounded-t-[13px] border-b border-border bg-transparent px-5 text-base placeholder:text-muted focus-visible:-outline-offset-2"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setAt(0);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const step = event.key === "ArrowDown" ? 1 : -1;
            if (found.length) setAt((selected + step + found.length) % found.length);
          }
          if (event.key === "Enter" && !event.nativeEvent.isComposing && found[selected]) {
            event.preventDefault();
            choose(found[selected]);
          }
        }}
      />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
        {failed && (
          <ReadError
            what="Some of what can be jumped to"
            error={failed.error!}
            onRetry={() => void failed.refetch()}
          />
        )}
        <div id="command-results" role="listbox" aria-label="Results">
          {groups.map((group) => (
            <ul key={group.name} role="group" aria-labelledby={`command-${group.name}`}>
              <li
                id={`command-${group.name}`}
                role="presentation"
                className="px-3 pt-2 pb-1 text-xs font-semibold text-faint"
              >
                {group.name}
              </li>
              {group.entries.map((entry) => {
                const index = found.indexOf(entry);
                return (
                  <Row
                    key={entry.to}
                    id={`command-${index}`}
                    entry={entry}
                    projects={projects}
                    selected={index === selected}
                    onPoint={() => setAt(index)}
                    onChoose={() => choose(entry)}
                  />
                );
              })}
            </ul>
          ))}
        </div>
        {loading ? (
          <p role="status" className="px-3 py-2 text-muted">
            Loading stories and features.
          </p>
        ) : (
          found.length === 0 && (
            <p role="status" className="px-3 py-2 text-muted">
              Nothing matches “{query}”.
            </p>
          )
        )}
      </div>
      <p className="flex flex-none flex-wrap gap-x-5 border-t border-border px-5 py-2 text-xs text-muted">
        <span>↑ ↓ move</span>
        <span>Enter opens</span>
        <span>Esc closes</span>
      </p>
    </dialog>
  );
}

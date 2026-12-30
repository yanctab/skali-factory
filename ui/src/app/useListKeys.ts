import { useEffect } from "react";

// whether the key was pressed where it is text
export function typing(event: KeyboardEvent) {
  const target = event.target as HTMLElement;
  return (
    target.isContentEditable ||
    target.matches("textarea, select, input:not([type=checkbox], [type=radio], [type=button])")
  );
}

// j and k move through the rows of the page's lists. The selected row is the
// one with the focus, so Enter opens it as the link that it is, and coming back
// from a panel goes on from there.
export function useListKeys() {
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      const step = event.key === "j" ? 1 : event.key === "k" ? -1 : 0;
      if (!step || event.ctrlKey || event.metaKey || event.altKey || typing(event)) return;
      // behind a panel or the command menu, the list stays as it is
      if (document.querySelector("dialog[open]")) return;
      // not those of a folded group
      const rows = [...document.querySelectorAll<HTMLElement>("main [data-row]")].filter((row) =>
        row.checkVisibility(),
      );
      if (rows.length === 0) return;
      event.preventDefault();
      // the focus may be on a button or a link beside the row
      const at = rows.findIndex((row) => row.closest("li")!.contains(document.activeElement));
      rows[at < 0 ? 0 : Math.min(Math.max(at + step, 0), rows.length - 1)].focus();
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);
}

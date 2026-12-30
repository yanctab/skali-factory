import { useCallback } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";

// The story whose panel is open is in the address, so that Back closes it and
// an address can open it.
export function useStoryPanel() {
  const [search] = useSearchParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const asked = search.get("story");
  // anything but a story's number opens no panel
  const open = asked !== null && /^[1-9]\d*$/.test(asked) ? Number(asked) : null;

  // the address of this page with a story's panel open; a page that is not one
  // project's says which project the story is in
  const to = (story: number, project?: string) => {
    const next = new URLSearchParams(search);
    next.set("story", String(story));
    if (project) next.set("project", project);
    return { search: `?${next}` };
  };

  const close = useCallback(() => {
    // opened from this page: back to it, and history gets no longer
    if ((state as { fromList?: boolean } | null)?.fromList) return void navigate(-1);
    const next = new URLSearchParams(search);
    next.delete("story");
    next.delete("project");
    void navigate({ search: next.size ? `?${next}` : "" }, { replace: true });
  }, [navigate, search, state]);

  return { open, to, close };
}

// what a link that opens the panel carries along
export const fromList = { fromList: true };

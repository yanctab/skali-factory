import { useSyncExternalStore } from "react";
import { focusManager } from "@tanstack/react-query";

// whether the tab is looked at, as TanStack Query sees it
export const useTabVisible = () =>
  useSyncExternalStore(
    (changed) => focusManager.subscribe(changed),
    () => focusManager.isFocused(),
  );

import { useSyncExternalStore } from "react";
import { focusManager } from "@tanstack/react-query";

const visible = () => focusManager.isFocused();

// whether the tab is looked at, as TanStack Query sees it
export const useTabVisible = () =>
  useSyncExternalStore(
    (changed) => focusManager.subscribe(changed),
    visible,
    // the tests draw a button with no browser
    visible,
  );

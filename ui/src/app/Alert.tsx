import type { ReactNode } from "react";

// only for something that went wrong: the one use of red
// `small` is for beside one control, in a row of a list
export function Alert({ children, small }: { children: ReactNode; small?: boolean }) {
  return (
    <div
      role="alert"
      className={`max-w-md rounded-lg border border-wrong/40 bg-wrong/5 text-wrong ${
        small ? "px-2 py-1 text-xs" : "mt-4 px-4 py-3"
      }`}
    >
      {children}
    </div>
  );
}

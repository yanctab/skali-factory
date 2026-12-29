import type { ReactNode } from "react";

// only for something that went wrong: the one use of red
export function Alert({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="mt-4 max-w-md rounded-lg border border-wrong/40 bg-wrong/5 px-4 py-3 text-wrong"
    >
      {children}
    </div>
  );
}

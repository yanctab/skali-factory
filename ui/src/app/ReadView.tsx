import type { ReactNode } from "react";
import { ReadError } from "./ReadError";

// one of the reads that a view is made of, and what to call it when it fails.
// The query is handed over whole, so that TanStack sees which parts are used.
type Read = {
  what: string;
  // dataUpdatedAt is the time of the last read that succeeded, or 0
  query: { error: Error | null; refetch: () => unknown; dataUpdatedAt: number };
};

type Props<T> = {
  // nothing until it has been read once
  data: T | undefined;
  reads: Read[];
  loading: ReactNode;
  children: (data: T) => ReactNode;
};

// A view of what Gitea holds. What was read stays when a later read fails, with
// the error above it, until a read succeeds again.
export function ReadView<T>({ data, reads, loading, children }: Props<T>) {
  const failed = reads.filter((read) => read.query.error);
  // those that had been read before: the oldest is how old the content may be
  const readBefore = failed.filter((read) => read.query.dataUpdatedAt > 0);
  const stale = data !== undefined && readBefore.length > 0;
  const readAt = stale
    ? Math.min(...readBefore.map((read) => read.query.dataUpdatedAt))
    : undefined;
  return (
    <>
      {failed.length > 0 && (
        <ReadError
          what={failed[0].what}
          error={(stale ? readBefore : failed)[0].query.error!}
          readAt={readAt}
          onRetry={() => failed.forEach((read) => void read.query.refetch())}
        />
      )}
      {data !== undefined ? children(data) : failed.length === 0 && loading}
    </>
  );
}

import { Alert } from "./Alert";

type Props = { what: string; error: Error; onRetry: () => void };

export function ReadError({ what, error, onRetry }: Props) {
  return (
    <Alert>
      <p>
        {what} could not be read: {error.message}
      </p>
      <button
        type="button"
        className="mt-2 h-10 cursor-pointer rounded-lg border border-strong px-4 font-semibold text-text hover:bg-hover"
        onClick={onRetry}
      >
        Try again
      </button>
    </Alert>
  );
}

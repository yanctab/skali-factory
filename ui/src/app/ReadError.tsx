import { Alert } from "./Alert";
import { couldNotRefresh } from "./couldNotRefresh";

type Props = {
  what: string;
  error: Error;
  onRetry: () => void;
  // when the content that stays under the error was read
  readAt?: number;
};

export function ReadError({ what, error, onRetry, readAt }: Props) {
  return (
    <Alert>
      <p>
        {readAt ? couldNotRefresh(readAt, error) : `${what} could not be read: ${error.message}`}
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

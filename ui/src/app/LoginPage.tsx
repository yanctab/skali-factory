import { Alert } from "./Alert";
import { Wordmark } from "./Wordmark";

export function LoginPage({ error, onLogIn }: { error?: string; onLogIn: () => void }) {
  return (
    <div className="flex min-h-screen flex-col gap-4 p-4">
      <header className="px-2">
        <Wordmark />
      </header>
      <main className="flex-1 rounded-xl border border-border bg-pane px-8 py-12 shadow-pane">
        <h1 className="text-[30px] leading-tight font-bold tracking-[-0.03em] text-balance">
          Log in to skáli
        </h1>
        <p className="mt-2 max-w-md text-secondary">
          You log in through Gitea. The first time, it asks you to approve the interface.
        </p>
        {error && <Alert>{error}</Alert>}
        <button
          type="button"
          className="mt-6 h-10 cursor-pointer rounded-lg bg-needs-you-button px-5 font-semibold text-on-needs-you"
          onClick={onLogIn}
        >
          Log in
        </button>
      </main>
    </div>
  );
}

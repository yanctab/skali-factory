import "@fontsource-variable/geist";
import { focusManager, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createGitea } from "./api/gitea";
import { App } from "./app/routes";
import { createAuth, LoggedOut, type Config } from "./auth/oauth";
import { visibleInterval } from "./domain/refresh";
import "./theme.css";

// TanStack reads anew when a hidden tab is shown. A window that was only behind
// another one was never hidden, so its focus counts too.
focusManager.setEventListener((changed) => {
  const listener = () => changed();
  const events = ["visibilitychange", "focus"];
  events.forEach((event) => window.addEventListener(event, listener));
  return () => events.forEach((event) => window.removeEventListener(event, listener));
});

async function start() {
  const config = (await (await fetch("/config.json")).json()) as Config;
  const auth = createAuth({
    config,
    origin: location.origin,
    storage: sessionStorage,
    browserStorage: localStorage,
    fetch: (input, init) => fetch(input, init),
    // no history entry, so that back from Gitea does not start the login again
    goTo: (url) => location.replace(url),
    now: Date.now,
  });
  let loginError: string | undefined;
  const gitea = createGitea((input, init) => fetch(input, init), auth.accessToken);
  const root = createRoot(document.getElementById("root")!);
  const queries = new QueryClient({
    defaultOptions: {
      queries: {
        // Gitea is on this machine: show an error at once
        retry: false,
        // only while the tab is visible: see domain/refresh.ts
        refetchInterval: visibleInterval,
      },
    },
    // the login ran out: log in again, or say so after a Log out in another tab
    queryCache: new QueryCache({
      onError: (error) => {
        if (!(error instanceof LoggedOut)) return;
        if (!auth.logsInByItself()) loginError = error.message;
        show();
      },
    }),
  });
  function show() {
    root.render(
      <StrictMode>
        <QueryClientProvider client={queries}>
          <App
            auth={auth}
            gitea={gitea}
            giteaAddress={config.gitea}
            onLogOut={logOut}
            loginError={loginError}
            onLoginFailed={loginFailed}
          />
        </QueryClientProvider>
      </StrictMode>,
    );
  }
  function loginFailed(message: string) {
    loginError = message;
    show();
  }
  function logOut() {
    auth.logOut();
    loginError = undefined;
    queries.clear();
    show();
  }
  show();
}

void start();

import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createGitea } from "./api/gitea";
import { App } from "./app/routes";
import { createAuth, LoggedOut, type Config } from "./auth/oauth";
import "./theme.css";

async function start() {
  const config = (await (await fetch("/config.json")).json()) as Config;
  const auth = createAuth({
    config,
    origin: location.origin,
    storage: sessionStorage,
    fetch: (input, init) => fetch(input, init),
    goTo: (url) => location.assign(url),
    now: Date.now,
  });
  // Gitea sends the browser back here after the login
  let loginError: string | undefined;
  if (location.pathname === "/callback") {
    try {
      await auth.handleCallback(location.href);
    } catch (error) {
      loginError = (error as Error).message;
    }
    history.replaceState(null, "", "/");
  }
  const gitea = createGitea((input, init) => fetch(input, init), auth.accessToken);
  const root = createRoot(document.getElementById("root")!);
  const queries = new QueryClient({
    // Gitea is on this machine: show an error at once
    defaultOptions: { queries: { retry: false } },
    // the login ran out: show the login page again
    queryCache: new QueryCache({
      onError: (error) => {
        if (!(error instanceof LoggedOut)) return;
        loginError = error.message;
        show();
      },
    }),
  });
  function show() {
    root.render(
      <StrictMode>
        <QueryClientProvider client={queries}>
          <App auth={auth} gitea={gitea} giteaAddress={config.gitea} onLogOut={logOut} loginError={loginError} />
        </QueryClientProvider>
      </StrictMode>,
    );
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

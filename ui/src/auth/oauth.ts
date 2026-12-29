// Login with Gitea: OAuth2 for a public application, with PKCE. The tokens are
// kept in the tab's sessionStorage and nowhere else.

export type Config = {
  client_id: string;
  scope: string;
  // Gitea's own address: its page that approves the interface is there
  gitea: string;
};

// there is no login, or no longer one that Gitea renews
export class LoggedOut extends Error {
  constructor() {
    super("You are logged out. Log in again.");
  }
}

type Dependencies = {
  config: Config;
  origin: string;
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  fetch: typeof fetch;
  goTo: (url: string) => void;
  now: () => number;
};

export type Auth = ReturnType<typeof createAuth>;

type Answer = { access_token: string; refresh_token: string; expires_in: number };
type Tokens = { access_token: string; refresh_token: string; expires_at: number };

const tokensKey = "tokens";
const loginKey = "login";
// renewed a little early, so that it does not run out on the way
const margin = 30_000;

function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

export function createAuth({ config, origin, storage, fetch, goTo, now }: Dependencies) {
  const redirect_uri = `${origin}/callback`;

  function tokens(): Tokens | null {
    const stored = storage.getItem(tokensKey);
    return stored ? (JSON.parse(stored) as Tokens) : null;
  }

  const logOut = () => storage.removeItem(tokensKey);

  async function requestTokens(grant: Record<string, string>) {
    const response = await fetch(`${origin}/login/oauth/access_token`, {
      method: "POST",
      body: new URLSearchParams({ client_id: config.client_id, ...grant }),
    });
    // not every failure comes from Gitea, so the answer may not be JSON
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const reason = body.error_description ?? body.error ?? `error ${response.status}`;
      throw Object.assign(new Error(`Gitea refused the login: ${reason}`), {
        status: response.status,
      });
    }
    const { access_token, refresh_token, expires_in } = body as Answer;
    return { access_token, refresh_token, expires_at: now() + expires_in * 1000 };
  }

  const keep = (answer: Tokens) => storage.setItem(tokensKey, JSON.stringify(answer));

  async function renew(old: Tokens) {
    let renewed: Tokens;
    try {
      renewed = await requestTokens({
        grant_type: "refresh_token",
        refresh_token: old.refresh_token,
      });
    } catch (error) {
      // 400 and 401 say that the refresh token is no good. Anything else may pass.
      const status = (error as { status?: number }).status;
      if (status !== 400 && status !== 401) throw error;
      logOut();
      throw new LoggedOut();
    }
    // logged out while Gitea answered
    if (!tokens()) throw new LoggedOut();
    keep(renewed);
    return renewed;
  }

  // one renewal for all who ask while it is under way
  let renewal: Promise<Tokens> | null = null;

  return {
    loggedIn: () => tokens() !== null,

    async logIn() {
      const verifier = random();
      const state = random();
      storage.setItem(loginKey, JSON.stringify({ verifier, state }));
      const challenge = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
      // the scope always goes along: without one, Gitea grants everything
      const query = new URLSearchParams({
        client_id: config.client_id,
        redirect_uri,
        response_type: "code",
        scope: config.scope,
        state,
        code_challenge: base64url(new Uint8Array(challenge)),
        code_challenge_method: "S256",
      });
      goTo(`${config.gitea}/login/oauth/authorize?${query}`);
    },

    async handleCallback(url: string) {
      const answer = new URL(url).searchParams;
      const stored = storage.getItem(loginKey);
      const login = stored ? (JSON.parse(stored) as { verifier: string; state: string }) : null;
      if (!login || answer.get("state") !== login.state) {
        throw new Error("This login did not start here. Log in again.");
      }
      storage.removeItem(loginKey);
      const error = answer.get("error");
      if (error) {
        throw new Error(`Gitea refused the login: ${answer.get("error_description") ?? error}`);
      }
      keep(
        await requestTokens({
          grant_type: "authorization_code",
          code: answer.get("code") ?? "",
          code_verifier: login.verifier,
          redirect_uri,
        }),
      );
    },

    async accessToken() {
      const current = tokens();
      if (!current) throw new LoggedOut();
      if (now() < current.expires_at - margin) return current.access_token;
      renewal ??= renew(current).finally(() => (renewal = null));
      return (await renewal).access_token;
    },

    logOut,
  };
}

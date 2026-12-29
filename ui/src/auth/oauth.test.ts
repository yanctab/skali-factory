import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createAuth, LoggedOut } from "./oauth";

const config = {
  client_id: "the-client",
  scope: "read:user write:issue",
  gitea: "http://gitea.test",
};
const origin = "http://interface.test";

// the browser and the network, which are outside the app
// `browser` is what every tab shares and what stays when the browser closes
function world(browser = new Map<string, string>()) {
  const stored = new Map<string, string>();
  const storageOf = (map: Map<string, string>) => ({
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  });
  const gone: URL[] = [];
  const tokenRequests: URLSearchParams[] = [];
  const answers: Response[] = [];
  const clock = { now: 0 };
  const auth = createAuth({
    config,
    origin,
    storage: storageOf(stored),
    browserStorage: storageOf(browser),
    fetch: async (_, init) => {
      tokenRequests.push(init!.body as URLSearchParams);
      return answers.shift()!;
    },
    goTo: (url) => gone.push(new URL(url)),
    now: () => clock.now,
  });
  async function logIn() {
    await auth.logIn();
    answers.push(tokens("first", "renew"));
    await auth.handleCallback(
      `${origin}/callback?code=abc&state=${gone[0].searchParams.get("state")}`,
    );
  }
  return { auth, browser, stored, gone, tokenRequests, answers, clock, logIn };
}

const tokens = (access: string, refresh: string) =>
  Response.json({ access_token: access, refresh_token: refresh, expires_in: 3600 });

describe("logging in", () => {
  it("sends the browser to Gitea's page with PKCE and always with the scopes", async () => {
    const { auth, gone } = world();
    await auth.logIn();
    const [to] = gone;
    expect(`${to.origin}${to.pathname}`).toBe("http://gitea.test/login/oauth/authorize");
    expect(Object.fromEntries(to.searchParams)).toMatchObject({
      client_id: "the-client",
      redirect_uri: "http://interface.test/callback",
      response_type: "code",
      scope: "read:user write:issue",
      code_challenge_method: "S256",
    });
  });

  it("exchanges the code with the verifier that belongs to the challenge", async () => {
    const { auth, gone, tokenRequests, answers } = world();
    await auth.logIn();
    answers.push(tokens("first", "renew"));
    await auth.handleCallback(
      `${origin}/callback?code=abc&state=${gone[0].searchParams.get("state")}`,
    );
    const verifier = tokenRequests[0].get("code_verifier")!;
    expect(createHash("sha256").update(verifier).digest("base64url")).toBe(
      gone[0].searchParams.get("code_challenge"),
    );
    expect(await auth.accessToken()).toBe("first");
  });

  it("refuses an answer that it did not ask for", async () => {
    const { auth, answers } = world();
    await auth.logIn();
    answers.push(tokens("first", "renew"));
    await expect(auth.handleCallback(`${origin}/callback?code=abc&state=other`)).rejects.toThrow(
      "did not start here",
    );
    expect(auth.loggedIn()).toBe(false);
  });
});

describe("the page that a login started on", () => {
  it.each([["/club/stories?repo=app"], [undefined]])("comes back after it: %s", async (page) => {
    const { auth, gone, answers } = world();
    await auth.logIn(page);
    answers.push(tokens("first", "renew"));
    const back = await auth.handleCallback(
      `${origin}/callback?code=abc&state=${gone[0].searchParams.get("state")}`,
    );
    expect(back).toBe(page ?? "/");
  });
});

describe("a login that Gitea refuses", () => {
  it("still knows the page that it started on", async () => {
    const { auth, gone } = world();
    await auth.logIn("/club");
    const state = gone[0].searchParams.get("state");
    await expect(
      auth.handleCallback(`${origin}/callback?error=access_denied&state=${state}`),
    ).rejects.toMatchObject({ page: "/club" });
  });
});

describe("logging in by itself", () => {
  it("is done when the tab has no login", () => {
    expect(world().auth.logsInByItself()).toBe(true);
  });

  it("is not done when the tab is logged in", async () => {
    const { auth, logIn } = world();
    await logIn();
    expect(auth.logsInByItself()).toBe(false);
  });

  it("is not done after Log out, not even in a new tab", async () => {
    const { auth, browser, logIn } = world();
    await logIn();
    auth.logOut();
    expect(auth.logsInByItself()).toBe(false);
    expect(world(browser).auth.logsInByItself()).toBe(false);
  });

  it("is done again once the developer has logged in", async () => {
    const { auth, browser, logIn } = world();
    auth.logOut();
    await logIn();
    expect(world(browser).auth.logsInByItself()).toBe(true);
  });

  it("is done when Gitea no longer renews the login", async () => {
    const { auth, answers, clock, logIn } = world();
    await logIn();
    clock.now = anHour;
    answers.push(Response.json({ error: "invalid_grant" }, { status: 400 }));
    await expect(auth.accessToken()).rejects.toBeInstanceOf(LoggedOut);
    expect(auth.logsInByItself()).toBe(true);
  });
});

const anHour = 3600 * 1000;

describe("an access token that has run out", () => {
  it("is renewed with the refresh token without asking", async () => {
    const { auth, gone, tokenRequests, answers, clock, logIn } = world();
    await logIn();
    clock.now = anHour;
    answers.push(tokens("second", "renew-again"));
    expect(await auth.accessToken()).toBe("second");
    expect(Object.fromEntries(tokenRequests[1])).toEqual({
      client_id: "the-client",
      grant_type: "refresh_token",
      refresh_token: "renew",
    });
    expect(gone).toHaveLength(1);
  });

  it("is renewed once for requests that are made at the same time", async () => {
    const { auth, answers, clock, logIn } = world();
    await logIn();
    clock.now = anHour;
    answers.push(tokens("second", "renew-again"));
    expect(await Promise.all([auth.accessToken(), auth.accessToken()])).toEqual([
      "second",
      "second",
    ]);
  });

  it("logs out when Gitea refuses the refresh token", async () => {
    const { auth, answers, clock, logIn } = world();
    await logIn();
    clock.now = anHour;
    answers.push(Response.json({ error: "invalid_grant" }, { status: 400 }));
    await expect(auth.accessToken()).rejects.toBeInstanceOf(LoggedOut);
    expect(auth.loggedIn()).toBe(false);
  });

  it("is kept when Gitea fails for another reason", async () => {
    const { auth, answers, clock, logIn } = world();
    await logIn();
    clock.now = anHour;
    answers.push(new Response("bad gateway", { status: 502 }));
    await expect(auth.accessToken()).rejects.toThrow("502");
    expect(auth.loggedIn()).toBe(true);
  });
});

describe("logging out", () => {
  it("drops the access token and the refresh token", async () => {
    const { auth, stored, logIn } = world();
    await logIn();
    auth.logOut();
    expect(auth.loggedIn()).toBe(false);
    expect([...stored.values()].join()).not.toMatch(/first|renew/);
    await expect(auth.accessToken()).rejects.toBeInstanceOf(LoggedOut);
  });

  it("is not undone by a renewal that was still under way", async () => {
    const { auth, answers, clock, logIn } = world();
    await logIn();
    clock.now = anHour;
    answers.push(tokens("second", "renew-again"));
    const renewal = auth.accessToken();
    auth.logOut();
    await expect(renewal).rejects.toBeInstanceOf(LoggedOut);
    expect(auth.loggedIn()).toBe(false);
  });
});

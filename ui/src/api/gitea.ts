// Gitea's API, with the token of whoever is logged in.

export type Gitea = ReturnType<typeof createGitea>;

const pageSize = 50;

export function createGitea(fetch: typeof window.fetch, accessToken: () => Promise<string>) {
  async function request(path: string, method?: string, body?: unknown) {
    return fetch(`/api/v1${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${await accessToken()}`,
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  // throws what Gitea says, when it refuses
  async function accept(response: Response) {
    if (!response.ok) {
      // not every failure comes from Gitea, so the answer may not be JSON
      const body = await response.json().catch(() => ({}));
      throw new Error(body.message || `Gitea answered with error ${response.status}`);
    }
  }

  async function read<T>(response: Response) {
    await accept(response);
    return (await response.json()) as T;
  }

  return {
    async get<T>(path: string) {
      return read<T>(await request(path));
    },

    // every page of a list
    async list<T>(path: string) {
      const all: T[] = [];
      const query = path.includes("?") ? "&" : "?";
      for (let page = 1; ; page++) {
        // `null`, not `[]`, is what it answers for a timeline with no events
        const items =
          (await read<T[] | null>(
            await request(`${path}${query}limit=${pageSize}&page=${page}`),
          )) ?? [];
        all.push(...items);
        if (items.length < pageSize) return all;
      }
    },

    // nothing when there is no such thing
    async find<T>(path: string) {
      const response = await request(path);
      return response.status === 404 ? null : read<T>(response);
    },

    // changes something, and does not read what Gitea answers
    async send(method: "POST" | "PATCH", path: string, body?: unknown) {
      await accept(await request(path, method, body));
    },
  };
}

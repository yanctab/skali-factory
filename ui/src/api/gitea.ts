// Gitea's API, with the token of whoever is logged in.

export type Gitea = ReturnType<typeof createGitea>;

const pageSize = 50;

export function createGitea(fetch: typeof window.fetch, accessToken: () => Promise<string>) {
  async function request(path: string) {
    return fetch(`/api/v1${path}`, {
      headers: { Authorization: `Bearer ${await accessToken()}` },
    });
  }

  // throws what Gitea says, when it refuses
  async function read<T>(response: Response) {
    if (!response.ok) {
      // not every failure comes from Gitea, so the answer may not be JSON
      const body = await response.json().catch(() => ({}));
      throw new Error(body.message || `Gitea answered with error ${response.status}`);
    }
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
        const items = await read<T[]>(
          await request(`${path}${query}limit=${pageSize}&page=${page}`),
        );
        all.push(...items);
        if (items.length < pageSize) return all;
      }
    },

    // nothing when there is no such thing
    async find<T>(path: string) {
      const response = await request(path);
      return response.status === 404 ? null : read<T>(response);
    },
  };
}

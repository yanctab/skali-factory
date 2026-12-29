import { describe, expect, it } from "vitest";
import { createGitea } from "../api/gitea";
import issues from "../test/fixtures/issues.json";
import milestones from "../test/fixtures/milestones.json";
import { features, leadOf, loadFeature, loadFeatures, openingOf } from "./features";

const [signUp, invoices] = [1, 2].map((id) =>
  features(milestones, issues).find((feature) => feature.id === id)!,
);

describe("a feature", () => {
  it("has its stories done of all", () => {
    expect([signUp.done, signUp.total]).toEqual([1, 6]);
  });

  it("has the repos of its stories, the done ones too", () => {
    expect(signUp.repos).toEqual(["app", "web"]);
  });

  it("has the time of its last update", () => {
    expect(signUp.updated).toBe("2026-12-29T10:20:01Z");
  });

  it("without stories has 0 of 0 and no repos", () => {
    expect([invoices.done, invoices.total, invoices.repos]).toEqual([0, 0, []]);
  });
});

describe("the features of a project", () => {
  it("are all its milestones, in the order of their number", () => {
    const numbered = [10, 2, 9].map((id) => ({ ...milestones[0], id }));
    expect(features(numbered, []).map((feature) => feature.id)).toEqual([2, 9, 10]);
  });

  it("are read from the plan repo, with closed milestones and stories", async () => {
    // Gitea, which is outside the app: without state=all it leaves out what is closed
    const gitea = createGitea(
      async (input) => {
        const url = new URL(String(input), "http://interface.test");
        if (url.searchParams.get("state") !== "all") return Response.json([]);
        const list = url.pathname.endsWith("/repos/club/plan/milestones") ? milestones : issues;
        return Response.json(list);
      },
      async () => "token",
    );
    const read = await loadFeatures(gitea, "club");
    expect(read.map((feature) => [feature.title, feature.repos])).toEqual([
      ["Members can sign up", ["app", "web"]],
      ["Invoices by email", []],
    ]);
  });
});

describe("the text of a feature", () => {
  it("leads with its first paragraph, and keeps the rest", () => {
    const text =
      "## What it brings\n\nPeople join **by themselves**,\nwithout help.\n\n- A form\n- A table\n";
    expect(leadOf(text)).toEqual({
      lead: "People join **by themselves**,\nwithout help.",
      rest: "## What it brings\n\n- A form\n- A table\n",
    });
  });

  it("has no lead when it has no paragraph", () => {
    expect(leadOf("## Steps\n\n- One\n- Two\n")).toEqual({
      lead: null,
      rest: "## Steps\n\n- One\n- Two\n",
    });
  });

  it("does not take a paragraph in a fenced block of code", () => {
    const text = "```\ncode here\n```\n\nThe real one.\n";
    expect(leadOf(text)).toEqual({ lead: "The real one.", rest: "```\ncode here\n```\n" });
  });
});

describe("the first part of a feature's text", () => {
  it("ends before the next heading that follows some text", () => {
    const text = "# Title\n\n## Problem\n\nToo slow.\n\n- Very\n\n## Solution\n\nBe fast.\n";
    expect(openingOf(text)).toBe("# Title\n\n## Problem\n\nToo slow.\n\n- Very");
  });

  it("is at most four blocks of text", () => {
    const text = "One.\n\nTwo.\n\nThree.\n\nFour.\n\nFive.\n";
    expect(openingOf(text)).toBe("One.\n\nTwo.\n\nThree.\n\nFour.");
  });

  it("does not end within a fenced block of code", () => {
    const text = "Run:\n\n```\n# a comment\n\n# another\n```\n";
    expect(openingOf(text)).toBe(text);
  });

  it("is the whole of a short text", () => {
    const text = "## What it brings\n\n- A form\n";
    expect(openingOf(text)).toBe(text);
  });
});

describe("reading a feature's text", () => {
  const milestone = { id: 2, title: "Invoices by email" };
  const file = (text: string) => ({ content: btoa(text) });
  // a plan in Gitea, which answers 404 for anything that is not there
  function plan(files: Record<string, unknown>) {
    const asked: string[] = [];
    const gitea = createGitea(
      async (input) => {
        const path = new URL(String(input), "http://interface.test").pathname;
        asked.push(path);
        const answer = files[path.replace("/api/v1/repos/club/plan", "")];
        if (answer instanceof Response) return answer;
        return answer === undefined ? new Response("", { status: 404 }) : Response.json(answer);
      },
      async () => "token",
    );
    return { gitea, asked };
  }
  const notFound = (asked: string[], files: Record<string, unknown>) =>
    asked.filter((path) => files[path.replace("/api/v1/repos/club/plan", "")] === undefined);

  it("comes with when the feature was planned", async () => {
    const { gitea } = plan({
      "/milestones/2": { ...milestone, created_at: "2026-12-29T10:19:59Z" },
      "/contents": [],
    });
    expect((await loadFeature(gitea, "club", "2"))?.planned).toBe("2026-12-29T10:19:59Z");
  });

  it("is the file of the feature", async () => {
    const files = {
      "/milestones/2": milestone,
      "/contents": [{ name: "features", type: "dir" }],
      "/contents/features": [{ name: "F2.md", type: "file" }],
      "/contents/features/F2.md": file("Bills go out by email."),
    };
    const { gitea, asked } = plan(files);
    expect((await loadFeature(gitea, "club", "2"))?.text).toBe("Bills go out by email.");
    expect(notFound(asked, files)).toEqual([]);
  });

  it("is nothing, and asks for nothing that is not there, when the file is missing", async () => {
    const files = {
      "/milestones/2": milestone,
      "/contents": [{ name: "features", type: "dir" }],
      "/contents/features": [{ name: "F1.md", type: "file" }],
    };
    const { gitea, asked } = plan(files);
    expect((await loadFeature(gitea, "club", "2"))?.text).toBeNull();
    expect(notFound(asked, files)).toEqual([]);
  });

  it("is nothing, and asks for nothing that is not there, when there is no features folder", async () => {
    const files = {
      "/milestones/2": milestone,
      "/contents": [{ name: "README.md", type: "file" }],
    };
    const { gitea, asked } = plan(files);
    expect((await loadFeature(gitea, "club", "2"))?.text).toBeNull();
    expect(notFound(asked, files)).toEqual([]);
  });

  it("says what Gitea says when it cannot read the folder", async () => {
    const files = {
      "/milestones/2": milestone,
      "/contents": [{ name: "features", type: "dir" }],
      "/contents/features": Response.json({ message: "database is locked" }, { status: 500 }),
    };
    const { gitea } = plan(files);
    await expect(loadFeature(gitea, "club", "2")).rejects.toThrow("database is locked");
  });
});

import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

// scripts/test-ui.sh starts a Gitea of its own and says where it is
export default defineConfig({
  testDir: "e2e",
  // outside ui/, so that a test run does not look like a change to build
  outputDir: join(tmpdir(), `skali-factory-playwright-${process.pid}`),
  reporter: "list",
  // one at a time: they all log in as the same person
  workers: 1,
  use: { baseURL: process.env.UI_URL },
});

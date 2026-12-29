import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores(["**/dist/**"]),
  js.configs.recommended,
  tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  {
    files: ["**/e2e/**/*.ts"],
    // a Playwright fixture's `use` is not React's
    rules: { "react-hooks/rules-of-hooks": "off" },
  },
  {
    files: ["**/e2e/**/*.ts"],
    ignores: ["**/e2e/fixtures.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@playwright/test",
              importNames: ["test"],
              message:
                "Take test from ./fixtures, which keeps the browser clear of network changes.",
            },
          ],
        },
      ],
    },
  },
);

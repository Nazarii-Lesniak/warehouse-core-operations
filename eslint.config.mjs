import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      ".worktrees/**",
      ".superpowers/**",
      "**/dist/**",
      "**/.next/**",
      "**/generated/**",
      "**/drizzle/**",
      "**/.wrangler/**",
      "**/playwright-report/**",
      "**/test-results/**",
      "**/next-env.d.ts",
      "**/public/sw.js*",
      "**/public/swe-worker*.js*",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
);

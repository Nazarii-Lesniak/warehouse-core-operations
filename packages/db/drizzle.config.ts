import { defineConfig } from "drizzle-kit";
import { DEFAULT_LOCAL_DATABASE_URL, loadWorkspaceEnv } from "./src/env";

loadWorkspaceEnv();

export default defineConfig({
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? DEFAULT_LOCAL_DATABASE_URL,
  },
});

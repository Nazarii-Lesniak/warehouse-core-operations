import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_LOCAL_DATABASE_URL =
  "postgresql://postgres:postgres@localhost:5432/wco";

const ROOT_ENV_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../.env",
);

/**
 * Loads the repository-root `.env` file when present without overriding
 * environment variables that were already provided by the shell or CI.
 */
export function loadWorkspaceEnv(): void {
  if (!existsSync(ROOT_ENV_PATH)) {
    return;
  }

  if (typeof process.loadEnvFile === "function") {
    process.loadEnvFile(ROOT_ENV_PATH);
  }
}

import { afterEach, describe, expect, it, vi } from "vitest";
import { assertDisposableDatabaseResetTarget } from "../reset";

describe("assertDisposableDatabaseResetTarget", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("allows local loopback and compose Postgres hostnames outside production", () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("WCO_ALLOW_DESTRUCTIVE_DB_RESET", "");

    expect(() =>
      assertDisposableDatabaseResetTarget(
        "postgresql://postgres:postgres@localhost:5432/wco",
      ),
    ).not.toThrow();
    expect(() =>
      assertDisposableDatabaseResetTarget(
        "postgresql://postgres:postgres@127.0.0.1:5432/wco",
      ),
    ).not.toThrow();
    expect(() =>
      assertDisposableDatabaseResetTarget(
        "postgresql://postgres:postgres@postgres:5432/wco",
      ),
    ).not.toThrow();
  });

  it("rejects remote database hosts unless explicitly overridden and always rejects production", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("WCO_ALLOW_DESTRUCTIVE_DB_RESET", "");

    expect(() =>
      assertDisposableDatabaseResetTarget(
        "postgresql://user:pass@ep-cool-host.neon.tech/wco",
      ),
    ).toThrow(/non-local host/);

    vi.stubEnv("WCO_ALLOW_DESTRUCTIVE_DB_RESET", "true");
    expect(() =>
      assertDisposableDatabaseResetTarget(
        "postgresql://user:pass@ep-cool-host.neon.tech/wco",
      ),
    ).not.toThrow();

    vi.stubEnv("NODE_ENV", "production");
    expect(() =>
      assertDisposableDatabaseResetTarget(
        "postgresql://postgres:postgres@localhost:5432/wco",
      ),
    ).toThrow(/production/);
  });
});

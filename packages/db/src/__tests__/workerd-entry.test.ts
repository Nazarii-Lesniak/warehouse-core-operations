import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createDb, seedDatabase } from "../index.workerd";

describe("workerd conditional entrypoint", () => {
  it("exposes workerd conditional export in package.json before default", () => {
    const packageJsonPath = resolve(import.meta.dirname, "../../package.json");
    const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8")) as {
      exports: { ".": Record<string, string> };
    };

    const dotExportKeys = Object.keys(packageJson.exports["."]);
    expect(packageJson.exports["."].workerd).toBe("./src/index.workerd.ts");
    expect(dotExportKeys.indexOf("workerd")).toBeLessThan(
      dotExportKeys.indexOf("default"),
    );
  });

  it("defaults to neon-ws driver and rejects node driver in workerd entrypoint", async () => {
    expect(() =>
      createDb("postgresql://postgres:postgres@localhost:5432/wco", "node"),
    ).toThrow(/node.*unavailable.*workerd/i);

    const client = createDb(
      "postgresql://postgres:postgres@localhost:5432/wco",
    );
    expect(client.db).toBeDefined();
    expect(typeof seedDatabase).toBe("function");
    await client.close();
  });
});

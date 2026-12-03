import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  cn,
} from "../index";

const packageRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const generatedTokensPath = path.join(
  packageRoot,
  "src",
  "generated",
  "tokens.css",
);
const componentsDirectory = path.join(packageRoot, "src", "components");

const REQUIRED_TOKENS = [
  "--color-surface",
  "--color-surface-muted",
  "--color-text-primary",
  "--color-brand-primary",
  "--color-border-default",
  "--radius-md",
  "--spacing-md",
] as const;

describe("design tokens pipeline and light-theme guardrails", () => {
  it("generates tokens.css with :root variables, Tailwind v4 @theme block, and required semantic tokens", () => {
    expect(existsSync(generatedTokensPath)).toBe(true);

    const stylesheet = readFileSync(generatedTokensPath, "utf8");
    expect(stylesheet).toContain(":root");
    expect(stylesheet).toContain("@theme");

    for (const tokenName of REQUIRED_TOKENS) {
      expect(stylesheet).toContain(`${tokenName}:`);
    }
  });

  it("enforces light-theme-only output without dark selectors or media queries", () => {
    expect(existsSync(generatedTokensPath)).toBe(true);

    const stylesheet = readFileSync(generatedTokensPath, "utf8");
    expect(stylesheet).not.toMatch(/\.dark\b/);
    expect(stylesheet).not.toContain("prefers-color-scheme: dark");
  });

  it("forbids hardcoded hex color literals in all UI component files", () => {
    expect(existsSync(componentsDirectory)).toBe(true);

    const componentFiles = readdirSync(componentsDirectory).filter((entry) =>
      entry.endsWith(".tsx"),
    );
    expect(componentFiles.length).toBeGreaterThanOrEqual(3);

    const hexColorPattern = /#[0-9a-fA-F]{3,8}\b/;
    for (const fileName of componentFiles) {
      const source = readFileSync(
        path.join(componentsDirectory, fileName),
        "utf8",
      );
      expect(
        hexColorPattern.test(source),
        `Found hardcoded hex color in ${fileName}`,
      ).toBe(false);
    }
  });
});

describe("@wco/ui public exports", () => {
  it("exports cn and merges conflicting Tailwind classes", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });

  it("exports Button, Card primitives, and Badge", () => {
    expect(typeof Button).toBe("function");
    expect(typeof Card).toBe("function");
    expect(typeof CardHeader).toBe("function");
    expect(typeof CardTitle).toBe("function");
    expect(typeof CardContent).toBe("function");
    expect(typeof Badge).toBe("function");
  });
});

import { API_ERROR_CODES } from "@wco/shared";
import { describe, expect, it } from "vitest";
import enMessages from "../../messages/en.json";
import ukMessages from "../../messages/uk.json";

function collectLeafKeys(
  record: Record<string, unknown>,
  prefix = "",
): string[] {
  const keys: string[] = [];

  for (const [key, value] of Object.entries(record)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      keys.push(...collectLeafKeys(value as Record<string, unknown>, fullKey));
    } else {
      keys.push(fullKey);
    }
  }

  return keys.sort();
}

describe("i18n message catalogs", () => {
  it("translates every canonical API_ERROR_CODES entry in both en and uk", () => {
    const errorCodes = Object.values(API_ERROR_CODES);

    for (const code of errorCodes) {
      expect(enMessages.errors[code]).toEqual(expect.any(String));
      expect(enMessages.errors[code].trim().length).toBeGreaterThan(0);

      expect(ukMessages.errors[code]).toEqual(expect.any(String));
      expect(ukMessages.errors[code].trim().length).toBeGreaterThan(0);
    }
  });

  it("maintains identical message key structure across en and uk catalogs", () => {
    expect(collectLeafKeys(enMessages)).toEqual(collectLeafKeys(ukMessages));
  });
});

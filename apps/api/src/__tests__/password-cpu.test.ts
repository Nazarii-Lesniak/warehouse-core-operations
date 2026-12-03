import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../lib/password";

describe("Workers-safe WebCrypto PBKDF2-SHA256 password hashing", () => {
  it("hashes passwords with random 16-byte salt and verifies matches and mismatches", async () => {
    const firstHash = await hashPassword("CorrectHorse99!");
    const secondHash = await hashPassword("CorrectHorse99!");

    expect(firstHash).toMatch(
      /^pbkdf2-sha256\$\d+\$[0-9a-f]{32}\$[0-9a-f]{64}$/,
    );
    expect(secondHash).toMatch(
      /^pbkdf2-sha256\$\d+\$[0-9a-f]{32}\$[0-9a-f]{64}$/,
    );
    expect(firstHash).not.toBe(secondHash);

    expect(await verifyPassword("CorrectHorse99!", firstHash)).toBe(true);
    expect(await verifyPassword("CorrectHorse99!", secondHash)).toBe(true);
    expect(await verifyPassword("WrongPassword1!", firstHash)).toBe(false);
    expect(await verifyPassword("CorrectHorse99!", "invalid-format")).toBe(
      false,
    );
    expect(
      await verifyPassword(
        "CorrectHorse99!",
        "pbkdf2-sha256$1000$abcd$0000",
      ),
    ).toBe(false);
  });

  it("completes hashPassword and verifyPassword in under 8 ms on average across 5 runs", async () => {
    const password = "CorrectHorse99!";
    const sampleHash = await hashPassword(password);
    const runs = 5;

    const hashStart = performance.now();
    for (let index = 0; index < runs; index += 1) {
      await hashPassword(password);
    }
    const averageHashMilliseconds = (performance.now() - hashStart) / runs;

    const verifyStart = performance.now();
    for (let index = 0; index < runs; index += 1) {
      const verified = await verifyPassword(password, sampleHash);
      expect(verified).toBe(true);
    }
    const averageVerifyMilliseconds = (performance.now() - verifyStart) / runs;

    console.info(
      `PBKDF2-SHA256 average timings (${runs} runs): hash=${averageHashMilliseconds.toFixed(3)}ms, verify=${averageVerifyMilliseconds.toFixed(3)}ms`,
    );

    expect(averageHashMilliseconds).toBeLessThan(8);
    expect(averageVerifyMilliseconds).toBeLessThan(8);
  });
});

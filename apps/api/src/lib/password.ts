const PASSWORD_HASH_ALGORITHM = "pbkdf2-sha256";
const DEFAULT_ITERATIONS = 15_000;
const MIN_ITERATIONS = 1_000;
const MAX_ITERATIONS = 1_000_000;
const SALT_BYTE_LENGTH = 16;
const DERIVED_KEY_BYTE_LENGTH = 32;

const textEncoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array): string {
  let output = "";
  for (const byte of bytes) {
    output += byte.toString(16).padStart(2, "0");
  }
  return output;
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }

  const result = new Uint8Array(hex.length / 2);
  for (let index = 0; index < result.length; index += 1) {
    const byte = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
    if (Number.isNaN(byte)) {
      return null;
    }
    result[index] = byte;
  }
  return result;
}

function constantTimeEqual(
  first: Uint8Array,
  second: Uint8Array,
): boolean {
  if (first.length !== second.length) {
    return false;
  }
  let difference = 0;
  for (let index = 0; index < first.length; index += 1) {
    difference |= (first[index] ?? 0) ^ (second[index] ?? 0);
  }
  return difference === 0;
}

async function derivePbkdf2Bits(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
  byteLength: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const passwordBytes = new Uint8Array(textEncoder.encode(password));
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    passwordBytes,
    "PBKDF2",
    false,
    ["deriveBits"],
  );

  const derivedBuffer = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    byteLength * 8,
  );

  return new Uint8Array(derivedBuffer);
}

/**
 * Hashes a password with WebCrypto PBKDF2-SHA256 using a 16-byte random salt
 * and an iteration count tuned to stay well within Cloudflare Workers' 10 ms CPU limit.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(SALT_BYTE_LENGTH);
  crypto.getRandomValues(salt);

  const derivedBytes = await derivePbkdf2Bits(
    password,
    salt,
    DEFAULT_ITERATIONS,
    DERIVED_KEY_BYTE_LENGTH,
  );

  return `${PASSWORD_HASH_ALGORITHM}$${DEFAULT_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(derivedBytes)}`;
}

/**
 * Verifies a plaintext password against a stored `pbkdf2-sha256$<iterations>$<salt>$<hash>`
 * digest using constant-time byte comparison.
 */
export async function verifyPassword(
  password: string,
  storedHash: string,
): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 4) {
    return false;
  }

  const [algorithm, iterationsRaw, saltHex, expectedHashHex] = parts;
  if (algorithm !== PASSWORD_HASH_ALGORITHM) {
    return false;
  }

  if (!iterationsRaw || !/^\d+$/.test(iterationsRaw)) {
    return false;
  }

  const iterations = Number.parseInt(iterationsRaw, 10);
  if (
    !Number.isSafeInteger(iterations) ||
    iterations < MIN_ITERATIONS ||
    iterations > MAX_ITERATIONS
  ) {
    return false;
  }

  const salt = saltHex ? hexToBytes(saltHex) : null;
  const expectedHash = expectedHashHex ? hexToBytes(expectedHashHex) : null;
  if (
    !salt ||
    !expectedHash ||
    salt.length < SALT_BYTE_LENGTH ||
    expectedHash.length !== DERIVED_KEY_BYTE_LENGTH
  ) {
    return false;
  }

  const derivedBytes = await derivePbkdf2Bits(
    password,
    salt,
    iterations,
    expectedHash.length,
  );

  return constantTimeEqual(derivedBytes, expectedHash);
}

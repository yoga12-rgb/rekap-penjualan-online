import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "./secretCrypto";

const ORIGINAL_ENV = { ...process.env };

describe("secretCrypto", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    process.env.OUTLET_SECRET_ENCRYPTION_KEY = "test-vault-master-key-32-bytes-ok!";
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("roundtrips ASCII, symbols, and Indonesian UTF-8 plaintext", () => {
    const samples = [
      "P@ssw0rd!#2026",
      "AbonGulung_Rajaklana—Jombang✨",
      "123456",
    ];
    for (const sample of samples) {
      const encrypted = encryptSecret(sample);
      expect(encrypted).toBeTruthy();
      expect(encrypted).toMatch(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
      expect(encrypted).not.toContain(sample);
      expect(decryptSecret(encrypted)).toBe(sample);
    }
  });

  it("uses random IV so encrypting same plaintext twice produces different ciphertexts", () => {
    const a = encryptSecret("rahasia-outlet");
    const b = encryptSecret("rahasia-outlet");
    expect(a).not.toBe(b);
    expect(decryptSecret(a)).toBe("rahasia-outlet");
    expect(decryptSecret(b)).toBe("rahasia-outlet");
  });

  it("returns null for empty or nullish inputs", () => {
    expect(encryptSecret("")).toBeNull();
    expect(encryptSecret(null)).toBeNull();
    expect(encryptSecret(undefined)).toBeNull();
    expect(decryptSecret("")).toBeNull();
    expect(decryptSecret(null)).toBeNull();
    expect(decryptSecret(undefined)).toBeNull();
  });

  it("throws on tampered IV, authTag, ciphertext, or malformed format", () => {
    const encrypted = encryptSecret("SuperSecret!99");
    expect(encrypted).toBeTruthy();
    const parts = (encrypted as string).split(".");
    const flipFirstByte = (b64: string) => {
      const buf = Buffer.from(b64, "base64url");
      buf[0] ^= 0xff;
      return buf.toString("base64url");
    };

    expect(() =>
      decryptSecret([parts[0], flipFirstByte(parts[1]), parts[2], parts[3]].join(".")),
    ).toThrow();
    expect(() =>
      decryptSecret([parts[0], parts[1], flipFirstByte(parts[2]), parts[3]].join(".")),
    ).toThrow();
    expect(() =>
      decryptSecret([parts[0], parts[1], parts[2], flipFirstByte(parts[3])].join(".")),
    ).toThrow();
    expect(() => decryptSecret("not-a-valid-payload")).toThrow();
  });

  it("throws a clear error when no master key env var is configured", () => {
    delete process.env.OUTLET_SECRET_ENCRYPTION_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(() => encryptSecret("secret")).toThrow(/encryption key|OUTLET_SECRET_ENCRYPTION_KEY/i);
  });

  it("prefers OUTLET_SECRET_ENCRYPTION_KEY over SUPABASE_SERVICE_ROLE_KEY", () => {
    process.env.OUTLET_SECRET_ENCRYPTION_KEY = "primary-vault-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "fallback-service-key";
    const encryptedWithPrimary = encryptSecret("dual-key-test");

    process.env.OUTLET_SECRET_ENCRYPTION_KEY = "fallback-service-key";
    expect(() => decryptSecret(encryptedWithPrimary)).toThrow();

    process.env.OUTLET_SECRET_ENCRYPTION_KEY = "primary-vault-key";
    expect(decryptSecret(encryptedWithPrimary)).toBe("dual-key-test");
  });
});

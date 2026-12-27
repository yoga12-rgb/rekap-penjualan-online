import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from "node:crypto";

const CIPHER_ALGO = "aes-256-gcm";
const FORMAT_VERSION = "v1";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const HKDF_SALT = "rajaklana-ops-outlet-vault-v1";
const HKDF_INFO = "aes-256-gcm-key";

function deriveVaultKey(): Buffer {
  const masterSecret =
    process.env.OUTLET_SECRET_ENCRYPTION_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!masterSecret) {
    throw new Error(
      "Missing encryption key: configure OUTLET_SECRET_ENCRYPTION_KEY or SUPABASE_SERVICE_ROLE_KEY",
    );
  }

  return Buffer.from(
    hkdfSync("sha256", masterSecret, HKDF_SALT, HKDF_INFO, 32),
  );
}

/**
 * Mengenkripsi secret server-side menggunakan AES-256-GCM dengan IV acak 12-byte.
 * Format: `v1.<iv_b64url>.<tag_b64url>.<ciphertext_b64url>`.
 */
export function encryptSecret(
  plaintext: string | null | undefined,
): string | null {
  if (plaintext == null || plaintext === "") return null;

  const key = deriveVaultKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(CIPHER_ALGO, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });

  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    FORMAT_VERSION,
    iv.toString("base64url"),
    authTag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

/**
 * Mendekripsi payload AES-256-GCM yang dihasilkan `encryptSecret`.
 * Akan melempar error jika payload rusak atau telah dimodifikasi.
 */
export function decryptSecret(
  payload: string | null | undefined,
): string | null {
  if (payload == null || payload === "") return null;

  const parts = payload.split(".");
  if (parts.length !== 4 || parts[0] !== FORMAT_VERSION) {
    throw new Error("Invalid encrypted secret format");
  }

  const iv = Buffer.from(parts[1], "base64url");
  const authTag = Buffer.from(parts[2], "base64url");
  const ciphertext = Buffer.from(parts[3], "base64url");

  if (iv.length !== IV_LENGTH || authTag.length !== AUTH_TAG_LENGTH) {
    throw new Error("Invalid encrypted secret parameters");
  }

  const key = deriveVaultKey();
  const decipher = createDecipheriv(CIPHER_ALGO, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

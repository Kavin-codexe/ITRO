import crypto from "node:crypto";
import { env } from "../env";

const PREFIX = "enc:v1:";

function encryptionKey(): Buffer {
  const configured = env.integrationsEncryptionKey?.trim();
  if (configured) {
    if (/^[a-f0-9]{64}$/i.test(configured)) {
      return Buffer.from(configured, "hex");
    }
    if (/^[A-Za-z0-9+/]{43}=$/.test(configured) || /^[A-Za-z0-9+/]{44}$/.test(configured)) {
      const decoded = Buffer.from(configured, "base64");
      if (decoded.length === 32) return decoded;
    }
  }
  if (env.nodeEnv === "production") {
    throw new Error("INTEGRATIONS_ENCRYPTION_KEY must be a 32-byte hex or base64 key in production.");
  }
  return crypto.createHash("sha256").update("itro-development-integration-secret-key").digest();
}

export function encryptSecret(value: string | null | undefined): string | null {
  if (!value) return value ?? null;
  if (value.startsWith(PREFIX)) return value;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptSecret(value: string | null | undefined): string | null {
  if (!value) return value ?? null;
  if (!value.startsWith(PREFIX)) return value;
  const parts = value.slice(PREFIX.length).split(":");
  if (parts.length !== 3) throw new Error("Invalid encrypted integration secret.");
  const iv = Buffer.from(parts[0], "base64");
  const tag = Buffer.from(parts[1], "base64");
  const encrypted = Buffer.from(parts[2], "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}

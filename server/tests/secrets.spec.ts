import { afterEach, describe, expect, it, vi } from "vitest";

describe("Integration Secret Encryption", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("encrypts and decrypts a secret with AES-256-GCM in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.resetModules();
    const { encryptSecret, decryptSecret } = await import("../src/lib/secretEncryption");
    const encrypted = encryptSecret("smtp-password");
    expect(encrypted).not.toBe("smtp-password");
    expect(encrypted).toMatch(/^enc:v1:/);
    expect(decryptSecret(encrypted)).toBe("smtp-password");
  });

  it("uses a new IV for repeated encryption", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.resetModules();
    const { encryptSecret, decryptSecret } = await import("../src/lib/secretEncryption");
    const first = encryptSecret("razorpay-secret");
    const second = encryptSecret("razorpay-secret");
    expect(first).not.toBe(second);
    expect(decryptSecret(first)).toBe("razorpay-secret");
    expect(decryptSecret(second)).toBe("razorpay-secret");
  });

  it("preserves legacy plaintext values for migration compatibility", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.resetModules();
    const { decryptSecret } = await import("../src/lib/secretEncryption");
    expect(decryptSecret("legacy-plaintext-secret")).toBe("legacy-plaintext-secret");
  });
});

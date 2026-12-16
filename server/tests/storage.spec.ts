import { afterEach, describe, expect, it, vi } from "vitest";

const storageMock = vi.hoisted(() => ({
  clientConfigs: [] as Array<{ endpoint?: string; forcePathStyle?: boolean }>,
}));

vi.mock("@aws-sdk/client-s3", async () => {
  const actual = await vi.importActual<typeof import("@aws-sdk/client-s3")>("@aws-sdk/client-s3");
  return {
    ...actual,
    S3Client: class {
      constructor(readonly config: { endpoint?: string; forcePathStyle?: boolean }) {
        storageMock.clientConfigs.push(config);
      }

      async send() {
        throw new Error("Unexpected S3 request in storage unit test.");
      }
    },
  };
});

vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: async (client: { config: { endpoint?: string } }) =>
    `signed:${client.config.endpoint ?? "aws-default"}`,
}));

describe("Storage Abstraction & Path Traversal Protections", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    storageMock.clientConfigs.length = 0;
  });

  it("formats and parses private object references correctly", async () => {
    vi.resetModules();
    const { privateObjectReference, privateObjectKeyFromReference, PRIVATE_REFERENCE_PREFIX } =
      await import("../src/lib/storage");
    const key = "orders/ord_123/report.pdf";
    const ref = privateObjectReference(key);

    expect(ref).toBe(`${PRIVATE_REFERENCE_PREFIX}${key}`);
    expect(privateObjectKeyFromReference(ref)).toBe(key);
  });

  it("handles null or invalid references gracefully", async () => {
    vi.resetModules();
    const { privateObjectKeyFromReference } = await import("../src/lib/storage");
    expect(privateObjectKeyFromReference(null)).toBeNull();
    expect(privateObjectKeyFromReference("")).toBeNull();
    expect(privateObjectKeyFromReference("https://example.com/file.pdf")).toBeNull();
  });

  it("prevents directory traversal in reference keys", async () => {
    vi.resetModules();
    const { privateObjectKeyFromReference, PRIVATE_REFERENCE_PREFIX } =
      await import("../src/lib/storage");
    const malicious = `${PRIVATE_REFERENCE_PREFIX}../../etc/passwd`;
    expect(privateObjectKeyFromReference(malicious)).toBeNull();
  });

  it("generates correct public object URLs", async () => {
    vi.resetModules();
    const { publicObjectUrl } = await import("../src/lib/storage");
    const key = "images/logo.png";
    const url = publicObjectUrl(key);
    expect(url).toContain(encodeURIComponent("images/logo.png").replace(/%2F/g, "/"));
  });

  it("signs private downloads with the browser-reachable S3 endpoint", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("STORAGE_DRIVER", "s3");
    vi.stubEnv("S3_BUCKET_NAME", "test-bucket");
    vi.stubEnv("S3_REGION", "us-east-1");
    vi.stubEnv("S3_ACCESS_KEY_ID", "test-key");
    vi.stubEnv("S3_SECRET_ACCESS_KEY", "test-secret");
    vi.stubEnv("S3_ENDPOINT", "http://versitygw.internal:7070");
    vi.stubEnv("S3_PUBLIC_ENDPOINT", "https://objects.example.test");
    vi.stubEnv("STORAGE_PUBLIC_BASE_URL", "https://media.example.test/test-bucket");
    vi.resetModules();

    const { createPrivateDownloadUrl } = await import("../src/lib/storage");
    const url = await createPrivateDownloadUrl("orders/order-1/report.pdf", "report.pdf");

    expect(url).toBe("signed:https://objects.example.test");
    expect(storageMock.clientConfigs).toHaveLength(1);
    expect(storageMock.clientConfigs[0]).toMatchObject(
      { endpoint: "https://objects.example.test", forcePathStyle: true },
    );
  });

  it("falls back to the configured endpoint for local presigned downloads", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("STORAGE_DRIVER", "s3");
    vi.stubEnv("S3_BUCKET_NAME", "test-bucket");
    vi.stubEnv("S3_REGION", "us-east-1");
    vi.stubEnv("S3_ACCESS_KEY_ID", "test-key");
    vi.stubEnv("S3_SECRET_ACCESS_KEY", "test-secret");
    vi.stubEnv("S3_ENDPOINT", "http://localhost:7070");
    vi.stubEnv("S3_PUBLIC_ENDPOINT", "");
    vi.stubEnv("STORAGE_PUBLIC_BASE_URL", "http://localhost:7070/test-bucket");
    vi.resetModules();

    const { createPrivateDownloadUrl } = await import("../src/lib/storage");
    const url = await createPrivateDownloadUrl("orders/order-1/report.pdf", "report.pdf");

    expect(url).toBe("signed:http://localhost:7070");
    expect(storageMock.clientConfigs).toHaveLength(1);
    expect(storageMock.clientConfigs[0]).toMatchObject(
      { endpoint: "http://localhost:7070", forcePathStyle: true },
    );
  });
});

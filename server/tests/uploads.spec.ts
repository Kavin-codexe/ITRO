import { describe, expect, it } from "vitest";
import {
  hasPdfSignature,
  pendingUploadKey,
  pendingUploadFilename,
  uploadFilenameFromUrl,
  hasImageSignature,
} from "../src/lib/uploads";

describe("Upload Key Isolation & Filename Sanitization", () => {
  it("isolates pending upload keys by hashing the userId", () => {
    const userA = "usr_alpha";
    const userB = "usr_beta";
    const filename = "1234567890abcdef1234567890abcdef.pdf";

    const keyA = pendingUploadKey(userA, filename);
    const keyB = pendingUploadKey(userB, filename);

    expect(keyA).toMatch(/^pending\/[a-f0-9]{64}\/1234567890abcdef1234567890abcdef\.pdf$/);
    expect(keyB).toMatch(/^pending\/[a-f0-9]{64}\/1234567890abcdef1234567890abcdef\.pdf$/);
    expect(keyA).not.toBe(keyB);
  });

  it("extracts and validates hex filenames from urls", () => {
    const validUrl = "/uploads/pending/1234567890abcdef1234567890abcdef.pdf";
    expect(pendingUploadFilename(validUrl)).toBe("1234567890abcdef1234567890abcdef.pdf");

    const invalidName = "/uploads/pending/my_cool_script.sh";
    expect(pendingUploadFilename(invalidName)).toBeNull();

    const traversalName = "/uploads/pending/../../secret.txt";
    expect(pendingUploadFilename(traversalName)).toBeNull();
  });

  it("extracts valid filenames from order file download paths", () => {
    const orderFileUrl = "http://localhost:4000/api/orders/ord-1/files/abcdef1234567890abcdef1234567890.pdf";
    expect(uploadFilenameFromUrl(orderFileUrl)).toBe("abcdef1234567890abcdef1234567890.pdf");
  });

  it("checks PDF content instead of trusting only the submitted MIME type", () => {
    expect(hasPdfSignature(Buffer.from("%PDF-1.7\nbody"))).toBe(true);
    expect(hasPdfSignature(Buffer.concat([Buffer.alloc(100), Buffer.from("%PDF-1.7")]))).toBe(true);
    expect(hasPdfSignature(Buffer.from("not a PDF"))).toBe(false);
    expect(hasPdfSignature(Buffer.alloc(0))).toBe(false);
  });

  it("validates common image magic-byte signatures", () => {
    expect(hasImageSignature(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg")).toBe(true);
    expect(hasImageSignature(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "image/png")).toBe(true);
    expect(hasImageSignature(Buffer.from("GIF89a"), "image/gif")).toBe(true);
    expect(hasImageSignature(Buffer.from("RIFF0000WEBP"), "image/webp")).toBe(true);
    expect(hasImageSignature(Buffer.from([0,0,0,0,0,0,0,0,0,0,0,0]), "image/png")).toBe(false);
  });
});

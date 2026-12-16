import { createHash } from "node:crypto";
import path from "node:path";
import { privateObjectKeyFromReference } from "./storage";

export function hasPdfSignature(buffer: Buffer): boolean {
  return buffer.subarray(0, 1024).includes(Buffer.from("%PDF-", "ascii"));
}

export function hasImageSignature(buffer: Buffer, mimeType: string): boolean {
  if (mimeType === "image/jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (mimeType === "image/gif") {
    return buffer.subarray(0, 6).equals(Buffer.from("GIF87a", "ascii")) ||
      buffer.subarray(0, 6).equals(Buffer.from("GIF89a", "ascii"));
  }
  if (mimeType === "image/webp") {
    return buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP";
  }
  if (mimeType === "image/avif") {
    return buffer.length >= 12 &&
      buffer.subarray(4, 8).toString("ascii") === "ftyp" &&
      ["avif", "avis"].includes(buffer.subarray(8, 12).toString("ascii"));
  }
  return false;
}

export function validateUploadedImage(buffer: Buffer, mimeType: string): void {
  if (!hasImageSignature(buffer, mimeType)) {
    throw new Error("The uploaded file does not match the declared image type");
  }
}

export function pendingUploadKey(userId: string, filename: string): string {
  const ownerDirectory = createHash("sha256").update(userId).digest("hex");
  return `pending/${ownerDirectory}/${path.basename(filename)}`;
}

export function pendingUploadFilename(value: string | null | undefined): string | null {
  if (!value) return null;

  try {
    const storageKey = privateObjectKeyFromReference(value);
    if (storageKey?.startsWith("pending/")) {
      const filename = path.posix.basename(storageKey);
      return /^[a-f0-9]{32}(?:\.[a-z0-9]{1,32})?$/i.test(filename) ? filename : null;
    }
    const pathname = new URL(value, "http://uploads.invalid").pathname;
    if (!/^\/uploads\/pending\/[^/]+$/.test(pathname)) return null;
    const filename = path.basename(pathname);
    return /^[a-f0-9]{32}(?:\.[a-z0-9]{1,32})?$/i.test(filename) ? filename : null;
  } catch {
    return null;
  }
}

export function uploadFilenameFromUrl(value: string | null | undefined): string | null {
  if (!value) return null;

  try {
    const storageKey = privateObjectKeyFromReference(value);
    if (storageKey) {
      const filename = path.posix.basename(storageKey);
      return /^[a-f0-9]{32}(?:\.[a-z0-9]{1,32})?$/i.test(filename) ? filename : null;
    }
    const pathname = new URL(value, "http://uploads.invalid").pathname;
    if (
      !/(?:^|\/)uploads\/(?:pending\/)?[^/]+$/.test(pathname) &&
      !/\/api\/orders\/[^/]+\/files\/[^/]+$/.test(pathname)
    ) return null;
    const filename = path.basename(pathname);
    return /^[a-f0-9]{32}(?:\.[a-z0-9]{1,32})?$/i.test(filename) ? filename : null;
  } catch {
    return null;
  }
}

export function privateUploadKeyFromReference(
  value: string | null | undefined,
  buyerId: string,
): string | null {
  const storageKey = privateObjectKeyFromReference(value);
  if (storageKey) return storageKey;
  const filename = uploadFilenameFromUrl(value);
  if (!filename) return null;
  if (pendingUploadFilename(value)) return pendingUploadKey(buyerId, filename);
  try {
    if (value && /\/api\/orders\/[^/]+\/files\/[^/]+$/.test(new URL(value, "http://uploads.invalid").pathname)) {
      return null;
    }
  } catch {
    return null;
  }
  return filename;
}

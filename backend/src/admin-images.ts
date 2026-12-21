import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { fromTemporaryCredentials } from "@aws-sdk/credential-providers";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { awsCredentials } from "./backend-config.js";
import sharp from "sharp";
import { largePhotoBytes, maximumPhotoPixels } from "./photo-upload-limits.js";
import { privatePhotoPrefix, resolveDemoPhotoTarget } from "./private-photo-storage.js";

export type AdminImage = { kind: "MAIN" | "VERIFICATION"; objectKey: string; contentType: string };
export type AdminImageVariant = "preview" | "view";
export type AdminImageSigner = ((image: AdminImage, roundId: string, submissionId: string) => Promise<string>) & {
  preview?: (image: AdminImage, roundId: string, submissionId: string, variant?: AdminImageVariant) => Promise<Buffer | undefined>;
};
export const adminImageLifetimeSeconds = 60;

export function adminLiveImageRole(owner: string, role: string | undefined) {
  if (!/^\d{12}$/.test(owner) || role !== `arn:aws:iam::${owner}:role/rio-kolam-admin-image-reader`) {
    throw new Error("Invalid Sydney admin image read role");
  }
  return role;
}

export function adminImageKey({ kind, objectKey, contentType }: AdminImage, roundId: string, submissionId: string, storagePrefix = privatePhotoPrefix) {
  const extension = contentType === "image/png" ? "png" : contentType === "image/jpeg" ? "jpg" : undefined;
  if (!objectKey.startsWith(storagePrefix+"/")) throw new Error("Invalid stored photo reference");
  const parts = objectKey.slice(storagePrefix.length+1).split("/");
  const [round, submission, file] = parts;
  if (!extension || parts.length !== 3 || round !== roundId || submission !== submissionId ||
      !new RegExp(`^${kind.toLowerCase()}-[a-f0-9]{64}\\.${extension}$`).test(file)) {
    throw new Error("Invalid stored photo reference");
  }
  return objectKey;
}

export function createImagePreview(
  load: (key: string) => Promise<Uint8Array>,
  {
    maxSize = 512,
    quality = 76,
    maxOutputBytes = 128 * 1024,
    maxCacheEntries = 64,
  }: { maxSize?: number; quality?: number; maxOutputBytes?: number; maxCacheEntries?: number } = {},
) {
  const cache = new Map<string, Buffer>();
  const pending = new Map<string, Promise<Buffer | undefined>>();
  let tail: Promise<unknown> = Promise.resolve();
  return async (key: string) => {
    const cached = cache.get(key);
    if (cached) {
      cache.delete(key);
      cache.set(key, cached);
      return cached;
    }
    const existing = pending.get(key);
    if (existing) return existing;
    if (pending.size >= 8) return;
    const requestedAt = Date.now();
    const work = tail.then(async () => {
      if (Date.now() - requestedAt > 8000) return;
      try {
        const body = await load(key);
        const preview = await sharp(body, { failOn: "error", limitInputPixels: maximumPhotoPixels }).rotate()
          .resize(maxSize, maxSize, { fit: "inside", withoutEnlargement: true }).webp({ quality }).toBuffer();
        if (preview.length <= maxOutputBytes) {
          cache.set(key, preview);
          if (cache.size > maxCacheEntries) cache.delete(cache.keys().next().value!);
        }
        return preview;
      } catch {
        return;
      }
    }).finally(() => pending.delete(key));
    pending.set(key, work);
    tail = work;
    return work;
  };
}

export function createAdminImageSigner(owner: string, client?: S3Client, readRole?: string, target = resolveDemoPhotoTarget({})): AdminImageSigner {
  if (!/^\d{12}$/.test(owner)) throw new Error("Invalid Sydney bucket owner");
  const baseCredentials = awsCredentials();
  const storage = client ?? new S3Client({
    region: target.region,
    credentials: readRole ? fromTemporaryCredentials({
      masterCredentials: baseCredentials,
      clientConfig: { region: target.region, ignoreConfiguredEndpointUrls: true },
      params: { RoleArn: adminLiveImageRole(owner, readRole), RoleSessionName: "rio-admin-image-reader" },
    }) : baseCredentials,
    ignoreConfiguredEndpointUrls: true,
  });
  const signer: AdminImageSigner = (image, roundId, submissionId) => getSignedUrl(storage, new GetObjectCommand({
    Bucket: target.bucket, Key: adminImageKey(image, roundId, submissionId,target.prefix),
    ExpectedBucketOwner: owner, ResponseCacheControl: "private, no-store",
  }), { expiresIn: adminImageLifetimeSeconds, hoistableHeaders: new Set(["x-amz-expected-bucket-owner"]) });
  const loadObject = async (key: string) => {
    const result = await storage.send(new GetObjectCommand({
      Bucket: target.bucket, Key: key, ExpectedBucketOwner: owner,
    }), { abortSignal: AbortSignal.timeout(8000) });
    if (!result.Body || !result.ContentLength || result.ContentLength > largePhotoBytes) {
      if (result.Body && "destroy" in result.Body) result.Body.destroy();
      throw new Error("Unsupported preview input");
    }
    return result.Body.transformToByteArray();
  };
  const preview = createImagePreview(loadObject);
  const view = createImagePreview(loadObject, {
    maxSize: 2048,
    quality: 82,
    maxOutputBytes: 768 * 1024,
    maxCacheEntries: 32,
  });
  signer.preview = (image, roundId, submissionId, variant = "preview") => {
    const key = adminImageKey(image, roundId, submissionId, target.prefix);
    return variant === "view" ? view(key) : preview(key);
  };
  return signer;
}

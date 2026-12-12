import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { fromInstanceMetadata, fromTemporaryCredentials } from "@aws-sdk/credential-providers";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { privatePhotoPrefix, resolveDemoPhotoTarget } from "./private-photo-storage.js";

export type AdminImage = { kind: "MAIN" | "VERIFICATION"; objectKey: string; contentType: string };
export type AdminImageSigner = (image: AdminImage, roundId: string, submissionId: string) => Promise<string>;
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

export function createAdminImageSigner(owner: string, client?: S3Client, readRole?: string, target = resolveDemoPhotoTarget({})): AdminImageSigner {
  if (!/^\d{12}$/.test(owner)) throw new Error("Invalid Sydney bucket owner");
  const ec2 = fromInstanceMetadata({ timeout: 1000, maxRetries: 1, ec2MetadataV1Disabled: true });
  const storage = client ?? new S3Client({
    region: target.region,
    credentials: readRole ? fromTemporaryCredentials({
      masterCredentials: ec2,
      clientConfig: { region: target.region, ignoreConfiguredEndpointUrls: true },
      params: { RoleArn: adminLiveImageRole(owner, readRole), RoleSessionName: "rio-admin-image-reader" },
    }) : ec2,
    ignoreConfiguredEndpointUrls: true,
  });
  return (image, roundId, submissionId) => getSignedUrl(storage, new GetObjectCommand({
    Bucket: target.bucket, Key: adminImageKey(image, roundId, submissionId,target.prefix),
    ExpectedBucketOwner: owner, ResponseCacheControl: "private, no-store",
  }), { expiresIn: adminImageLifetimeSeconds, hoistableHeaders: new Set(["x-amz-expected-bucket-owner"]) });
}

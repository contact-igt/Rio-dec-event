import {
  DeleteObjectCommand, GetBucketVersioningCommand, HeadObjectCommand, PutObjectCommand, S3Client,
} from "@aws-sdk/client-s3";
import { fromInstanceMetadata } from "@aws-sdk/credential-providers";

const bucket = "rio-kolam-submissions-dev-sydney";
export const privatePhotoPrefix = "private-photo-tests";

export type SubmissionPhoto = {
  kind: "MAIN" | "VERIFICATION";
  contentType: "image/jpeg" | "image/png";
  body: Buffer;
  sha256: string;
};

export interface PrivatePhotoStorage {
  put(key: string, photo: SubmissionPhoto): Promise<void>;
  remove(key: string): Promise<void>;
}

export function privatePhotoKey(roundId: string, submissionId: string, photo: SubmissionPhoto) {
  const extension = photo.contentType === "image/png" ? "png" : "jpg";
  return `${privatePhotoPrefix}/${roundId}/${submissionId}/${photo.kind.toLowerCase()}-${photo.sha256}.${extension}`;
}

export function createPrivatePhotoStorage(
  expectedBucketOwner: string,
  client: Pick<S3Client, "send"> = new S3Client({
    region: "ap-southeast-2",
    credentials: fromInstanceMetadata({ timeout: 1000, maxRetries: 1, ec2MetadataV1Disabled: true }),
    ignoreConfiguredEndpointUrls: true,
    maxAttempts: 1,
  }),
): PrivatePhotoStorage {
  const target = { Bucket: bucket, ExpectedBucketOwner: expectedBucketOwner };
  let versionCheck: Promise<void> | undefined;
  const options = () => ({ abortSignal: AbortSignal.timeout(4000) });

  async function requireUnversionedBucket() {
    versionCheck ??= client.send(new GetBucketVersioningCommand(target), options()).then((response) => {
      if (response.Status) throw new Error("Private photo storage requires an unversioned test bucket");
    }).catch((error: unknown) => {
      versionCheck = undefined;
      throw error;
    });
    await versionCheck;
  }

  function objectTarget(key: string) {
    if (!key.startsWith(`${privatePhotoPrefix}/`)) throw new Error("Invalid private photo object key");
    return { ...target, Key: key };
  }

  return {
    async put(key, photo) {
      await requireUnversionedBucket();
      const object = objectTarget(key);
      try {
        await client.send(new PutObjectCommand({
          ...object,
          Body: photo.body,
          ContentType: photo.contentType,
          ContentLength: photo.body.length,
          ChecksumSHA256: Buffer.from(photo.sha256, "hex").toString("base64"),
          ServerSideEncryption: "AES256",
          Metadata: { sha256: photo.sha256 },
          IfNoneMatch: "*",
        }), options());
      } catch (error) {
        if (!(error instanceof Error) || error.name !== "PreconditionFailed") throw error;
        const existing = await client.send(new HeadObjectCommand(object), options());
        if (existing.ContentLength !== photo.body.length || existing.ContentType !== photo.contentType ||
            existing.Metadata?.sha256 !== photo.sha256 || existing.ServerSideEncryption !== "AES256") {
          throw new Error("Private photo object does not match its reservation");
        }
      }
    },
    async remove(key) {
      await requireUnversionedBucket();
      await client.send(new DeleteObjectCommand(objectTarget(key)), options());
    },
  };
}

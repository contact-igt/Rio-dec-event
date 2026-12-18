import {
  DeleteObjectCommand, GetBucketVersioningCommand, HeadObjectCommand, PutObjectCommand, S3Client,
} from "@aws-sdk/client-s3";
import { fromInstanceMetadata } from "@aws-sdk/credential-providers";

const sydneyPhotoTarget = { bucket: "rio-kolam-submissions-dev-sydney", region: "ap-southeast-2" };
export const privatePhotoPrefix = "private-photo-tests";

type PhotoTarget = typeof sydneyPhotoTarget & { prefix?:string };

export function resolveDemoPhotoTarget(environment: NodeJS.ProcessEnv): PhotoTarget {
  if (environment.RIO_RDS_STAGE === "official") return { ...sydneyPhotoTarget,prefix:privatePhotoPrefix+"/official" };
  if (environment.RIO_RDS_STAGE !== "client-demo") return sydneyPhotoTarget;
  const bucket = environment.RIO_DEMO_S3_BUCKET ?? "";
  const region = environment.RIO_DEMO_S3_REGION ?? "";
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) || !/^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(region)) {
    throw new Error("Invalid demo photo storage target");
  }
  return { bucket, region };
}

export type SubmissionPhoto = {
  kind: "MAIN" | "VERIFICATION";
  contentType: "image/jpeg" | "image/png";
  body: Buffer;
  sha256: string;
  perceptualHash?: string;
  filenameHash?: string;
};

export interface PrivatePhotoStorage {
  put(key: string, photo: SubmissionPhoto): Promise<void>;
  remove(key: string): Promise<void>;
}

export function privatePhotoKey(roundId: string, submissionId: string, photo: SubmissionPhoto, prefix = privatePhotoPrefix) {
  const extension = photo.contentType === "image/png" ? "png" : "jpg";
  return `${prefix}/${roundId}/${submissionId}/${photo.kind.toLowerCase()}-${photo.sha256}.${extension}`;
}

export function createPrivatePhotoStorage(
  expectedBucketOwner: string,
  configuredClient?: Pick<S3Client, "send">,
  storage:PhotoTarget = sydneyPhotoTarget,
): PrivatePhotoStorage {
  const client = configuredClient ?? new S3Client({
    region: storage.region,
    credentials: fromInstanceMetadata({ timeout: 1000, maxRetries: 1, ec2MetadataV1Disabled: true }),
    ignoreConfiguredEndpointUrls: true,
    maxAttempts: 1,
  });
  const target = { Bucket: storage.bucket, ExpectedBucketOwner: expectedBucketOwner };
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
    if (!key.startsWith(`${storage.prefix ?? privatePhotoPrefix}/`)) throw new Error("Invalid private photo object key");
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

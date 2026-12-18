import { createHash, randomUUID } from "node:crypto";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { fromInstanceMetadata } from "@aws-sdk/credential-providers";

const keyPattern = /^private-photo-tests\/(?:official\/)?sponsors\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.webp$/;
export const sponsorLogoBytes = 262144;

export interface SponsorStorage {
  put(competitionId:string,body:Buffer): Promise<string>;
  get(key:string): Promise<Buffer>;
  remove(key:string): Promise<void>;
}

export function sponsorStorage(owner:string,target:{ bucket:string;region:string;prefix?:string },client = new S3Client({
  region:target.region,ignoreConfiguredEndpointUrls:true,maxAttempts:1,
  credentials:fromInstanceMetadata({ timeout:1000,maxRetries:1,ec2MetadataV1Disabled:true }),
})): SponsorStorage {
  if (!/^\d{12}$/.test(owner)) throw new Error("Invalid sponsor bucket owner");
  const namespace = (target.prefix ?? "private-photo-tests")+"/sponsors/";
  const object = (key:string) => {
    if (!key.startsWith(namespace) || !keyPattern.test(key)) throw new Error("Invalid sponsor storage key");
    return { Bucket:target.bucket,ExpectedBucketOwner:owner,Key:key };
  };
  return {
    async put(competitionId,body) {
      const key = namespace+competitionId+"/"+randomUUID()+".webp";
      await client.send(new PutObjectCommand({ ...object(key),Body:body,ContentType:"image/webp",ContentLength:body.length,
        IfNoneMatch:"*",ChecksumSHA256:createHash("sha256").update(body).digest("base64"),ServerSideEncryption:"AES256" }),
      { abortSignal:AbortSignal.timeout(4000) });
      return key;
    },
    async get(key) {
      const image = await client.send(new GetObjectCommand(object(key)),{ abortSignal:AbortSignal.timeout(4000) });
      if (!image.Body || image.ContentType!=="image/webp" || !image.ContentLength || image.ContentLength>sponsorLogoBytes) {
        throw new Error("Invalid stored logo");
      }
      return Buffer.from(await image.Body.transformToByteArray());
    },
    async remove(key) {
      await client.send(new DeleteObjectCommand(object(key)),{ abortSignal:AbortSignal.timeout(4000) });
    },
  };
}

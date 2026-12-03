import "server-only";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  type ObjectIdentifier,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "@/env";

let client: S3Client | undefined;

/** S3-compatible client for Cloudflare R2 (created lazily). */
export function r2(): S3Client {
  client ??= new S3Client({
    region: "auto",
    endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    },
    // Presigned PUTs must not carry a checksum computed over the empty body.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return client;
}

/**
 * Presigned PUT for a direct browser upload. Content-Type and Content-Length are
 * part of the signature, so R2 rejects uploads that differ from what the server
 * approved (type and exact byte size).
 */
export async function presignPut(params: {
  key: string;
  contentType: string;
  contentLength: number;
  expiresInSeconds?: number;
}): Promise<string> {
  const command = new PutObjectCommand({
    Bucket: env.R2_BUCKET,
    Key: params.key,
    ContentType: params.contentType,
    ContentLength: params.contentLength,
  });
  return getSignedUrl(r2(), command, {
    expiresIn: params.expiresInSeconds ?? 600,
    // Make sure both headers are signed (not hoisted into the query string).
    signableHeaders: new Set(["content-type", "content-length"]),
  });
}

/** Presigned GET, optionally forcing a download file name. */
export async function presignGet(params: {
  key: string;
  downloadName?: string;
  expiresInSeconds?: number;
}): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: env.R2_BUCKET,
    Key: params.key,
    ResponseContentDisposition: params.downloadName
      ? `attachment; filename="${params.downloadName.replace(/["\\\r\n]/g, "_")}"`
      : undefined,
  });
  return getSignedUrl(r2(), command, { expiresIn: params.expiresInSeconds ?? 3600 });
}

/** Whether an object exists (HEAD). Other errors (credentials, network) are thrown. */
export async function objectExists(key: string): Promise<boolean> {
  try {
    await r2().send(new HeadObjectCommand({ Bucket: env.R2_BUCKET, Key: key }));
    return true;
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 404) return false;
    throw error;
  }
}

export async function getObjectBytes(key: string): Promise<Uint8Array> {
  const result = await r2().send(new GetObjectCommand({ Bucket: env.R2_BUCKET, Key: key }));
  if (!result.Body) throw new Error(`R2 object has no body: ${key}`);
  return result.Body.transformToByteArray();
}

/** Read only the first `length` bytes of an object (e.g. to check magic bytes). */
export async function getObjectRange(key: string, length: number): Promise<Uint8Array> {
  const result = await r2().send(
    new GetObjectCommand({ Bucket: env.R2_BUCKET, Key: key, Range: `bytes=0-${length - 1}` }),
  );
  if (!result.Body) throw new Error(`R2 object has no body: ${key}`);
  return result.Body.transformToByteArray();
}

export async function putObject(params: {
  key: string;
  body: Uint8Array;
  contentType: string;
}): Promise<void> {
  await r2().send(
    new PutObjectCommand({
      Bucket: env.R2_BUCKET,
      Key: params.key,
      Body: params.body,
      ContentType: params.contentType,
    }),
  );
}

/** Delete specific keys (batches of 1000, the S3 limit). Missing keys are ignored. */
export async function deleteObjects(keys: readonly string[]): Promise<void> {
  const unique = [...new Set(keys.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 1000) {
    const batch: ObjectIdentifier[] = unique.slice(i, i + 1000).map((Key) => ({ Key }));
    await r2().send(
      new DeleteObjectsCommand({ Bucket: env.R2_BUCKET, Delete: { Objects: batch, Quiet: true } }),
    );
  }
}

/** Delete every object under a prefix (e.g. `runs/{runId}/`). */
export async function deletePrefix(prefix: string): Promise<number> {
  if (!prefix.endsWith("/")) throw new Error("deletePrefix: prefix must end with '/'");
  let deleted = 0;
  let token: string | undefined;
  do {
    const page = await r2().send(
      new ListObjectsV2Command({ Bucket: env.R2_BUCKET, Prefix: prefix, ContinuationToken: token }),
    );
    const keys = (page.Contents ?? []).map((o) => o.Key).filter((k): k is string => Boolean(k));
    await deleteObjects(keys);
    deleted += keys.length;
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return deleted;
}

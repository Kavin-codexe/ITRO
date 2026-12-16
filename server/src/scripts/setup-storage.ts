import "dotenv/config";
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  GetBucketPolicyCommand,
  HeadBucketCommand,
  PutBucketPolicyCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const bucket = process.env.S3_BUCKET_NAME?.trim();
const region = process.env.S3_REGION?.trim();
const endpoint = process.env.S3_ENDPOINT?.trim();
const publicEndpoint = process.env.S3_PUBLIC_ENDPOINT?.trim() || endpoint;
const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim();
const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim();
const publicBaseUrl = process.env.STORAGE_PUBLIC_BASE_URL?.trim();

if (process.env.STORAGE_DRIVER?.trim().toLowerCase() !== "s3") {
  throw new Error("STORAGE_DRIVER must be 's3' for storage setup.");
}
if (!bucket || !region || !accessKeyId || !secretAccessKey) {
  throw new Error("S3_BUCKET_NAME, S3_REGION, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY are required.");
}
if (!publicBaseUrl) {
  throw new Error("STORAGE_PUBLIC_BASE_URL is required for the anonymous public/private access check.");
}
if (publicEndpoint && !endpoint) {
  throw new Error("S3_PUBLIC_ENDPOINT requires S3_ENDPOINT to be configured.");
}
if (process.env.NODE_ENV === "production" && endpoint && !process.env.S3_PUBLIC_ENDPOINT?.trim()) {
  throw new Error("S3_PUBLIC_ENDPOINT is required in production when S3_ENDPOINT is configured.");
}
if (secretAccessKey === "ChangeThisStrongSecretKey123!" ||
    process.env.VGW_ROOT_SECRET_KEY?.trim() === "ChangeThisStrongSecretKey123!") {
  console.warn("WARNING: The VersityGW/S3 secret is still set to the sample value; rotate it before production exposure.");
}

const client = new S3Client({
  region,
  endpoint: endpoint || undefined,
  forcePathStyle: Boolean(endpoint),
  credentials: { accessKeyId, secretAccessKey },
});
const privateDownloadClient = publicEndpoint === endpoint
  ? client
  : new S3Client({
      region,
      endpoint: publicEndpoint || undefined,
      forcePathStyle: Boolean(publicEndpoint),
      credentials: { accessKeyId, secretAccessKey },
    });

const policy = {
  Version: "2012-10-17",
  Statement: [
    {
      Sid: "AllowAnonymousPublicGet",
      Effect: "Allow",
      Principal: "*",
      Action: ["s3:GetObject"],
      Resource: [`arn:aws:s3:::${bucket}/public/*`],
    },
    {
      Sid: "DenyAnonymousPrivateGet",
      Effect: "Deny",
      Principal: "*",
      Action: ["s3:GetObject"],
      Resource: [`arn:aws:s3:::${bucket}/private/*`],
      Condition: {
        Null: {
          "s3:authType": "true",
        },
      },
    },
  ],
};

try {
  await client.send(new HeadBucketCommand({ Bucket: bucket }));
  console.log(`Bucket exists: ${bucket}`);
} catch (error) {
  if (!(error instanceof Error) || ("$metadata" in error &&
      typeof error.$metadata === "object" && error.$metadata !== null &&
      "httpStatusCode" in error.$metadata && error.$metadata.httpStatusCode !== 404)) {
    throw error;
  }
  await client.send(new CreateBucketCommand({ Bucket: bucket }));
  console.log(`Bucket created: ${bucket}`);
}

await client.send(new PutBucketPolicyCommand({
  Bucket: bucket,
  Policy: JSON.stringify(policy),
}));

const appliedPolicy = await client.send(new GetBucketPolicyCommand({ Bucket: bucket }));
if (!appliedPolicy.Policy || !appliedPolicy.Policy.includes("public/*") ||
    !appliedPolicy.Policy.includes("private/*")) {
  throw new Error("Bucket policy verification failed.");
}
console.log("Bucket public/private policy applied and verified.");

const publicKey = "public/__storage_setup_check.txt";
const privateKey = "private/__storage_setup_check.txt";
const body = `ITRO storage check ${new Date().toISOString()}`;

await client.send(new PutObjectCommand({
  Bucket: bucket,
  Key: publicKey,
  Body: body,
  ContentType: "text/plain",
}));
await client.send(new PutObjectCommand({
  Bucket: bucket,
  Key: privateKey,
  Body: body,
  ContentType: "text/plain",
}));

const publicObject = await client.send(new GetObjectCommand({ Bucket: bucket, Key: publicKey }));
const privateObject = await client.send(new GetObjectCommand({ Bucket: bucket, Key: privateKey }));
const publicBody = await publicObject.Body?.transformToString();
const privateBody = await privateObject.Body?.transformToString();

if (publicBody !== body || privateBody !== body) {
  throw new Error("S3 read/write verification failed.");
}

try {
  const publicUrl = new URL(
    publicKey,
    `${publicBaseUrl.replace(/\/+$/, "")}/`,
  );
  const privateUrl = new URL(
    privateKey,
    `${publicBaseUrl.replace(/\/+$/, "")}/`,
  );

  const [publicResponse, privateResponse] = await Promise.all([
    fetch(publicUrl),
    fetch(privateUrl),
  ]);

  if (publicResponse.status !== 200) {
    throw new Error(`Anonymous public GET failed: expected 200, received ${publicResponse.status}.`);
  }
  if (privateResponse.status !== 403) {
    throw new Error(`Anonymous private GET failed: expected 403, received ${privateResponse.status}.`);
  }
  console.log("Anonymous HTTP access check passed: public=200, private=403.");

  const privatePresignedUrl = await getSignedUrl(
    privateDownloadClient,
    new GetObjectCommand({ Bucket: bucket, Key: privateKey }),
    { expiresIn: 300 },
  );
  const privatePresignedResponse = await fetch(privatePresignedUrl);
  if (privatePresignedResponse.status !== 200) {
    throw new Error(`Presigned private GET failed: expected 200, received ${privatePresignedResponse.status}.`);
  }
  console.log("Presigned private HTTP access check passed: private=200.");
} finally {
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: publicKey }));
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: privateKey }));
}

console.log(`S3 setup and public/private read/write verification passed: ${bucket}`);

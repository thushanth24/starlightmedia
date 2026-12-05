const { S3Client, PutBucketCorsCommand } = require('@aws-sdk/client-s3');

const region = process.env.AWS_REGION || 'ap-south-1';
const bucket = process.env.S3_BUCKET_NAME || 'kuralmediaarticles';

const sessionToken = process.env.AWS_SESSION_TOKEN || process.env.AWS_SECURITY_TOKEN;
const credentials =
  process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY
    ? {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
        ...(sessionToken ? { sessionToken } : {}),
      }
    : undefined;

const client = new S3Client({
  region,
  ...(credentials ? { credentials } : {}),
});

const corsConfiguration = {
  CORSRules: [
    {
      AllowedHeaders: ['*'],
      AllowedMethods: ['GET', 'HEAD', 'PUT'],
      AllowedOrigins: [
        'http://localhost:3000',
        'https://kuralmedia.netlify.app',
        'https://kural-media.netlify.app',
        'https://kuralmedia.lk',
        'https://www.kuralmedia.lk',
        'https://vidiyal24.com',
        'https://www.vidiyal24.com',
      ],
      ExposeHeaders: ['ETag'],
      MaxAgeSeconds: 3000,
    },
  ],
};

async function main() {
  await client.send(
    new PutBucketCorsCommand({
      Bucket: bucket,
      CORSConfiguration: corsConfiguration,
    }),
  );

  console.log(`Updated S3 CORS for bucket "${bucket}" in region "${region}".`);
}

main().catch((error) => {
  console.error('Failed to update S3 CORS.', error);
  process.exit(1);
});

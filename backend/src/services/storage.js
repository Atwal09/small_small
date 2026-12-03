const { S3Client, PutObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const { getStore } = require('../db');

let s3Client = null;

function isS3Enabled() {
  return Boolean(
    process.env.S3_BUCKET &&
      process.env.S3_ACCESS_KEY_ID &&
      process.env.S3_SECRET_ACCESS_KEY,
  );
}

function getS3Client() {
  if (!isS3Enabled()) return null;
  if (!s3Client) {
    s3Client = new S3Client({
      region: process.env.S3_REGION || 'auto',
      ...(process.env.S3_ENDPOINT ? { endpoint: process.env.S3_ENDPOINT } : {}),
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID,
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
      },
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
    });
  }
  return s3Client;
}

async function uploadMediaObject({ id, userId, mimeType, buffer }) {
  const client = getS3Client();
  if (client) {
    const key = `uploads/${id}`;
    await client.send(
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET,
        Key: key,
        Body: buffer,
        ContentType: mimeType,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );

    const publicS3Base = process.env.S3_PUBLIC_URL?.replace(/\/+$/, '');
    if (publicS3Base) {
      return { url: `${publicS3Base}/${key}`, relativeUrl: null };
    }
    return { url: null, relativeUrl: `/uploads/${id}` };
  }

  await getStore().saveMedia({ id, userId, mimeType, buffer });
  return { url: null, relativeUrl: `/uploads/${id}` };
}

async function getMediaObject(id) {
  const client = getS3Client();
  if (client) {
    try {
      const resp = await client.send(
        new GetObjectCommand({
          Bucket: process.env.S3_BUCKET,
          Key: `uploads/${id}`,
        }),
      );
      const bytes = await resp.Body.transformToByteArray();
      return {
        id,
        mimeType: resp.ContentType || 'image/jpeg',
        data: Buffer.from(bytes),
      };
    } catch {
      return null;
    }
  }
  return getStore().getMedia(id);
}

module.exports = {
  isS3Enabled,
  uploadMediaObject,
  getMediaObject,
};


// Images are served through CloudFront (distribution E3PYVB68YLKGPF) in front
// of the kuralmediaarticles S3 bucket. Keep this in sync with CDN_DOMAIN in
// backend/.env and backend/serverless.yml.
const CDN_DOMAIN = 'https://d1e4z7zn2w1n5u.cloudfront.net';

const S3_HOSTS = ['kuralmediaarticles.s3', 's3.amazonaws.com'];

export const getImageUrl = (path?: string | null): string => {
  // Fallback for missing images — return an absolute path so social previews work
  if (!path) return `${CDN_DOMAIN}/placeholder.png`;

  // Bare keys/relative paths need the domain prefixed
  if (!path.startsWith('http')) {
    return `${CDN_DOMAIN}/${path}`;
  }

  // Older articles store absolute S3 URLs — rewrite those to CloudFront so
  // every image benefits from edge caching.
  try {
    const parsed = new URL(path);
    const host = parsed.host.toLowerCase();
    if (S3_HOSTS.some(s3 => host.includes(s3))) {
      const key = parsed.pathname.replace(/^\/+/, '');
      return key ? `${CDN_DOMAIN}/${key}` : CDN_DOMAIN;
    }
  } catch {
    // fall through and return the original URL
  }

  // Absolute URLs (CDN or external) are returned as-is
  return path;
};

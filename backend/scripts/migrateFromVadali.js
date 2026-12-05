/**
 * One-off migration: copy up to 100 articles (plus their referenced categories
 * and images) from the vadali DynamoDB/S3 resources into kural's.
 *
 * READ-ONLY against vadali (Scan / GetItem / GetObject only).
 * WRITE-ONLY against kural (PutItem / PutObject only).
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, ScanCommand, GetCommand, PutCommand, QueryCommand } = require('@aws-sdk/lib-dynamodb');
const { S3Client, GetObjectCommand, PutObjectCommand } = require('@aws-sdk/client-s3');
const { v4: uuidv4 } = require('uuid');

const ARTICLE_LIMIT = 100;

// --- vadali (source, read-only) ---
const VADALI_REGION = 'us-east-1';
const VADALI_ARTICLES_TABLE = 'vadali-media-articles-dev';
const VADALI_CATEGORIES_TABLE = 'vadali-media-categories-dev';
const VADALI_BUCKET = 'vadaliarticles';

// --- kural (destination) ---
const KURAL_REGION = 'ap-south-1';
const KURAL_ARTICLES_TABLE = 'kural-media-articles-dev';
const KURAL_CATEGORIES_TABLE = 'kural-media-categories-dev';
const KURAL_USERS_TABLE = 'kural-media-users-dev';
const KURAL_BUCKET = 'kuralmediaarticles';
const KURAL_CDN = 'https://cdn.kuralmedia.lk';

const credentials = {
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
};

const sourceDoc = DynamoDBDocumentClient.from(new DynamoDBClient({ region: VADALI_REGION, credentials }));
const destDoc = DynamoDBDocumentClient.from(new DynamoDBClient({ region: KURAL_REGION, credentials }));
const sourceS3 = new S3Client({ region: VADALI_REGION, credentials });
const destS3 = new S3Client({ region: KURAL_REGION, credentials });

const ARTICLE_GSI_ALL = 'ARTICLE';

function extractS3Key(url) {
  if (!url || typeof url !== 'string') return null;
  let m = url.match(/^https:\/\/cdn\.vadalimedia\.lk\/(.+)$/);
  if (m) return m[1];
  m = url.match(/^https:\/\/vadaliarticles\.s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com\/(.+)$/);
  if (m) return m[1];
  return null;
}

async function streamToBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

const copiedKeys = new Map(); // vadali key -> kural public url

async function copyImage(url) {
  if (!url) return url;
  const key = extractS3Key(url);
  if (!key) return url; // external/unknown host, leave as-is

  if (copiedKeys.has(key)) return copiedKeys.get(key);

  const obj = await sourceS3.send(new GetObjectCommand({ Bucket: VADALI_BUCKET, Key: key }));
  const body = await streamToBuffer(obj.Body);

  await destS3.send(new PutObjectCommand({
    Bucket: KURAL_BUCKET,
    Key: key,
    Body: body,
    ContentType: obj.ContentType,
    CacheControl: 'max-age=31536000',
  }));

  const newUrl = `${KURAL_CDN}/${key}`;
  copiedKeys.set(key, newUrl);
  console.log(`  copied image: ${key}`);
  return newUrl;
}

async function ensureUniqueSlug(baseSlug) {
  let slug = baseSlug;
  let suffix = 1;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const result = await destDoc.send(new QueryCommand({
      TableName: KURAL_ARTICLES_TABLE,
      IndexName: 'slug-index',
      KeyConditionExpression: 'slug = :slug',
      ExpressionAttributeValues: { ':slug': slug },
    }));
    if (!result.Items || result.Items.length === 0) return slug;
    suffix += 1;
    slug = `${baseSlug}-${suffix}`;
  }
}

async function fetchCategoryChain(categoryId, cache) {
  // Recursively pulls a category and its parents from vadali (read-only).
  if (!categoryId || cache.has(categoryId)) return;
  const result = await sourceDoc.send(new GetCommand({ TableName: VADALI_CATEGORIES_TABLE, Key: { id: categoryId } }));
  if (!result.Item) {
    cache.set(categoryId, null);
    return;
  }
  cache.set(categoryId, result.Item);
  if (result.Item.parentCategoryId) {
    await fetchCategoryChain(result.Item.parentCategoryId, cache);
  }
}

async function migrateCategories(categoryIds) {
  const cache = new Map();
  for (const id of categoryIds) {
    await fetchCategoryChain(id, cache);
  }

  let migrated = 0;
  for (const [id, category] of cache.entries()) {
    if (!category) {
      console.warn(`  category ${id} not found in vadali, skipping`);
      continue;
    }
    const existing = await destDoc.send(new GetCommand({ TableName: KURAL_CATEGORIES_TABLE, Key: { id } }));
    if (existing.Item) continue;

    await destDoc.send(new PutCommand({
      TableName: KURAL_CATEGORIES_TABLE,
      Item: {
        id: category.id,
        name: category.name,
        slug: category.slug,
        description: category.description || '',
        showInHeader: category.showInHeader !== undefined ? Boolean(category.showInHeader) : true,
        parentCategoryId: category.parentCategoryId ?? null,
        createdAt: category.createdAt || new Date().toISOString(),
        updatedAt: category.updatedAt || new Date().toISOString(),
      },
      ConditionExpression: 'attribute_not_exists(id)',
    }));
    migrated += 1;
    console.log(`  category migrated: ${category.name} (${id})`);
  }
  return migrated;
}

async function createPlaceholderAuthor() {
  const existing = await destDoc.send(new QueryCommand({
    TableName: KURAL_USERS_TABLE,
    IndexName: 'email-index',
    KeyConditionExpression: 'email = :email',
    ExpressionAttributeValues: { ':email': 'vadali-import@kuralmedia.lk' },
  }));
  if (existing.Items && existing.Items.length > 0) {
    console.log(`Reusing existing placeholder author user: ${existing.Items[0].id}`);
    return existing.Items[0].id;
  }

  const id = `u_${uuidv4()}`;
  const now = new Date().toISOString();
  const user = {
    id,
    name: 'Vadali Import',
    email: 'vadali-import@kuralmedia.lk',
    role: 'AUTHOR',
    avatarUrl: 'https://api.dicebear.com/7.x/initials/svg?seed=Vadali%20Import',
    bio: 'Placeholder author for articles imported from vadali.',
    createdAt: now,
    updatedAt: now,
  };
  await destDoc.send(new PutCommand({
    TableName: KURAL_USERS_TABLE,
    Item: user,
    ConditionExpression: 'attribute_not_exists(id)',
  }));
  console.log(`Created placeholder author user: ${id}`);
  return id;
}

function slugify(input) {
  return String(input)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function main() {
  console.log(`Scanning up to ${ARTICLE_LIMIT} articles from ${VADALI_ARTICLES_TABLE} (${VADALI_REGION})...`);
  const scanResult = await sourceDoc.send(new ScanCommand({
    TableName: VADALI_ARTICLES_TABLE,
    Limit: ARTICLE_LIMIT,
  }));
  const articles = scanResult.Items || [];
  console.log(`Fetched ${articles.length} articles from vadali.`);

  if (articles.length === 0) {
    console.log('Nothing to migrate.');
    return;
  }

  const categoryIds = [...new Set(articles.map((a) => a.categoryId).filter(Boolean))];
  console.log(`Migrating ${categoryIds.length} referenced categories (with parent chains)...`);
  const categoriesMigrated = await migrateCategories(categoryIds);

  const authorId = await createPlaceholderAuthor();

  let articlesMigrated = 0;
  let articlesSkipped = 0;
  let imagesCopied = 0;

  for (const article of articles) {
    try {
      const existing = await destDoc.send(new GetCommand({ TableName: KURAL_ARTICLES_TABLE, Key: { id: article.id } }));
      if (existing.Item) {
        console.log(`Skipping ${article.id} (already exists in kural)`);
        articlesSkipped += 1;
        continue;
      }

      const beforeCopiedCount = copiedKeys.size;
      const coverImageUrl = await copyImage(article.coverImageUrl);
      const imageUrls = [];
      for (const url of article.imageUrls || []) {
        imageUrls.push(await copyImage(url));
      }
      imagesCopied += copiedKeys.size - beforeCopiedCount;

      let baseSlug = article.slug && String(article.slug).trim() ? article.slug : slugify(article.title || `article-${article.id}`);
      const slug = await ensureUniqueSlug(baseSlug);

      const item = {
        id: article.id,
        title: article.title,
        slug,
        summary: article.summary,
        content: article.content ?? '',
        coverImageUrl,
        imageUrls,
        authorId,
        categoryId: article.categoryId,
        tags: article.tags || [],
        status: article.status,
        views: article.views || 0,
        isAdvertisement: article.isAdvertisement || false,
        isFeatured: article.isFeatured || false,
        videoUrl: article.videoUrl ?? null,
        rejectionReason: article.rejectionReason ?? null,
        createdAt: article.createdAt || new Date().toISOString(),
        updatedAt: article.updatedAt || new Date().toISOString(),
        gsiAll: ARTICLE_GSI_ALL,
      };

      if (article.publishedAt && String(article.publishedAt).trim()) {
        item.publishedAt = article.publishedAt;
      }

      await destDoc.send(new PutCommand({
        TableName: KURAL_ARTICLES_TABLE,
        Item: item,
        ConditionExpression: 'attribute_not_exists(id)',
      }));

      articlesMigrated += 1;
      console.log(`Migrated article ${article.id} -> slug "${slug}"`);
    } catch (err) {
      console.error(`Failed to migrate article ${article.id}:`, err.message || err);
    }
  }

  console.log('\n--- Migration summary ---');
  console.log(`Articles migrated: ${articlesMigrated}`);
  console.log(`Articles skipped (already existed): ${articlesSkipped}`);
  console.log(`Categories migrated: ${categoriesMigrated}`);
  console.log(`Images copied: ${imagesCopied}`);
  console.log(`Placeholder author id: ${authorId}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Migration failed:', err);
    process.exit(1);
  });

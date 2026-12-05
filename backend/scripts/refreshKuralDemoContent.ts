import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';

const args = process.argv.slice(2);

const getArgValue = (keys: string[]): string | undefined => {
  for (const key of keys) {
    const longForm = key.startsWith('--');
    const index = args.findIndex((arg) => (longForm ? arg === key || arg.startsWith(`${key}=`) : arg === key));

    if (index === -1) continue;

    const valueWithEquals = args[index];
    if (valueWithEquals.includes('=')) {
      return valueWithEquals.split('=').slice(1).join('=');
    }

    return args[index + 1];
  }

  return undefined;
};

const REGION =
  getArgValue(['--region', '-r']) ||
  process.env.AWS_REGION ||
  process.env.AWS_DEFAULT_REGION ||
  'ap-south-1';

const CATEGORIES_TABLE =
  getArgValue(['--categories-table']) || process.env.CATEGORIES_TABLE || 'kural-media-categories-dev';
const ARTICLES_TABLE =
  getArgValue(['--articles-table']) || process.env.ARTICLES_TABLE || 'kural-media-articles-dev';
const SLUG_GSI_NAME = process.env.ARTICLES_SLUG_INDEX || 'slug-index';

const client = new DynamoDBClient({ region: REGION });
const docClient = DynamoDBDocumentClient.from(client);

const imageUrl = (seed: string) => `https://picsum.photos/seed/kural-${seed}/1200/800`;

const categoryUpdates = [
  ['c_demo_environment', 'Climate', imageUrl('climate')],
  ['c_demo_culture', 'Culture', imageUrl('culture')],
  ['c_demo_technology', 'Tech', imageUrl('tech')],
  ['c_demo_business', 'Business', imageUrl('business')],
  ['c_demo_creative', 'Creative', imageUrl('creative')],
  ['c_demo_health', 'Health', imageUrl('health')],
  ['c_demo_transport', 'Transport', imageUrl('transport')],
  ['c_demo_education', 'Education', imageUrl('education')],
  ['c_demo_features', 'Features', imageUrl('features')],
  ['c_demo_opinion', 'Opinion', imageUrl('opinion')],
  ['c_demo_sport', 'Sports', imageUrl('sports')],
] as const;

const articleImageUpdates: Record<string, string> = {
  'breaking-waves-coastal-communities-sustainable-fishing': imageUrl('coastal-fishing'),
  'inside-the-studio-neo-folk-music-collectives': imageUrl('music-studio'),
  'tech-for-good-low-code-apps-local-governance': imageUrl('civic-tech'),
  'food-futures-hydroponic-farms-thrive-above-the-city': imageUrl('hydroponic-farm'),
  'future-of-cinema-immersive-storytelling-with-xr': imageUrl('xr-cinema'),
  'community-health-mobile-clinics-close-rural-care-gap': imageUrl('mobile-clinic'),
  'city-pulse-micro-mobility-cuts-commute-times': imageUrl('micro-mobility'),
  'design-forward-biophilic-offices-boost-wellness': imageUrl('office-design'),
  'startup-spotlight-agritech-drones-monitor-tea-estates': imageUrl('agritech-drone'),
  'voices-youth-activists-push-clean-air-policies': imageUrl('clean-air'),
  'local-legends-culinary-revival-heritage-towns': imageUrl('heritage-food'),
  'data-watch-cybersecurity-budgets-surge-smes': imageUrl('cybersecurity'),
  'wellness-beat-breathwork-retreats-gain-mainstream-appeal': imageUrl('wellness'),
  'education-lab-ai-tutors-personalize-rural-classrooms': imageUrl('ai-education'),
  'investor-brief-impact-funds-back-circular-fashion': imageUrl('circular-fashion'),
  'sports-edge-analytics-redefine-community-cricket': imageUrl('cricket'),
  'art-now-public-murals-spark-neighbourhood-renewal': imageUrl('public-art'),
  'policy-radar-water-resilience-bills-advance-parliament': imageUrl('water-policy'),
  'market-watch-rural-ecommerce-surges-after-logistics-upgrade': imageUrl('rural-commerce'),
  'green-homes-solar-coops-affordable-energy-apartments': imageUrl('solar-homes'),
  'human-stories-rebuilding-after-the-monsoon': imageUrl('monsoon-rebuild'),
  'opinion-building-ethical-guidelines-for-generative-ai': imageUrl('ai-ethics'),
};

async function updateCategory(id: string, name: string, categoryImageUrl: string) {
  await docClient.send(
    new UpdateCommand({
      TableName: CATEGORIES_TABLE,
      Key: { id },
      UpdateExpression: 'SET #name = :name, imageUrl = :imageUrl, updatedAt = :updatedAt',
      ExpressionAttributeNames: {
        '#name': 'name',
      },
      ExpressionAttributeValues: {
        ':name': name,
        ':imageUrl': categoryImageUrl,
        ':updatedAt': new Date().toISOString(),
      },
    })
  );
}

async function findArticleIdBySlug(slug: string): Promise<string | undefined> {
  const result = await docClient.send(
    new QueryCommand({
      TableName: ARTICLES_TABLE,
      IndexName: SLUG_GSI_NAME,
      KeyConditionExpression: 'slug = :slug',
      ExpressionAttributeValues: {
        ':slug': slug,
      },
      Limit: 1,
    })
  );

  return result.Items?.[0]?.id;
}

async function updateArticleImage(slug: string, coverImageUrl: string) {
  const id = await findArticleIdBySlug(slug);
  if (!id) {
    console.warn(`Skipping article "${slug}" (not found)`);
    return false;
  }

  await docClient.send(
    new UpdateCommand({
      TableName: ARTICLES_TABLE,
      Key: { id },
      UpdateExpression: 'SET coverImageUrl = :coverImageUrl, imageUrls = :imageUrls, updatedAt = :updatedAt',
      ExpressionAttributeValues: {
        ':coverImageUrl': coverImageUrl,
        ':imageUrls': [],
        ':updatedAt': new Date().toISOString(),
      },
    })
  );

  return true;
}

async function main() {
  console.log(`Refreshing Kural demo content in region "${REGION}"`);
  console.log(`Categories table: ${CATEGORIES_TABLE}`);
  console.log(`Articles table: ${ARTICLES_TABLE}`);

  for (const [id, name, categoryImageUrl] of categoryUpdates) {
    await updateCategory(id, name, categoryImageUrl);
    console.log(`Updated category ${id}: ${name}`);
  }

  let updatedArticles = 0;
  for (const [slug, coverImageUrl] of Object.entries(articleImageUpdates)) {
    const updated = await updateArticleImage(slug, coverImageUrl);
    if (updated) {
      updatedArticles += 1;
      console.log(`Updated article image: ${slug}`);
    }
  }

  console.log(`Updated ${categoryUpdates.length} categories and ${updatedArticles} article images.`);
}

main().catch((error) => {
  console.error('Failed to refresh Kural demo content:', error);
  process.exit(1);
});

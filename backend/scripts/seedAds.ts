import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, BatchWriteCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { v4 as uuidv4 } from 'uuid';

type ArticleStatus = 'Draft' | 'Pending Review' | 'Published' | 'Rejected';

interface SeedAdInput {
  title: string;
  slug: string;
  summary: string;
  content: string;
  coverImageUrl: string;
  authorId: string;
  categoryId: string;
  tags: string[];
}

interface AdItem extends SeedAdInput {
  id: string;
  status: ArticleStatus;
  publishedAt: string;
  isAdvertisement: true;
  isFeatured: false;
  videoUrl: null;
  imageUrls: string[];
  views: number;
  createdAt: string;
  updatedAt: string;
}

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
  process.env.ARTICLES_REGION ||
  process.env.AWS_REGION ||
  process.env.AWS_DEFAULT_REGION ||
  'ap-south-1';

const ARTICLES_TABLE =
  getArgValue(['--table', '-t']) || process.env.ARTICLES_TABLE || 'kural-media-articles-dev';
const SLUG_GSI_NAME = process.env.ARTICLES_SLUG_INDEX || 'slug-index';

// Existing category used for demo/sponsored content on the live site.
const DEFAULT_CATEGORY_ID = getArgValue(['--category', '-c']) || '255fa1b2-a427-4b7a-abf3-f11e39b5bff0'; // இலங்கை
const DEFAULT_AUTHOR_ID = getArgValue(['--author', '-a']) || '9ffb4580-7051-4f21-b059-88ff1b5c9883'; // ADMIN

const client = new DynamoDBClient({ region: REGION });
const docClient = DynamoDBDocumentClient.from(client);

const AD_SEEDS: SeedAdInput[] = [
  {
    title: 'சிறப்பு தள்ளுபடியில் தங்க நகைகள் - கார்த்திகா நகைமாளிகை',
    slug: 'ad-karthika-gold-jewellery-offer',
    summary: 'இந்த மாதம் மட்டும் 20% வரை தள்ளுபடியில் புதிய வடிவமைப்பு தங்க நகைகள். இன்றே எங்கள் காட்சியகத்திற்கு வருகை தாருங்கள்.',
    content: '<p>இந்த மாதம் மட்டும் 20% வரை தள்ளுபடியில் புதிய வடிவமைப்பு தங்க நகைகள். இன்றே எங்கள் காட்சியகத்திற்கு வருகை தாருங்கள்.</p>',
    coverImageUrl: 'https://picsum.photos/seed/kural-ad-jewellery/1400/400',
    authorId: DEFAULT_AUTHOR_ID,
    categoryId: DEFAULT_CATEGORY_ID,
    tags: ['விளம்பரம்', 'நகைகள்'],
  },
  {
    title: 'குடும்பத்திற்கான புதிய மொபைல் போன்கள் - டெக் ஜோன்',
    slug: 'ad-tech-zone-mobile-offer',
    summary: 'குறைந்த வட்டியில் தவணை முறையில் சிறந்த பிராண்ட் மொபைல் போன்கள். இலவச டெலிவரி இலங்கை முழுவதும்.',
    content: '<p>குறைந்த வட்டியில் தவணை முறையில் சிறந்த பிராண்ட் மொபைல் போன்கள். இலவச டெலிவரி இலங்கை முழுவதும்.</p>',
    coverImageUrl: 'https://picsum.photos/seed/kural-ad-mobile/1400/400',
    authorId: DEFAULT_AUTHOR_ID,
    categoryId: DEFAULT_CATEGORY_ID,
    tags: ['விளம்பரம்', 'மொபைல்'],
  },
  {
    title: 'சுவையான உணவகம் இப்போது யாழ்ப்பாணத்தில் - ருசி விருந்து',
    slug: 'ad-ruchi-virundhu-restaurant-opening',
    summary: 'பாரம்பரிய தமிழ் உணவு வகைகளுடன் புதிய கிளை திறப்பு. முதல் வாரம் அனைத்து உணவு வகைகளிலும் சிறப்பு தள்ளுபடி.',
    content: '<p>பாரம்பரிய தமிழ் உணவு வகைகளுடன் புதிய கிளை திறப்பு. முதல் வாரம் அனைத்து உணவு வகைகளிலும் சிறப்பு தள்ளுபடி.</p>',
    coverImageUrl: 'https://picsum.photos/seed/kural-ad-restaurant/1400/400',
    authorId: DEFAULT_AUTHOR_ID,
    categoryId: DEFAULT_CATEGORY_ID,
    tags: ['விளம்பரம்', 'உணவகம்'],
  },
];

const createAdItem = (input: SeedAdInput): AdItem => {
  const now = new Date().toISOString();
  return {
    ...input,
    id: `a_${uuidv4()}`,
    status: 'Published',
    publishedAt: now,
    isAdvertisement: true,
    isFeatured: false,
    videoUrl: null,
    imageUrls: [],
    views: 0,
    createdAt: now,
    updatedAt: now,
  };
};

async function slugExists(slug: string): Promise<boolean> {
  const command = new QueryCommand({
    TableName: ARTICLES_TABLE,
    IndexName: SLUG_GSI_NAME,
    KeyConditionExpression: 'slug = :slug',
    ExpressionAttributeValues: { ':slug': slug },
  });
  const result = await docClient.send(command);
  return Boolean(result.Items && result.Items.length > 0);
}

async function writeAds(items: AdItem[]): Promise<void> {
  const command = new BatchWriteCommand({
    RequestItems: {
      [ARTICLES_TABLE]: items.map((item) => ({ PutRequest: { Item: item } })),
    },
  });
  const response = await docClient.send(command);
  const unprocessed = response.UnprocessedItems?.[ARTICLES_TABLE];
  if (unprocessed && unprocessed.length > 0) {
    throw new Error(`Failed to process ${unprocessed.length} ad(s). Please retry the seed.`);
  }
}

async function seedAds() {
  try {
    console.log(`Seeding ads into table "${ARTICLES_TABLE}" in region "${REGION}"`);

    const newAds: AdItem[] = [];
    for (const seed of AD_SEEDS) {
      const exists = await slugExists(seed.slug);
      if (exists) {
        console.log(`Skipping "${seed.title}" (slug already exists)`);
        continue;
      }
      newAds.push(createAdItem(seed));
    }

    if (newAds.length === 0) {
      console.log('No new ads to insert.');
      return;
    }

    await writeAds(newAds);

    console.log(`Inserted ${newAds.length} ad(s):`);
    newAds.forEach((ad) => console.log(` - ${ad.title} (${ad.slug})`));
  } catch (error) {
    console.error('Error seeding ads:', error);
    process.exit(1);
  }
}

seedAds()
  .then(() => process.exit(0))
  .catch(() => process.exit(1));

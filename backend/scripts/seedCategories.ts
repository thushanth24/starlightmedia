import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, BatchWriteCommand, GetCommand } from '@aws-sdk/lib-dynamodb';

interface SeedCategory {
  id: string;
  name: string;
  slug: string;
  description?: string;
  imageUrl?: string;
}

interface CategoryItem extends SeedCategory {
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
  process.env.CATEGORIES_REGION ||
  process.env.AWS_REGION ||
  process.env.AWS_DEFAULT_REGION ||
  'ap-south-1';

const CATEGORIES_TABLE =
  getArgValue(['--table', '-t']) || process.env.CATEGORIES_TABLE || 'kural-media-categories-dev';

const client = new DynamoDBClient({ region: REGION });
const docClient = DynamoDBDocumentClient.from(client);

const CATEGORY_SEEDS: SeedCategory[] = [
  {
    id: 'c_demo_environment',
    name: 'Climate',
    slug: 'climate-environment',
    description: 'Stories about sustainability, conservation, and climate resilience.',
    imageUrl: 'https://picsum.photos/seed/kural-climate/1200/800',
  },
  {
    id: 'c_demo_culture',
    name: 'Culture',
    slug: 'culture-lifestyle',
    description: 'Arts, travel, food, and the people shaping everyday life.',
    imageUrl: 'https://picsum.photos/seed/kural-culture/1200/800',
  },
  {
    id: 'c_demo_technology',
    name: 'Tech',
    slug: 'technology-innovation',
    description: 'Coverage of startups, civic tech, AI, and cutting-edge research.',
    imageUrl: 'https://picsum.photos/seed/kural-tech/1200/800',
  },
  {
    id: 'c_demo_business',
    name: 'Business',
    slug: 'business-economy',
    description: 'Insights into markets, entrepreneurship, finance, and the future of work.',
    imageUrl: 'https://picsum.photos/seed/kural-business/1200/800',
  },
  {
    id: 'c_demo_creative',
    name: 'Creative',
    slug: 'creative-industries',
    description: 'Film, design, media, and the creators pushing boundaries.',
    imageUrl: 'https://picsum.photos/seed/kural-creative/1200/800',
  },
  {
    id: 'c_demo_health',
    name: 'Health',
    slug: 'health-wellness',
    description: 'Community health, wellbeing trends, and care innovations.',
    imageUrl: 'https://picsum.photos/seed/kural-health/1200/800',
  },
  {
    id: 'c_demo_transport',
    name: 'Transport',
    slug: 'mobility-transport',
    description: 'Urban planning, micro mobility, and the future of transport.',
    imageUrl: 'https://picsum.photos/seed/kural-transport/1200/800',
  },
  {
    id: 'c_demo_education',
    name: 'Education',
    slug: 'education-skills',
    description: 'Learning innovation, classrooms, and workforce development.',
    imageUrl: 'https://picsum.photos/seed/kural-education/1200/800',
  },
  {
    id: 'c_demo_features',
    name: 'Features',
    slug: 'features-human-stories',
    description: 'Long-form features, personal journeys, and community spotlights.',
    imageUrl: 'https://picsum.photos/seed/kural-features/1200/800',
  },
  {
    id: 'c_demo_opinion',
    name: 'Opinion',
    slug: 'opinion-analysis',
    description: 'Editorial perspectives, commentary, and expert debates.',
    imageUrl: 'https://picsum.photos/seed/kural-opinion/1200/800',
  },
  {
    id: 'c_demo_sport',
    name: 'Sports',
    slug: 'sports-performance',
    description: 'Grassroots athletics, training innovation, and sports business.',
    imageUrl: 'https://picsum.photos/seed/kural-sports/1200/800',
  },
];

const toCategoryItem = (seed: SeedCategory): CategoryItem => {
  const timestamp = new Date().toISOString();
  return {
    ...seed,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
};

async function categoryExists(id: string): Promise<boolean> {
  const command = new GetCommand({
    TableName: CATEGORIES_TABLE,
    Key: { id },
  });

  const result = await docClient.send(command);
  return Boolean(result.Item);
}

async function writeCategories(items: CategoryItem[]): Promise<void> {
  const chunks: CategoryItem[][] = [];
  for (let i = 0; i < items.length; i += 25) {
    chunks.push(items.slice(i, i + 25));
  }

  for (const chunk of chunks) {
    const command = new BatchWriteCommand({
      RequestItems: {
        [CATEGORIES_TABLE]: chunk.map((item) => ({
          PutRequest: { Item: item },
        })),
      },
    });

    const response = await docClient.send(command);
    const unprocessed = response.UnprocessedItems?.[CATEGORIES_TABLE];

    if (unprocessed && unprocessed.length > 0) {
      throw new Error(`Failed to process ${unprocessed.length} category item(s). Please retry the seed.`);
    }
  }
}

async function seedCategories() {
  try {
    console.log(`Seeding categories into table "${CATEGORIES_TABLE}" in region "${REGION}"`);

    const categoriesToInsert: CategoryItem[] = [];

    for (const seed of CATEGORY_SEEDS) {
      const exists = await categoryExists(seed.id);
      if (exists) {
        console.log(`Skipping "${seed.name}" (id already exists)`);
        continue;
      }
      categoriesToInsert.push(toCategoryItem(seed));
    }

    if (categoriesToInsert.length === 0) {
      console.log('No new categories to insert.');
      return;
    }

    await writeCategories(categoriesToInsert);

    console.log(`Inserted ${categoriesToInsert.length} categories:`);
    categoriesToInsert.forEach((category) => {
      console.log(` - ${category.name} (${category.slug})`);
    });
  } catch (error) {
    console.error('Error seeding categories:', error);
    process.exit(1);
  }
}

seedCategories()
  .then(() => process.exit(0))
  .catch(() => process.exit(1));




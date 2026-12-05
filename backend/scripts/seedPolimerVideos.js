const { randomUUID } = require('node:crypto');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const {
  BatchWriteCommand,
  QueryCommand,
  ScanCommand,
} = require('@aws-sdk/lib-dynamodb');
const { DynamoDBDocumentClient } = require('@aws-sdk/lib-dynamodb');

const args = process.argv.slice(2);

const getArgValue = (keys) => {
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
  getArgValue(['--articles-table', '--table', '-t']) ||
  process.env.ARTICLES_TABLE ||
  'kural-media-articles-dev';
const CATEGORIES_TABLE =
  getArgValue(['--categories-table']) ||
  process.env.CATEGORIES_TABLE ||
  'kural-media-categories-dev';
const USERS_TABLE =
  getArgValue(['--users-table']) ||
  process.env.USERS_TABLE ||
  'kural-media-users-dev';
const SLUG_GSI_NAME = process.env.ARTICLES_SLUG_INDEX || 'slug-index';

const client = new DynamoDBClient({ region: REGION });
const docClient = DynamoDBDocumentClient.from(client);

const FALLBACK_CATEGORY_IDS = [
  'c_demo_environment',
  'c_demo_culture',
  'c_demo_technology',
  'c_demo_business',
  'c_demo_creative',
  'c_demo_health',
  'c_demo_transport',
  'c_demo_education',
  'c_demo_features',
  'c_demo_opinion',
  'c_demo_sport',
];

const POLIMER_VIDEOS = [
  ['DsjdsIrvEwE', 'அய்யோ என்னாச்சு.. திருத்தேரோட்டத்தில் அதிர்ச்சி.. பரபரப்பு வீடியோ..'],
  ['uvPLtai2sjc', 'மகாபலிபுரத்தில் தரமான சம்பவம்.. 200 பஸ்ஸோடு, 10 ஆயிரம் பேர்.. குஷியில் CM விஜய்..'],
  ['0AecpKgVnx8', 'காதலிக்காக கம்பி எண்ணும் காதலன்.. சட்டையால் துப்பு துலங்கியது..பள்ளி மாணவிக்கு நேர்ந்த சோகம்..'],
  ['IVBGeFwZKf8', 'சர்ச்சைக்கு மத்தியில் அமைச்சர் சரத் எடுத்த முடிவு.. | Sarathkumar | Minister | TVK'],
  ['_uoKotkInXQ', 'தீயது.. தீயது.. தீயது.. தீயோடு சேர்ந்து கருகட்டும்..'],
  ['W5hzpUA8H54', 'பேரவை படிக்கட்டில் அமர்ந்து தர்ணா போராட்டத்தில் MLA.. பரபரப்பு காட்சிகள்..'],
  ['-30mMVPlpCE', '”காப்பாத்துங்க.. காப்பாத்துங்க..” அலறிய கோவில் அர்ச்சகர்.. திக்.. திக்.. காட்சிகள்..'],
  ['tya7mun2ph4', '”மற்ற கட்சி போல் சங்கடப்படுவதில்லை..” காங்கிரஸ் எம்.பி ஜோதிமணி'],
  ['5JIYfh8tnkc', 'ரூ. 35 கோடி பேரம்.. மூளையாக செயல்பட்ட செந்தில் பாலாஜி ஆதரவாளர்கள்.. தோண்ட தோண்ட அதிர்ச்சி தகவல்..'],
  ['KEcK9j6Byts', '”த.வெ.க கூட்டணி - NATURAL ALLIANCE..” அமைச்சர் நிர்மல்குமார் பளீச்..'],
  ['zBxkSJHiQ1E', 'உறுதியாக முடிவை சொல்லி விட்டு கிளம்பிய CM விஜய்..'],
  ['8SgRcZvtCxY', '"நண்பர்.... அன்பான ஒரு வேண்டுகோள்..." ராகுல் காந்திக்கு அன்புமணி கோரிக்கை..'],
  ['gSkmbH9cSiE', 'கையை உயர்த்தி பலத்தை காட்டிய தவெக தோழமை கட்சியினர்..'],
  ['KEYhT2SD4v0', 'தோழமை கட்சிகள் ஆலோசனை கூட்டத்தில் CM விஜய் என்ன சொன்னார்..? அமைச்சர் ஷாஜகான் சொன்ன பதில்'],
  ['PvU0sY16-0Q', 'CM விஜய்யை சந்தித்த பின் ஜவுளி ஏற்றுமதியாளர்கள் & உற்பத்தியாளர்கள் பேட்டி..'],
  ['xRMGmBwafAk', '”இதுவே முதல் முறை.. CM விஜய் அதை அறிவிப்பார்..” அமைச்சர் CTR நிர்மல்..'],
  ['NrgQU-tjiPA', '”தண்ணீக்கு வெளியே நீ கிங்.. தண்ணீக்குள்ளே நான் கிங்..” நீர் நாய்களை பாதுகாக்க கோரிக்கை..'],
  ['fotChlLgiXk', 'கூட்டணிக்கு என்ன பெயர்?.. CM விஜய் என்ன சொன்னார்? மாணிக்கம் தாகூர் விளக்கம்'],
  ['mu-5tAFuiFc', '6 மாதம் கூட த.வெ.க ஆட்சி தொடராதா? மு.க.ஸ்டாலினுக்கு துரை வைகோ பதிலடி..'],
  ['lL2PYnsQAVo', '"மேகதாது அருகே அணை கட்டுனா...” இதுல ஈகோ பார்க்காதீங்க.. அன்புமணி பகீர் பேட்டி..'],
];

const slugForVideo = (videoId) => `polimer-news-${videoId.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
const thumbnailForVideo = (videoId) => `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
const watchUrlForVideo = (videoId) => `https://www.youtube.com/watch?v=${videoId}`;

async function slugExists(slug) {
  const result = await docClient.send(
    new QueryCommand({
      TableName: ARTICLES_TABLE,
      IndexName: SLUG_GSI_NAME,
      KeyConditionExpression: 'slug = :slug',
      ExpressionAttributeValues: { ':slug': slug },
      Limit: 1,
    })
  );

  return Boolean(result.Items && result.Items.length > 0);
}

async function getCategoryIds() {
  try {
    const result = await docClient.send(
      new ScanCommand({
        TableName: CATEGORIES_TABLE,
        ProjectionExpression: 'id',
      })
    );
    const ids = (result.Items || []).map((item) => item.id).filter(Boolean);
    return ids.length ? ids : FALLBACK_CATEGORY_IDS;
  } catch (error) {
    console.warn(`Could not scan categories table "${CATEGORIES_TABLE}", using fallback IDs.`);
    return FALLBACK_CATEGORY_IDS;
  }
}

async function getAuthorId() {
  if (process.env.POLIMER_AUTHOR_ID) return process.env.POLIMER_AUTHOR_ID;

  try {
    const result = await docClient.send(
      new ScanCommand({
        TableName: USERS_TABLE,
        ProjectionExpression: 'id, #role',
        ExpressionAttributeNames: { '#role': 'role' },
      })
    );

    const users = result.Items || [];
    const preferred = users.find((user) => ['EDITOR', 'ADMIN', 'AUTHOR'].includes(user.role));
    return preferred?.id || users[0]?.id || 'u_demo_editor';
  } catch (error) {
    console.warn(`Could not scan users table "${USERS_TABLE}", using fallback author id.`);
    return 'u_demo_editor';
  }
}

function buildArticle(video, index, categoryIds, authorId) {
  const [videoId, title] = video;
  const now = Date.now();
  const timestamp = new Date(now - index * 60 * 60 * 1000).toISOString();
  const categoryId = categoryIds[(index * 7 + 3) % categoryIds.length];

  return {
    id: `a_${randomUUID()}`,
    title,
    slug: slugForVideo(videoId),
    summary: `Polimer News video report: ${title}`,
    content: '',
    coverImageUrl: thumbnailForVideo(videoId),
    imageUrls: [],
    authorId,
    categoryId,
    tags: ['Polimer News', 'Tamil News', 'Video'],
    status: 'Published',
    publishedAt: timestamp,
    views: 0,
    comments: [],
    videoUrl: watchUrlForVideo(videoId),
    isAdvertisement: false,
    isFeatured: index < 3,
    rejectionReason: null,
    gsiAll: 'ARTICLE',
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

async function writeArticles(items) {
  for (let i = 0; i < items.length; i += 25) {
    const chunk = items.slice(i, i + 25);
    const response = await docClient.send(
      new BatchWriteCommand({
        RequestItems: {
          [ARTICLES_TABLE]: chunk.map((item) => ({
            PutRequest: { Item: item },
          })),
        },
      })
    );

    const unprocessed = response.UnprocessedItems?.[ARTICLES_TABLE];
    if (unprocessed && unprocessed.length > 0) {
      throw new Error(`Failed to process ${unprocessed.length} article(s). Please retry.`);
    }
  }
}

async function main() {
  console.log(`Seeding Polimer video articles into "${ARTICLES_TABLE}" in region "${REGION}"`);

  const [categoryIds, authorId] = await Promise.all([getCategoryIds(), getAuthorId()]);
  console.log(`Using ${categoryIds.length} category IDs and author "${authorId}"`);

  const articles = [];
  for (let index = 0; index < POLIMER_VIDEOS.length; index += 1) {
    const video = POLIMER_VIDEOS[index];
    const slug = slugForVideo(video[0]);
    if (await slugExists(slug)) {
      console.log(`Skipping "${video[1]}" (${slug} already exists)`);
      continue;
    }
    articles.push(buildArticle(video, index, categoryIds, authorId));
  }

  if (!articles.length) {
    console.log('No new Polimer video articles to insert.');
    return;
  }

  await writeArticles(articles);
  console.log(`Inserted ${articles.length} Polimer video article(s):`);
  articles.forEach((article) => {
    console.log(` - ${article.title} (${article.categoryId})`);
  });
}

main().catch((error) => {
  console.error('Failed to seed Polimer video articles:', error);
  process.exit(1);
});

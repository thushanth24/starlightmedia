export default async (request, context) => {
  const ua = request.headers.get('user-agent') || '';
  const isBot = /(facebookexternalhit|facebot|twitterbot|linkedinbot|slackbot|whatsapp|bot)/i.test(ua);
  if (!isBot) return context.next();

  const url = new URL(request.url);
  const slugMatch = url.pathname.match(/^\/article\/(.+)/);
  if (!slugMatch || !slugMatch[1]) return context.next();

  const slug = decodeURIComponent(slugMatch[1]).replace(/\/+$/, '');
  const apiBase = Deno.env.get('KURAL_API_BASE_URL') || 'https://qnd5xgmnh4.execute-api.ap-south-1.amazonaws.com';
  const apiUrl = `${apiBase.replace(/\/+$/, '')}/share/article/${slug}`;

  try {
    // Forward the crawler's UA so the API renders the bot variant
    // (full article body + JSON-LD) instead of the human redirect stub.
    const response = await fetch(apiUrl, { headers: { 'user-agent': ua } });
    if (!response.ok) return context.next();

    const html = await response.text();
    return new Response(html, {
      status: response.status,
      headers: {
        'Content-Type': 'text/html; charset=UTF-8',
      },
    });
  } catch (error) {
    console.error('Edge prerender failed', error);
    return context.next();
  }
};


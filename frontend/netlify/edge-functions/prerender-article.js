export default async (request, context) => {
  const ua = request.headers.get('user-agent') || '';
  const isBot = /(facebookexternalhit|facebot|twitterbot|linkedinbot|slackbot|whatsapp|bot)/i.test(ua);
  if (!isBot) return context.next();

  const url = new URL(request.url);
  const slugMatch = url.pathname.match(/^\/(?:share\/)?article\/([^/]+)\/?$/);
  if (!slugMatch) return context.next();

  const slug = slugMatch[1];
  const apiUrl = new URL(`/api/share/article/${slug}`, url);
  const articleUrl = new URL(`/article/${slug}`, url);

  try {
    // Forward the crawler's UA so the API renders the bot variant
    // (full article body + JSON-LD) instead of the human redirect stub.
    const response = await fetch(apiUrl, { headers: { 'user-agent': ua } });
    if (!response.ok) return context.next();

    const html = (await response.text())
      .replace(/(<link rel="canonical" href=")[^"]+/, `$1${articleUrl.href}`)
      .replace(/(<meta property="og:url" content=")[^"]+/, `$1${articleUrl.href}`);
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


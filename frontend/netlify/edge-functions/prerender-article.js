export default async (request, context) => {
  const ua = request.headers.get('user-agent') || '';
  const isBot = /(facebookexternalhit|facebot|twitterbot|linkedinbot|slackbot|whatsapp|bot|crawler|spider)/i.test(ua);

  const url = new URL(request.url);
  const slugMatch = url.pathname.match(/^\/(?:share\/)?article\/([^/]+)\/?$/);
  if (!slugMatch) return context.next();

  const slug = slugMatch[1];
  const apiPath = isBot ? '/api/share/article/' : '/api/articles/slug/';
  const apiUrl = new URL(apiPath + slug, url);

  try {
    // Forward the crawler's UA so the API renders the bot variant
    // (full article body + JSON-LD) instead of the human redirect stub.
    const response = await fetch(apiUrl, { headers: { 'user-agent': ua } });
    if (response.status === 404) {
      await response.body?.cancel();
      return new Response(
        '<!doctype html><html lang="en"><meta charset="utf-8"><title>Article not found | Star Light Lanka Media</title><h1>Article not found</h1><p><a href="/">Back to homepage</a></p></html>',
        { status: 404, headers: { 'Content-Type': 'text/html; charset=UTF-8', 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' } },
      );
    }
    if (isBot && response.ok) return response;
    await response.body?.cancel();
    return context.next();
  } catch (error) {
    console.error('Edge prerender failed', error);
    return context.next();
  }
};


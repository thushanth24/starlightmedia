import { useEffect } from 'react';

export const SITE_ORIGIN = ['starlightmediasl.netlify.app', 'www.starlightlankamedia.lk'].includes(window.location.hostname)
  ? 'https://starlightlankamedia.lk'
  : window.location.origin;
export const SITE_NAME = 'Star Light Lanka Media';
export const DEFAULT_DESCRIPTION =
  'Star Light Lanka Media brings breaking Tamil news, politics, business, sports, and culture from Sri Lanka and around the world.';
export const DEFAULT_IMAGE = `${SITE_ORIGIN}/logo.jpg`;

export interface PageMeta {
  /** Page title; the " | Star Light Lanka Media" suffix is appended automatically. */
  title?: string;
  /** Exact document title, no suffix appended. Wins over `title`. */
  fullTitle?: string;
  description?: string;
  /** Canonical path, e.g. "/about". Ignored if `canonicalUrl` is set. */
  path?: string;
  /** Absolute canonical URL override. */
  canonicalUrl?: string;
  image?: string;
  type?: 'website' | 'article';
  noindex?: boolean;
  /** One or more JSON-LD objects rendered as application/ld+json scripts. */
  jsonLd?: object | object[];
  /** Extra meta tags, e.g. article:published_time. */
  extraMeta?: Array<{ attr: 'name' | 'property'; key: string; content: string }>;
}

/**
 * Client-side head manager for the SPA. Sets title, description, canonical,
 * robots, Open Graph / Twitter tags, and JSON-LD for the current route, and
 * restores the previous values when the page unmounts.
 */
export const usePageMeta = (meta: PageMeta): void => {
  // Serialize so effect re-runs only when meta actually changes.
  const metaKey = JSON.stringify(meta);

  useEffect(() => {
    if (typeof document === 'undefined') return;

    const m: PageMeta = JSON.parse(metaKey);
    const cleanups: Array<() => void> = [];

    const prevTitle = document.title;
    const docTitle = m.fullTitle || (m.title ? `${m.title} | ${SITE_NAME}` : SITE_NAME);
    document.title = docTitle;
    cleanups.push(() => { document.title = prevTitle; });

    const upsertMeta = (attr: 'name' | 'property', key: string, content?: string | null) => {
      if (!content) return;
      let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
      const created = !el;
      const prev = el?.getAttribute('content') ?? null;
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
      cleanups.push(() => {
        if (!el) return;
        if (created) el.remove();
        else if (prev !== null) el.setAttribute('content', prev);
      });
    };

    const canonicalUrl =
      m.canonicalUrl || (m.path ? `${SITE_ORIGIN}${m.path}` : undefined);

    if (canonicalUrl) {
      let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
      const created = !link;
      const prevHref = link?.getAttribute('href') ?? null;
      if (!link) {
        link = document.createElement('link');
        link.setAttribute('rel', 'canonical');
        document.head.appendChild(link);
      }
      link.setAttribute('href', canonicalUrl);
      cleanups.push(() => {
        if (!link) return;
        if (created) link.remove();
        else if (prevHref !== null) link.setAttribute('href', prevHref);
      });
    }

    const description = m.description || DEFAULT_DESCRIPTION;
    const image = m.image || DEFAULT_IMAGE;
    const ogTitle = m.fullTitle || m.title || SITE_NAME;

    upsertMeta('name', 'description', description);
    if (m.noindex) upsertMeta('name', 'robots', 'noindex, follow');
    upsertMeta('property', 'og:type', m.type || 'website');
    upsertMeta('property', 'og:site_name', SITE_NAME);
    upsertMeta('property', 'og:locale', 'ta_LK');
    upsertMeta('property', 'og:title', ogTitle);
    upsertMeta('property', 'og:description', description);
    if (canonicalUrl) upsertMeta('property', 'og:url', canonicalUrl);
    upsertMeta('property', 'og:image', image);
    upsertMeta('name', 'twitter:card', image === DEFAULT_IMAGE ? 'summary' : 'summary_large_image');
    upsertMeta('name', 'twitter:title', ogTitle);
    upsertMeta('name', 'twitter:description', description);
    upsertMeta('name', 'twitter:image', image);

    // Always append (not upsert) so repeated keys like article:tag can coexist.
    (m.extraMeta || []).forEach(({ attr, key, content }) => {
      if (!content) return;
      const el = document.createElement('meta');
      el.setAttribute(attr, key);
      el.setAttribute('content', content);
      document.head.appendChild(el);
      cleanups.push(() => el.remove());
    });

    if (m.jsonLd) {
      const blocks = Array.isArray(m.jsonLd) ? m.jsonLd : [m.jsonLd];
      blocks.forEach(block => {
        const script = document.createElement('script');
        script.type = 'application/ld+json';
        script.setAttribute('data-page-meta', 'true');
        script.text = JSON.stringify(block).replace(/</g, '\\u003c');
        document.head.appendChild(script);
        cleanups.push(() => script.remove());
      });
    }

    return () => { cleanups.reverse().forEach(fn => fn()); };
  }, [metaKey]);
};

export default usePageMeta;

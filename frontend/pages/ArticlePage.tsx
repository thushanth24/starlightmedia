import React, { useState, useEffect, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import { fetchArticleBySlug, fetchArticles, fetchUser, fetchCategories, postComment } from '../services/api';
import { Article, User, Category } from '../types';
import { ArticleStatus } from '../types';
import { Calendar, User as UserIcon, MessageSquare, Tag, Facebook, Twitter, Linkedin, Share2, Play } from 'lucide-react';
import { formatArticleDate } from '../lib/articleDate';
import { getImageUrl } from '../utils/imageUrl';
import { getYouTubeEmbedUrl, getYouTubeThumbnailUrl } from '../utils/youtube';
import { usePageMeta, SITE_ORIGIN, SITE_NAME } from '../hooks/usePageMeta';

const CRIMSON    = '#D50920';
const CRIMSON_DK = '#AD071A';
const PAPER      = '#F4F8FA';
const DARK       = '#111111';
const BORDER     = '#e5e7eb';

const extractGalleryFromContent = (html: string) => {
  if (!html) return { urls: [] as string[], sanitizedHtml: '' };
  if (typeof DOMParser === 'undefined') return { urls: [] as string[], sanitizedHtml: html };
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const inlineGalleries = Array.from(doc.querySelectorAll('[data-inline-gallery]'));
    const urls: string[] = [];
    inlineGalleries.forEach(node => {
      Array.from(node.querySelectorAll('[data-gallery-url]')).forEach(urlNode => {
        const url = urlNode.getAttribute('data-gallery-url')?.trim();
        if (url) urls.push(url);
      });
      node.remove();
    });
    return { urls, sanitizedHtml: doc.body.innerHTML };
  } catch {
    return { urls: [] as string[], sanitizedHtml: html };
  }
};

const ArticlePage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const [article, setArticle]         = useState<Article | null | undefined>(undefined);
  const [author, setAuthor]           = useState<User | undefined>(undefined);
  const [category, setCategory]       = useState<Category | undefined>(undefined);
  const [relatedArticles, setRelated] = useState<Article[]>([]);
  const [loading, setLoading]         = useState(true);
  const [commentText, setCommentText] = useState('');
  const [submitting, setSubmitting]   = useState(false);
  const [commentMsg, setCommentMsg]   = useState('');
  const BASE_TITLE = 'Star Light Lanka Media';

  useEffect(() => {
    if (!slug) { setArticle(null); setLoading(false); return; }
    let alive = true;
    const load = async () => {
      try {
        setLoading(true);
        const data = await fetchArticleBySlug(slug);
        if (!data || data.status !== ArticleStatus.PUBLISHED) { if (alive) setArticle(null); return; }
        if (alive) setArticle(data);
        const [authorRes, catsRes, relRes] = await Promise.allSettled([
          fetchUser(data.authorId, { skipErrorLog: true }),
          fetchCategories(),
          fetchArticles({ categoryId: data.categoryId, limit: 4 }),
        ]);
        if (!alive) return;
        if (authorRes.status === 'fulfilled') setAuthor(authorRes.value);
        if (catsRes.status === 'fulfilled')   setCategory(catsRes.value.find((c: any) => c.id === data.categoryId));
        if (relRes.status === 'fulfilled')    setRelated(relRes.value.filter((a: any) => a.id !== data.id).slice(0, 3));
      } catch (e) { console.error(e); if (alive) setArticle(null); }
      finally { if (alive) setLoading(false); }
    };
    load();
    return () => { alive = false; };
  }, [slug]);

  const articleContent   = article?.content ?? '';
  const articleImageUrls = Array.isArray(article?.imageUrls) ? article!.imageUrls : [];

  const { urls: metaGalleryUrls, sanitizedHtml } = useMemo(
    () => extractGalleryFromContent(articleContent),
    [articleContent]
  );

  const galleryImages = useMemo(() => {
    const combined = [...articleImageUrls, ...metaGalleryUrls];
    return Array.from(new Set(
      combined.map(u => (typeof u === 'string' ? u.trim() : '')).filter(Boolean)
    ));
  }, [articleImageUrls, metaGalleryUrls]);

  const videoEmbedUrl  = getYouTubeEmbedUrl(article?.videoUrl);
  const videoThumbnail = getYouTubeThumbnailUrl(article?.videoUrl);
  const shareImage     = videoThumbnail || getImageUrl(article?.coverImageUrl || galleryImages[0] || '');
  const canonicalUrl   = article ? `${SITE_ORIGIN}/article/${article.slug}` : `${SITE_ORIGIN}/`;
  const metaDescription = article?.summary || article?.title || 'Latest stories from Star Light Lanka Media.';
  const showSkeleton   = loading && !article;

  const publishedTime = article?.publishedAt || article?.createdAt || '';
  const modifiedTime  = article?.updatedAt || publishedTime;

  const articleJsonLd = useMemo(() => {
    if (!article) return undefined;
    return {
      '@context': 'https://schema.org',
      '@type': 'NewsArticle',
      mainEntityOfPage: { '@type': 'WebPage', '@id': canonicalUrl },
      headline: article.title.slice(0, 110),
      description: metaDescription,
      ...(shareImage ? { image: [shareImage] } : {}),
      datePublished: publishedTime,
      dateModified: modifiedTime,
      inLanguage: 'ta',
      ...(author?.name ? { author: [{ '@type': 'Person', name: author.name, url: `${SITE_ORIGIN}/author/${author.id}` }] } : {}),
      publisher: {
        '@type': 'Organization',
        name: SITE_NAME,
        url: SITE_ORIGIN,
        logo: { '@type': 'ImageObject', url: `${SITE_ORIGIN}/logo.jpg` },
      },
      ...(article.tags?.length ? { keywords: article.tags.join(', ') } : {}),
      ...(category?.name ? { articleSection: category.name } : {}),
    };
  }, [article, author, category, canonicalUrl, metaDescription, shareImage, publishedTime, modifiedTime]);

  usePageMeta({
    ...(article
      ? {
          title: article.title,
          description: metaDescription,
          canonicalUrl,
          image: shareImage || undefined,
          type: 'article' as const,
          jsonLd: articleJsonLd,
          extraMeta: [
            ...(publishedTime ? [{ attr: 'property' as const, key: 'article:published_time', content: publishedTime }] : []),
            ...(modifiedTime ? [{ attr: 'property' as const, key: 'article:modified_time', content: modifiedTime }] : []),
            ...(category?.name ? [{ attr: 'property' as const, key: 'article:section', content: category.name }] : []),
            ...(article.tags || []).map(tag => ({ attr: 'property' as const, key: 'article:tag', content: tag })),
          ],
        }
      : { fullTitle: BASE_TITLE, ...(article === null && !loading ? { noindex: true } : {}) }),
  });

  const handleComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || !article) return;
    setSubmitting(true); setCommentMsg('');
    try {
      await postComment(article.id, commentText);
      setCommentText('');
      setCommentMsg('Your comment has been submitted for review. Thank you!');
    } catch {
      setCommentMsg('Failed to post comment. Please try again.');
    } finally { setSubmitting(false); }
  };

  if (showSkeleton) {
    return (
      <div style={{ backgroundColor: PAPER }} className="py-8 overflow-x-hidden">
        <div className="container mx-auto px-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <article className="lg:col-span-8 bg-white animate-pulse" style={{ padding: '2.5rem', borderTop: `3px solid #e5e7eb` }}>
              <div className="space-y-5">
                <div className="h-5 w-24 rounded" style={{ backgroundColor: '#e5e7eb' }} />
                <div className="h-9 w-5/6 rounded" style={{ backgroundColor: '#e5e7eb' }} />
                <div className="flex gap-5 py-4" style={{ borderTop: `1px solid ${BORDER}`, borderBottom: `1px solid ${BORDER}` }}>
                  <div className="h-4 w-32 rounded" style={{ backgroundColor: '#e5e7eb' }} />
                  <div className="h-4 w-28 rounded" style={{ backgroundColor: '#e5e7eb' }} />
                </div>
                <div className="h-16 rounded" style={{ backgroundColor: '#e5e7eb' }} />
                <div className="space-y-3">
                  {[100, 90, 83, 95, 72].map((w, i) => (
                    <div key={i} className="h-4 rounded" style={{ backgroundColor: '#e5e7eb', width: `${w}%` }} />
                  ))}
                </div>
              </div>
            </article>
            <aside className="lg:col-span-4 space-y-6">
              <div className="bg-white animate-pulse" style={{ padding: '1.5rem', borderTop: `3px solid #e5e7eb` }}>
                <div className="flex items-center gap-3">
                  <div className="rounded-full shrink-0" style={{ width: '56px', height: '56px', backgroundColor: '#e5e7eb' }} />
                  <div className="space-y-2 flex-1">
                    <div className="h-4 w-32 rounded" style={{ backgroundColor: '#e5e7eb' }} />
                    <div className="h-3 w-20 rounded" style={{ backgroundColor: '#e5e7eb' }} />
                  </div>
                </div>
              </div>
              <div className="bg-white animate-pulse" style={{ padding: '1.5rem', borderTop: `3px solid #e5e7eb` }}>
                <div className="h-3 w-28 rounded mb-5" style={{ backgroundColor: '#e5e7eb' }} />
                {[0, 1, 2].map(i => (
                  <div key={i} className="flex gap-3 py-3" style={{ borderBottom: i < 2 ? `1px solid ${BORDER}` : 'none' }}>
                    <div style={{ width: '72px', height: '58px', backgroundColor: '#e5e7eb', flexShrink: 0 }} />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-5/6 rounded" style={{ backgroundColor: '#e5e7eb' }} />
                      <div className="h-3 w-4/6 rounded" style={{ backgroundColor: '#e5e7eb' }} />
                    </div>
                  </div>
                ))}
              </div>
            </aside>
          </div>
        </div>
      </div>
    );
  }

  if (!article) {
    if (loading) return null;
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: PAPER }}>
        <div className="text-center px-6 py-16 max-w-sm">
          <p className="font-black text-gray-200 mb-4" style={{ fontSize: '5rem', lineHeight: 1 }}>404</p>
          <h1 className="font-editorial font-bold text-gray-900 mb-3 text-2xl">Article not found</h1>
          <p className="text-sm text-gray-500 mb-8 leading-relaxed">
            This article may have been removed or the link might be incorrect.
          </p>
          <Link to="/" className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
                style={{ backgroundColor: CRIMSON }}>
            ← Back to Home
          </Link>
        </div>
      </div>
    );
  }

  const approvedComments = article.comments.filter(c => c.status === 'APPROVED');
  const encodedUrl   = encodeURIComponent(`${SITE_ORIGIN}/article/${article.slug}`);
  const encodedTitle = encodeURIComponent(article.title);
  const encodedSumm  = encodeURIComponent(article.summary ?? '');

  const shareLinks = {
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    twitter:  `https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodedTitle}`,
    linkedin: `https://www.linkedin.com/shareArticle?mini=true&url=${encodedUrl}&title=${encodedTitle}&summary=${encodedSumm}`,
    whatsapp: `https://api.whatsapp.com/send?text=${encodedTitle}%20${encodedUrl}`,
  };

  const publishedDate = formatArticleDate(article, { dateStyle: 'long' });

  return (
    <div style={{ backgroundColor: PAPER }} className="overflow-x-hidden">

      <div className="container mx-auto px-4 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">

          {/* ── Main article ── */}
          <article className="lg:col-span-8 bg-white" style={{ padding: '2.5rem 2.5rem 3rem', borderTop: `3px solid ${CRIMSON}` }}>

            {/* Category badge */}
            {category && (
              <Link
                to={`/category/${category.slug}`}
                className="inline-block text-white font-black uppercase transition-opacity hover:opacity-80"
                style={{ backgroundColor: CRIMSON, padding: '3px 10px', fontSize: '10px', letterSpacing: '0.15em', marginBottom: '1.25rem' }}
              >
                {category.name}
              </Link>
            )}

            {/* Headline */}
            <h1
              className="font-editorial font-bold text-gray-950 leading-tight mb-5"
              style={{ fontSize: 'clamp(1.5rem, 3vw, 2.25rem)' }}
            >
              {article.title}
            </h1>

            {/* Byline / metadata */}
            <div
              className="flex flex-wrap items-center gap-x-5 gap-y-2 py-4 mb-6"
              style={{ borderTop: `1px solid ${BORDER}`, borderBottom: `1px solid ${BORDER}` }}
            >
              {author && (
                <Link
                  to={`/author/${author.id}`}
                  className="flex items-center gap-2 font-semibold text-gray-700 transition-colors hover:text-crimson"
                  style={{ fontSize: '13px' }}
                >
                  {author.avatarUrl ? (
                    <img
                      src={getImageUrl(author.avatarUrl)}
                      alt={author.name}
                      className="rounded-full object-cover shrink-0"
                      style={{ width: '26px', height: '26px' }}
                    />
                  ) : <UserIcon size={15} className="text-gray-400" />}
                  <span>
                    <span className="font-normal text-gray-400">By </span>
                    {author.name}
                  </span>
                </Link>
              )}
              {publishedDate && (
                <span className="flex items-center gap-1.5 text-gray-400" style={{ fontSize: '12px' }}>
                  <Calendar size={12} />{publishedDate}
                </span>
              )}
              <span className="flex items-center gap-1.5 text-gray-400" style={{ fontSize: '12px' }}>
                <MessageSquare size={12} />
                {approvedComments.length} Comment{approvedComments.length !== 1 ? 's' : ''}
              </span>
            </div>

            {/* Lead / summary — pull-quote style */}
            {article.summary && (
              <p
                className="font-editorial italic text-gray-600 mb-8 leading-relaxed"
                style={{ fontSize: '1.1rem', borderLeft: `3px solid ${CRIMSON}`, paddingLeft: '1.25rem' }}
              >
                {article.summary}
              </p>
            )}

            {/* Cover image — matches the width of the article body */}
            {videoEmbedUrl ? (
              <div className="mb-8 w-full overflow-hidden bg-black" style={{ aspectRatio: '16/9' }}>
                <iframe
                  src={videoEmbedUrl}
                  title={article.title}
                  frameBorder="0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  className="h-full w-full"
                />
              </div>
            ) : article.coverImageUrl?.trim() ? (
              <div className="mb-8 w-full overflow-hidden" style={{ maxHeight: '500px' }}>
                <img
                  src={getImageUrl(article.coverImageUrl)}
                  alt={article.title}
                  className="w-full object-cover block"
                  style={{ maxHeight: '500px' }}
                />
              </div>
            ) : (
              <div
                className="mb-8 w-full flex items-center justify-center text-gray-300 text-sm"
                style={{ aspectRatio: '16/9', maxHeight: '360px', backgroundColor: '#f3f4f6' }}
              >
                No image
              </div>
            )}

            {/* Article body */}
            <style>{`.article-content [data-inline-gallery]{display:none!important}`}</style>
            <div className="article-content" dangerouslySetInnerHTML={{ __html: sanitizedHtml }} />

            {/* Gallery */}
            {galleryImages.length > 0 && (
              <div className="mt-10 pt-8" style={{ borderTop: `1px solid ${BORDER}` }}>
                <h3
                  className="font-editorial font-bold text-gray-900 mb-5"
                  style={{ fontSize: '1.15rem', borderLeft: `3px solid ${CRIMSON}`, paddingLeft: '1rem' }}
                >
                  Gallery
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {galleryImages.map((url, i) => (
                    <figure key={`${url}-${i}`} className="overflow-hidden m-0" style={{ backgroundColor: '#f3f4f6' }}>
                      <img
                        src={getImageUrl(url)}
                        alt={`${article.title} — photo ${i + 1}`}
                        className="w-full object-cover transition-transform duration-300 hover:scale-105 block"
                        style={{ height: '200px' }}
                        loading="lazy"
                      />
                    </figure>
                  ))}
                </div>
              </div>
            )}

            {/* Tags */}
            {article.tags.length > 0 && (
              <div className="mt-8 pt-6 flex flex-wrap gap-2" style={{ borderTop: `1px solid ${BORDER}` }}>
                {article.tags.map(tag => (
                  <Link
                    key={tag}
                    to={`/search?q=${encodeURIComponent(tag)}`}
                    className="flex items-center gap-1.5 text-gray-500 transition-colors hover:text-crimson hover:border-crimson"
                    style={{
                      fontSize: '10px', fontWeight: 700, letterSpacing: '0.1em',
                      textTransform: 'uppercase', border: `1px solid ${BORDER}`, padding: '4px 10px',
                    }}
                  >
                    <Tag size={10} />{tag}
                  </Link>
                ))}
              </div>
            )}

            {/* Social share */}
            <div className="mt-8 pt-6" style={{ borderTop: `1px solid ${BORDER}` }}>
              <div className="flex flex-wrap items-center gap-3">
                <span
                  className="font-black uppercase text-gray-400 flex items-center gap-1.5 shrink-0"
                  style={{ fontSize: '10px', letterSpacing: '0.15em' }}
                >
                  <Share2 size={11} />Share
                </span>
                {[
                  { href: shareLinks.facebook, label: 'Facebook', bg: '#1877F2', Icon: Facebook },
                  { href: shareLinks.twitter,  label: 'Twitter',  bg: DARK,      Icon: Twitter  },
                  { href: shareLinks.linkedin, label: 'LinkedIn', bg: '#0A66C2', Icon: Linkedin },
                ].map(({ href, label, bg, Icon }) => (
                  <a
                    key={label}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 text-white font-semibold transition-opacity hover:opacity-80"
                    style={{ backgroundColor: bg, padding: '7px 14px', fontSize: '12px' }}
                  >
                    <Icon size={13} />{label}
                  </a>
                ))}
                <a
                  href={shareLinks.whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 text-white font-semibold transition-opacity hover:opacity-80"
                  style={{ backgroundColor: '#25D366', padding: '7px 14px', fontSize: '12px' }}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" /></svg>
                  WhatsApp
                </a>
              </div>
            </div>

            {/* Comments */}
            <div className="mt-12 pt-8" style={{ borderTop: `2px solid ${BORDER}` }}>
              <h3
                className="font-editorial font-bold text-gray-900 mb-8"
                style={{ fontSize: '1.25rem', borderLeft: `3px solid ${CRIMSON}`, paddingLeft: '1rem' }}
              >
                {approvedComments.length} {approvedComments.length === 1 ? 'Comment' : 'Comments'}
              </h3>

              <div className="mb-10">
                {approvedComments.length === 0 ? (
                  <p className="text-sm text-gray-400 pb-6" style={{ borderBottom: `1px solid ${BORDER}` }}>
                    No comments yet. Be the first to share your thoughts.
                  </p>
                ) : (
                  approvedComments.map(comment => (
                    <div
                      key={comment.id}
                      className="flex gap-4 py-5"
                      style={{ borderBottom: `1px solid ${BORDER}` }}
                    >
                      <img
                        src={getImageUrl(comment.authorAvatarUrl)}
                        alt={comment.authorName}
                        className="rounded-full object-cover shrink-0"
                        style={{ width: '40px', height: '40px', backgroundColor: '#f3f4f6' }}
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-gray-900 mb-0.5" style={{ fontSize: '14px' }}>{comment.authorName}</p>
                        <p className="text-gray-400 mb-2" style={{ fontSize: '11px' }}>
                          {new Date(comment.date).toLocaleDateString('en-GB', { year: 'numeric', month: 'long', day: 'numeric' })}
                        </p>
                        <p className="text-sm text-gray-700 leading-relaxed">{comment.text}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={handleComment}
                style={{ backgroundColor: PAPER, padding: '1.75rem', borderTop: `3px solid ${CRIMSON}` }}
              >
                <h4 className="font-editorial font-bold text-gray-900 mb-4" style={{ fontSize: '1.1rem' }}>
                  Leave a Comment
                </h4>
                <textarea
                  value={commentText}
                  onChange={e => setCommentText(e.target.value)}
                  disabled={submitting}
                  className="w-full text-sm text-gray-900 placeholder-gray-400 outline-none disabled:opacity-50 resize-none"
                  style={{ padding: '12px', height: '100px', border: `1px solid ${BORDER}`, backgroundColor: 'white' }}
                  placeholder="Share your thoughts on this article…"
                  required
                  onFocus={e => (e.target.style.borderColor = CRIMSON)}
                  onBlur={e => (e.target.style.borderColor = BORDER)}
                />
                {commentMsg && (
                  <p className={`text-xs mt-2 ${commentMsg.includes('failed') ? 'text-red-500' : 'text-green-600'}`}>
                    {commentMsg}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-3 text-white font-semibold uppercase disabled:opacity-60 transition-opacity hover:opacity-80"
                  style={{ backgroundColor: CRIMSON, padding: '9px 22px', fontSize: '11px', letterSpacing: '0.1em' }}
                >
                  {submitting ? 'Posting…' : 'Post Comment'}
                </button>
              </form>
            </div>
          </article>

          {/* ── Sidebar ── */}
          <aside className="lg:col-span-4 space-y-6">

            {/* Author card */}
            {author && (
              <div className="bg-white" style={{ borderTop: `3px solid ${CRIMSON}`, padding: '1.5rem' }}>
                <p
                  className="font-black uppercase text-gray-400 mb-4"
                  style={{ fontSize: '10px', letterSpacing: '0.15em' }}
                >
                  About the Author
                </p>
                <Link to={`/author/${author.id}`} className="flex items-center gap-3 group">
                  <img
                    src={getImageUrl(author.avatarUrl)}
                    alt={author.name}
                    className="rounded-full object-cover shrink-0"
                    style={{ width: '56px', height: '56px', backgroundColor: '#f3f4f6' }}
                  />
                  <div>
                    <p
                      className="font-editorial font-bold text-gray-900 transition-colors group-hover:text-crimson"
                      style={{ fontSize: '16px' }}
                    >
                      {author.name}
                    </p>
                    <p className="text-gray-400 capitalize mt-0.5" style={{ fontSize: '12px' }}>
                      {author.role?.toLowerCase().replace(/_/g, ' ')}
                    </p>
                  </div>
                </Link>
              </div>
            )}

            {/* Related articles */}
            {relatedArticles.length > 0 && (
              <div className="bg-white" style={{ borderTop: `3px solid ${CRIMSON}`, padding: '1.5rem' }}>
                <p
                  className="font-black uppercase text-gray-400 mb-5"
                  style={{ fontSize: '10px', letterSpacing: '0.15em' }}
                >
                  Related Articles
                </p>
                <div>
                  {relatedArticles.map((rel, i) => {
                    const relVideoThumbnail = getYouTubeThumbnailUrl(rel.videoUrl);
                    const relImage = relVideoThumbnail || (rel.coverImageUrl?.trim() ? getImageUrl(rel.coverImageUrl) : '');
                    return (
                      <Link
                        key={rel.id}
                        to={`/article/${rel.slug}`}
                        className="flex items-start gap-3 py-3 group transition-colors"
                        style={{ borderBottom: i < relatedArticles.length - 1 ? `1px solid ${BORDER}` : 'none' }}
                      >
                        <div
                          className="overflow-hidden"
                          style={{ width: '72px', height: '58px', flexShrink: 0, flexGrow: 0, backgroundColor: '#f3f4f6' }}
                        >
                          {relImage && (
                            <div className="relative h-full w-full">
                              <img
                                src={relImage}
                                alt={rel.title}
                                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105 block"
                                loading="lazy"
                              />
                              {relVideoThumbnail && (
                                <span className="absolute inset-0 flex items-center justify-center bg-black/10 text-white">
                                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-black/70">
                                    <Play size={12} fill="currentColor" className="ml-0.5" />
                                  </span>
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        <h5 className="font-editorial font-bold text-gray-900 text-sm leading-snug transition-colors group-hover:text-crimson line-clamp-3">
                          {rel.title}
                        </h5>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
};

export default ArticlePage;

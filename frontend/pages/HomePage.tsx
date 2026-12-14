import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import ArticleCard, { ArticleCardProps } from '../components/ui/ArticleCard';
import { fetchArticles, fetchArticlesWithMeta, fetchCategories } from '../services/api';
import { Article, Category } from '../types';
import { Clock, ChevronUp, ChevronDown, ChevronLeft, ChevronRight, ArrowRight, Play } from 'lucide-react';
import { compareArticlePublication, formatArticleDate } from '../lib/articleDate';
import { getImageUrl } from '../utils/imageUrl';
import { getYouTubeThumbnailUrl } from '../utils/youtube';
import { usePageMeta } from '../hooks/usePageMeta';

/* ── Design constants ───────────────────────────────────────────────────── */
const CRIMSON    = '#D50920';
const CRIMSON_DK = '#AD071A';
const DARK       = '#111111';
const PAPER      = '#F4F8FA';
const BORDER     = '#e5e7eb';
const BORDER_DK  = '#1f2937';

/* ── Extended card ──────────────────────────────────────────────────────── */
interface ECardProps extends Omit<ArticleCardProps, 'className'> {
  variant?: 'horizontal' | 'vertical';
  className?: string;
}

const ArticleCardWrapper: React.FC<ECardProps> = ({ variant = 'vertical', className = '', ...rest }) => {
  if (variant === 'horizontal') {
    const date = formatArticleDate(rest.article, { month: 'short', day: 'numeric', year: 'numeric' });
    return (
      <div className={`flex gap-4 ${className}`}>
        <div className="w-1/3 shrink-0">
          <ArticleCard {...rest} className="h-full" />
        </div>
        <div className="flex flex-col justify-center">
          <h3 className="font-editorial font-bold text-gray-900" style={{ fontSize: '17px', lineHeight: '1.3' }}>
            <Link to={`/article/${rest.article.slug}`} className="transition-colors hover:text-crimson">
              {rest.article.title}
            </Link>
          </h3>
          {date && <p className="mt-1.5 text-gray-400" style={{ fontSize: '11px' }}>{date}</p>}
        </div>
      </div>
    );
  }
  return <ArticleCard {...rest} className={className} />;
};

/* ── Breaking ticker ────────────────────────────────────────────────────── */
const BreakingTicker: React.FC<{ articles: Article[] }> = ({ articles }) => {
  const items = articles.slice(0, 6).map((a, i) => (
    <React.Fragment key={a.id}>
      <Link to={`/article/${a.slug}`} className="hover:text-white transition-colors">{a.title}</Link>
      {i < 5 && <span className="mx-6" style={{ color: '#2d3748' }}>·</span>}
    </React.Fragment>
  ));

  return (
    <div style={{ backgroundColor: DARK, borderBottom: '1px solid #1a1a1a', paddingTop: '9px', paddingBottom: '9px' }}>
      <div className="container mx-auto px-4">
        <div className="flex items-center gap-0 overflow-hidden">
          <div className="shrink-0 flex items-center gap-2 pr-4 mr-0" style={{ borderRight: '1px solid #2d2d2d' }}>
            <span className="inline-block text-white font-black uppercase"
              style={{ backgroundColor: CRIMSON, padding: '3px 10px', fontSize: '10px', letterSpacing: '0.15em' }}>
              Breaking
            </span>
          </div>
          <div
            className="ticker-mask relative flex-1 overflow-hidden pl-4"
            style={{
              WebkitMaskImage: 'linear-gradient(to right, transparent, black 24px, black calc(100% - 32px), transparent)',
              maskImage: 'linear-gradient(to right, transparent, black 24px, black calc(100% - 32px), transparent)',
            }}
          >
            <div className="ticker-run whitespace-nowrap" style={{ color: '#e5e7eb', fontSize: '12px' }}>{items}</div>
          </div>
        </div>
      </div>
      <style>{`
        @keyframes ticker { 0%{transform:translateX(0)} 100%{transform:translateX(-50%)} }
        .ticker-run { display:inline-block; animation:ticker 28s linear infinite; padding-left:100%; }
        .ticker-run:hover { animation-play-state:paused }
      `}</style>
    </div>
  );
};

/* ── Ad banner carousel ─────────────────────────────────────────────────── */
const AdBannerCarousel: React.FC<{ ads: Article[] }> = ({ ads }) => {
  const banners = ads.filter(a => a.coverImageUrl?.trim());
  const [idx, setIdx] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const go = useCallback((dir: 1 | -1) => {
    setIdx(p => (p + dir + banners.length) % banners.length);
  }, [banners.length]);

  useEffect(() => {
    if (banners.length <= 1) return;
    timer.current = setInterval(() => go(1), 5000);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [banners.length, go]);

  useEffect(() => { setIdx(0); }, [banners.length]);

  if (banners.length === 0) return null;

  return (
    <section className="rounded-lg bg-white shadow-sm overflow-hidden" style={{ border: `1px solid ${BORDER}`, borderTop: `3px solid #d1d5db` }}>
      <div className="p-4 sm:p-6">
        <div className="mb-4 sm:mb-6 flex items-center justify-between gap-2" style={{ borderBottom: `1px solid #e5e7eb`, paddingBottom: '0.75rem' }}>
          <div className="flex items-center gap-2">
            <h2 className="font-editorial font-bold text-gray-900" style={{ fontSize: '18px' }}>Advertisements</h2>
            <span className="font-black uppercase text-gray-400"
              style={{ fontSize: '9px', letterSpacing: '0.15em', border: `1px solid ${BORDER}`, padding: '2px 6px' }}>
              Ad
            </span>
          </div>
          {banners.length > 1 && (
            <div className="flex items-center">
              <button type="button" onClick={() => go(-1)} aria-label="Previous ad"
                className="p-1.5 text-gray-400 transition-colors hover:text-crimson">
                <ChevronLeft size={16} strokeWidth={2.5} />
              </button>
              <button type="button" onClick={() => go(1)} aria-label="Next ad"
                className="p-1.5 text-gray-400 transition-colors hover:text-crimson">
                <ChevronRight size={16} strokeWidth={2.5} />
              </button>
            </div>
          )}
        </div>

        <div className="relative overflow-hidden ad-banner-stage">
          {banners.map((a, i) => (
            <Link
              key={a.id}
              to={`/ads/${a.slug}`}
              aria-hidden={i !== idx}
              tabIndex={i === idx ? 0 : -1}
              className="absolute inset-0 block transition-opacity duration-500"
              style={{ opacity: i === idx ? 1 : 0, pointerEvents: i === idx ? 'auto' : 'none' }}
            >
              <img
                src={getImageUrl(a.coverImageUrl)}
                alt={a.title}
                loading="lazy"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4" style={{ background: 'linear-gradient(transparent, rgba(0,0,0,0.65))' }}>
                <span className="font-black uppercase text-white/70" style={{ fontSize: '10px', letterSpacing: '0.12em' }}>
                  Sponsored
                </span>
                <h3 className="font-editorial font-bold text-white leading-snug line-clamp-1" style={{ fontSize: '15px' }}>
                  {a.title}
                </h3>
              </div>
            </Link>
          ))}
        </div>

        {banners.length > 1 && (
          <div className="mt-4 flex items-center justify-center gap-2">
            {banners.map((a, i) => (
              <button
                key={a.id}
                type="button"
                aria-label={`Go to ad ${i + 1}`}
                onClick={() => setIdx(i)}
                className="rounded-full transition-all"
                style={{
                  width: i === idx ? '18px' : '6px',
                  height: '6px',
                  backgroundColor: i === idx ? CRIMSON : '#d1d5db',
                }}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
};

/* ── Utilities ──────────────────────────────────────────────────────────── */
const dedup  = (arr: Article[]) => {
  const s = new Set<string>();
  return arr.filter(a => s.has(a.id) ? false : (s.add(a.id), true));
};

const CATEGORY_ARTICLE_COUNT = 4;
const HOME_ARTICLE_LIMIT = 20;

const fetchCategoryPreview = async (categoryId: string, recent: Article[]): Promise<Article[]> => {
  const articles = recent.filter(article => article.categoryId === categoryId);
  if (articles.length >= CATEGORY_ARTICLE_COUNT) return articles.slice(0, CATEGORY_ARTICLE_COUNT);

  try {
    const [published, undated] = await Promise.all([
      fetchArticles({ categoryId, sortBy: 'publishedAt', sortOrder: 'desc', limit: HOME_ARTICLE_LIMIT }),
      fetchArticles({ categoryId, sortBy: 'createdAt', sortOrder: 'desc', limit: HOME_ARTICLE_LIMIT })
        .then(items => items.filter(article => !article.publishedAt))
        .catch(() => []),
    ]);
    return dedup([...articles, ...published, ...undated])
      .filter(article => !article.isAdvertisement)
      .sort(compareArticlePublication)
      .slice(0, CATEGORY_ARTICLE_COUNT);
  } catch (error) {
    console.error('Failed to load homepage category articles', error);
    return articles;
  }
};

/* ── Section heading ────────────────────────────────────────────────────── */
const SectionH: React.FC<{ title: string; sub?: string; to?: string }> = ({ title, sub, to }) => (
  <div className="mb-4 sm:mb-6 flex items-center justify-between gap-2" style={{ borderBottom: `1px solid #e5e7eb`, paddingBottom: '0.75rem' }}>
    <div className="flex items-center gap-3">
      {/* Crimson accent mark */}
      <span aria-hidden="true" className="shrink-0" style={{ width: '4px', height: '20px', backgroundColor: CRIMSON, borderRadius: '2px' }} />
      <div>
        <h2 className="font-editorial font-bold text-gray-900" style={{ fontSize: '18px' }}>{title}</h2>
        {sub && <p className="mt-0.5 text-gray-400" style={{ fontSize: '11px' }}>{sub}</p>}
      </div>
    </div>
    {to && (
      <Link to={to} className="group flex items-center gap-1 font-black uppercase text-crimson transition-colors hover:text-crimson-dk shrink-0"
        style={{ fontSize: '10px', letterSpacing: '0.1em' }}>
        View All <ArrowRight size={11} className="transition-transform group-hover:translate-x-0.5" />
      </Link>
    )}
  </div>
);

/* ── Sidebar article item ───────────────────────────────────────────────── */
const SideItem: React.FC<{ article: Article; date?: string | null; badge?: string }> = ({ article, date, badge }) => (
  <article className="group flex-1 flex flex-col" style={{ borderBottom: `1px solid ${BORDER}`, minHeight: 0 }}>
    <Link to={`/article/${article.slug}`} className="flex flex-1 items-center gap-3 p-3 transition-colors hover:bg-gray-50">
      <div className="overflow-hidden" style={{ width: '66px', height: '54px', flexShrink: 0, flexGrow: 0, backgroundColor: '#f3f4f6', borderRadius: '6px' }}>
        {(getYouTubeThumbnailUrl(article.videoUrl) || article.coverImageUrl?.trim()) && (
          <div className="relative h-full w-full">
            <img
              src={getYouTubeThumbnailUrl(article.videoUrl) || getImageUrl(article.coverImageUrl)}
              alt={article.title}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
            {getYouTubeThumbnailUrl(article.videoUrl) && (
              <span className="absolute inset-0 flex items-center justify-center bg-black/10 text-white">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-black/70">
                  <Play size={10} fill="currentColor" className="ml-0.5" />
                </span>
              </span>
            )}
          </div>
        )}
      </div>
      <div className="min-w-0">
        <h3 className="font-editorial font-bold leading-snug text-gray-900 line-clamp-2 transition-colors group-hover:text-crimson"
            style={{ fontSize: '13px' }}>
          {article.title}
        </h3>
        <div className="mt-1.5 flex items-center justify-between gap-2">
          {date && (
            <span className="flex items-center gap-1 text-gray-400" style={{ fontSize: '11px' }}>
              <Clock size={10} className="shrink-0" />{date}
            </span>
          )}
          {badge && (
            <span className="font-black uppercase text-crimson shrink-0" style={{ fontSize: '10px', letterSpacing: '0.1em' }}>
              {badge}
            </span>
          )}
        </div>
      </div>
    </Link>
  </article>
);

/* ── Skeletons ──────────────────────────────────────────────────────────── */
const ListSkel = ({ n }: { n: number }) => (
  <div>
    {Array.from({ length: n }).map((_, i) => (
      <div key={i} className="flex gap-3 p-3 animate-pulse" style={{ borderBottom: `1px solid ${BORDER}` }}>
        <div style={{ width: '64px', height: '56px', backgroundColor: '#e5e7eb', flexShrink: 0 }} />
        <div className="flex-1 space-y-2 py-1">
          <div className="h-3.5 rounded" style={{ backgroundColor: '#e5e7eb', width: '83%' }} />
          <div className="h-3 rounded"   style={{ backgroundColor: '#e5e7eb', width: '50%' }} />
        </div>
      </div>
    ))}
  </div>
);

const GridSkel = ({ n, cls }: { n: number; cls: string }) => (
  <div className={cls}>
    {Array.from({ length: n }).map((_, i) => (
      <div key={i} className="flex flex-col overflow-hidden rounded-lg bg-white animate-pulse" style={{ border: `1px solid ${BORDER}` }}>
        <div style={{ aspectRatio: '16/9', backgroundColor: '#e5e7eb' }} />
        <div className="p-4 space-y-2.5">
          <div className="h-3 rounded" style={{ backgroundColor: '#e5e7eb', width: '33%' }} />
          <div className="h-4 rounded" style={{ backgroundColor: '#e5e7eb', width: '83%' }} />
          <div className="h-3 rounded" style={{ backgroundColor: '#e5e7eb', width: '50%' }} />
        </div>
      </div>
    ))}
  </div>
);

/* ── Main page ──────────────────────────────────────────────────────────── */
const HomePage: React.FC = () => {
  const [feed,         setFeed]         = useState<Article[]>([]);
  const [ads,          setAds]          = useState<Article[]>([]);
  const [cats,         setCats]         = useState<Category[]>([]);
  const [byCat,        setByCat]        = useState<(Category & { articles: Article[] })[]>([]);
  const [loading,      setLoading]      = useState(true);
  const [tIdx,         setTIdx]         = useState(0);
  const [tDir,         setTDir]         = useState<'up'|'down'>('up');
  const [tAnim,        setTAnim]        = useState(false);
  const tTimer = useRef<ReturnType<typeof setTimeout>|null>(null);

  usePageMeta({
    fullTitle: 'Star Light Lanka Media | Tamil News from Sri Lanka & the World',
    path: '/',
  });

  /* data */
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [
          { items: published },
          { items: created },
          categories,
          adList,
        ] = await Promise.all([
          fetchArticlesWithMeta({ sortBy: 'publishedAt', sortOrder: 'desc', limit: HOME_ARTICLE_LIMIT }),
          // The publication-date index omits older records without a publishedAt value.
          fetchArticlesWithMeta({ sortBy: 'createdAt', sortOrder: 'desc', limit: HOME_ARTICLE_LIMIT })
            .catch(() => ({ items: [] })),
          fetchCategories(),
          fetchArticles({ isAdvertisement: true, limit: 12 }),
        ]);
        if (!alive) return;

        const recent = dedup([...published, ...created.filter(article => !article.publishedAt)])
          .filter(article => !article.isAdvertisement)
          .sort(compareArticlePublication)
          .slice(0, HOME_ARTICLE_LIMIT);
        setFeed(recent);
        setCats(categories);
        setAds(adList.filter(article => article.isAdvertisement));

        const sections = await Promise.all(categories.map(async category => ({
          ...category,
          articles: await fetchCategoryPreview(category.id, recent),
        })));
        if (alive) setByCat(sections.filter(section => section.articles.length > 0));
      } catch (e) { console.error(e); }
      finally { if (alive) setLoading(false); }
    };
    load();
    const id = setInterval(load, 300000); // 5 min is fresh enough; 60s hammered the API per open tab
    return () => { alive = false; clearInterval(id); };
  }, []);

  /* derived */
  const featuredArt = useMemo(() => feed.filter(a=>a.isFeatured), [feed]);
  const nonFeat     = useMemo(() => feed.filter(a=>!a.isFeatured), [feed]);
  const hero        = useMemo(() => featuredArt[0]||nonFeat[0], [featuredArt,nonFeat]);
  const latestArts  = useMemo(() => feed.filter(a=>!a.isFeatured).slice(0,6), [feed]);
  const trending    = useMemo(() => feed.slice(0,5), [feed]);
  const sideLatest  = useMemo(() => feed.slice(0,5), [feed]);
  const topAds      = useMemo(() => {
    const wi = ads.filter(a=>a.coverImageUrl?.trim());
    const ni = ads.filter(a=>!a.coverImageUrl?.trim());
    return [...wi,...ni].slice(0,4);
  }, [ads]);

  const canCycle = trending.length > 5;
  const canManual= trending.length > 1;

  const step = useCallback((dir:'up'|'down') => {
    if (trending.length <= 1) return;
    setTDir(dir); setTAnim(true);
    setTIdx(p => { const l=trending.length; return ((dir==='up'?p+1:p-1)+l)%l; });
  }, [trending.length]);

  useEffect(() => { if (!canCycle) return; const id=setInterval(()=>step('up'),5000); return ()=>clearInterval(id); }, [canCycle,step]);
  useEffect(() => { if(!trending.length){setTIdx(0);return;} setTIdx(p=>p%trending.length); }, [trending.length]);
  useEffect(() => {
    if (!tAnim) return;
    if (tTimer.current) clearTimeout(tTimer.current);
    tTimer.current = setTimeout(()=>{ setTAnim(false); tTimer.current=null; }, 450);
    return ()=>{ if(tTimer.current) clearTimeout(tTimer.current); };
  }, [tAnim]);
  useEffect(() => ()=>{ if(tTimer.current) clearTimeout(tTimer.current); }, []);

  const visTrend = trending.length <= 5
    ? trending
    : Array.from({length:5},(_,i)=>trending[(tIdx+i)%trending.length]);

  const animCls = tAnim ? (tDir==='up' ? 'anim-up' : 'anim-down') : '';
  const shell   = loading&&!feed.length;

  const heroSkel = (
    <div className="animate-pulse rounded-lg bg-white shadow-sm flex flex-col overflow-hidden" style={{ border:`1px solid ${BORDER}`, borderTop: `3px solid #e5e7eb` }}>
      <div style={{ aspectRatio:'16/10', backgroundColor:'#e5e7eb', maxHeight:'380px' }} />
      <div className="p-6 space-y-4">
        <div className="h-5 rounded" style={{backgroundColor:'#e5e7eb',width:'80px'}} />
        <div className="h-7 rounded" style={{backgroundColor:'#e5e7eb',width:'83%'}} />
        <div className="h-3 rounded" style={{backgroundColor:'#e5e7eb',width:'144px'}} />
        <div className="space-y-2">
          <div className="h-3.5 rounded" style={{backgroundColor:'#e5e7eb'}} />
          <div className="h-3.5 rounded" style={{backgroundColor:'#e5e7eb',width:'80%'}} />
        </div>
      </div>
    </div>
  );

  return (
    <div className="broadcast-home min-h-screen" style={{ backgroundColor: PAPER }}>
      <style>{`
        @keyframes su { from{transform:translateY(14px);opacity:0} to{transform:translateY(0);opacity:1} }
        @keyframes sd { from{transform:translateY(-14px);opacity:0} to{transform:translateY(0);opacity:1} }
        .anim-up > *   { animation:su 0.42s cubic-bezier(.25,.46,.45,.94) both }
        .anim-down > * { animation:sd 0.42s cubic-bezier(.25,.46,.45,.94) both }
        .anim-up > *:nth-child(1),.anim-down > *:nth-child(1) { animation-delay:.04s }
        .anim-up > *:nth-child(2),.anim-down > *:nth-child(2) { animation-delay:.08s }
        .anim-up > *:nth-child(3),.anim-down > *:nth-child(3) { animation-delay:.12s }
        .anim-up > *:nth-child(4),.anim-down > *:nth-child(4) { animation-delay:.16s }
      `}</style>

      <div className="broadcast-ribbon">
        <div className="container mx-auto px-4 broadcast-ribbon-inner">
          <span className="broadcast-ribbon-label">NEWS UPDATE</span>
          <span className="broadcast-ribbon-copy">Star Light Lanka Media</span>
          <span className="broadcast-ribbon-topics">NEWS <i /> REPORTS <i /> UPDATES</span>
        </div>
      </div>

      <main className="container mx-auto px-4 py-5 sm:py-8">
        <div className="space-y-6 sm:space-y-10">

          {/* ── Hero row ─────────────────────────────────────────────────── */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">

            {/* Trending Now */}
            <aside className="order-2 lg:order-none lg:col-span-3">
              <div className="h-full flex flex-col rounded-lg bg-white shadow-sm overflow-hidden" style={{ border:`1px solid ${BORDER}`, borderTop: `3px solid ${CRIMSON}` }}>
                <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom:`1px solid ${BORDER}`, flexShrink: 0 }}>
                  <h2 className="font-editorial font-bold text-gray-900"
                      style={{ fontSize:'14px' }}>
                    Trending Now
                  </h2>
                  {canManual && (
                    <div className="flex items-center">
                      <button type="button" onClick={()=>step('up')} aria-label="Previous"
                        className="p-1.5 text-gray-400 transition-colors hover:text-crimson">
                        <ChevronUp size={14} strokeWidth={2.5} />
                      </button>
                      <button type="button" onClick={()=>step('down')} aria-label="Next"
                        className="p-1.5 text-gray-400 transition-colors hover:text-crimson">
                        <ChevronDown size={14} strokeWidth={2.5} />
                      </button>
                    </div>
                  )}
                </div>
                {visTrend.length===0&&shell ? <ListSkel n={5} /> :
                 visTrend.length===0 ? <p className="p-4 text-center text-sm text-gray-400">No trending stories.</p> : (
                  <div className={`flex-1 overflow-hidden flex flex-col ${animCls}`}>
                    {visTrend.map(a=>(
                      <SideItem key={a.id} article={a}
                        date={formatArticleDate(a,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})} />
                    ))}
                  </div>
                )}
              </div>
            </aside>

            {/* Featured hero */}
            <div className="order-1 lg:order-none lg:col-span-6">
              {hero ? (
                <div className="group card-hover h-full flex flex-col rounded-lg bg-white shadow-sm overflow-hidden transition-shadow duration-300 hover:shadow-xl" style={{ border:`1px solid ${BORDER}`, borderTop: `3px solid ${CRIMSON}` }}>
                  <div className="relative overflow-hidden">
                    <Link to={`/article/${hero.slug}`} tabIndex={-1} aria-hidden="true">
                      {(getYouTubeThumbnailUrl(hero.videoUrl) || hero.coverImageUrl?.trim()) ? (
                        <div className="relative">
                          <img
                            src={getYouTubeThumbnailUrl(hero.videoUrl) || getImageUrl(hero.coverImageUrl)}
                            alt={hero.title}
                            className="w-full object-cover transition-transform duration-500 group-hover:scale-[1.025]"
                            style={{ aspectRatio:'16/10', maxHeight:'370px', display:'block' }}
                          />
                          {getYouTubeThumbnailUrl(hero.videoUrl) && (
                            <span className="absolute inset-0 flex items-center justify-center bg-black/10 text-white">
                              <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-black/70 shadow-lg">
                                <Play size={26} fill="currentColor" className="ml-1" />
                              </span>
                            </span>
                          )}
                          <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-20"
                            style={{ background: 'linear-gradient(transparent, rgba(0,0,0,0.45))' }} />
                          <span className="absolute bottom-4 left-4 inline-block text-white font-black uppercase shadow-lg"
                            style={{ backgroundColor:CRIMSON, padding:'4px 12px', fontSize:'10px', letterSpacing:'0.15em', borderRadius:'3px' }}>
                            Featured
                          </span>
                        </div>
                      ) : (
                        <div className="w-full flex items-center justify-center text-gray-300 text-sm"
                          style={{ aspectRatio:'16/10', maxHeight:'370px', backgroundColor:'#f3f4f6' }}>
                          No image
                        </div>
                      )}
                    </Link>
                  </div>
                  <div className="flex flex-1 flex-col p-4 sm:p-6">
                    <h1 className="font-editorial font-bold text-gray-950 leading-tight mb-2.5"
                        style={{ fontSize:'clamp(1.25rem,2.5vw,1.65rem)' }}>
                      <Link to={`/article/${hero.slug}`} className="transition-colors hover:text-crimson">
                        {hero.title}
                      </Link>
                    </h1>
                    <p className="mb-4 flex items-center gap-1.5 text-gray-400" style={{ fontSize:'11px' }}>
                      <Clock size={11} />
                      {formatArticleDate(hero,{year:'numeric',month:'long',day:'numeric'})}
                    </p>
                    {hero.summary && (
                      <p className="text-sm text-gray-500 leading-relaxed line-clamp-3">{hero.summary}</p>
                    )}
                    <div className="mt-auto pt-4" style={{ borderTop:`1px solid ${BORDER}` }}>
                      <Link to={`/article/${hero.slug}`}
                        className="inline-flex items-center gap-1.5 font-black uppercase text-crimson transition-colors hover:text-crimson-dk"
                        style={{ fontSize:'11px', letterSpacing:'0.1em' }}>
                        Read full story <ArrowRight size={12} />
                      </Link>
                    </div>
                  </div>
                </div>
              ) : shell ? heroSkel : null}
            </div>

            {/* Latest Updates */}
            <aside className="order-2 lg:order-none lg:col-span-3">
              <div className="h-full flex flex-col rounded-lg bg-white shadow-sm overflow-hidden" style={{ border:`1px solid ${BORDER}`, borderTop: `3px solid ${CRIMSON}` }}>
                <div className="px-4 py-3" style={{ borderBottom:`1px solid ${BORDER}`, flexShrink: 0 }}>
                  <h2 className="font-editorial font-bold text-gray-900"
                      style={{ fontSize:'14px' }}>
                    Latest Updates
                  </h2>
                </div>
                {sideLatest.length===0&&shell ? <ListSkel n={5} /> :
                 sideLatest.length===0 ? <p className="p-4 text-center text-sm text-gray-400">No updates.</p> : (
                  <div className="flex-1 overflow-hidden flex flex-col">
                    {sideLatest.map(a=>(
                      <SideItem key={a.id} article={a}
                        date={formatArticleDate(a,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})}
                        badge={cats.find(c=>c.id===a.categoryId)?.name} />
                    ))}
                  </div>
                )}
              </div>
            </aside>
          </section>

          {/* ── Latest News ──────────────────────────────────────────────── */}
          <section className="rounded-lg bg-white shadow-sm overflow-hidden" style={{ border:`1px solid ${BORDER}`, borderTop:`3px solid ${CRIMSON}` }}>
            <div className="p-4 sm:p-6">
              <SectionH title="Latest News" sub="Most recent stories" to="/trending" />
              {shell&&!latestArts.length
                ? <GridSkel n={6} cls="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3" />
                : (
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {latestArts.map(a=>(
                      <ArticleCardWrapper key={a.id} article={a}
                        category={cats.find(c=>c.id===a.categoryId)} />
                    ))}
                  </div>
                )}
            </div>
          </section>

          {/* ── Category sections ────────────────────────────────────────── */}
          <div className="space-y-8">
            {byCat.length===0&&loading
              ? Array.from({length:2}).map((_,i)=>(
                  <section key={i} className="animate-pulse rounded-lg bg-white shadow-sm overflow-hidden" style={{border:`1px solid ${BORDER}`}}>
                    <div className="p-6 space-y-6">
                      <div className="h-5 rounded bg-gray-200 w-32" />
                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                        {Array.from({length:4}).map((_,j)=>(
                          <div key={j} className="flex flex-col overflow-hidden rounded-lg bg-white" style={{border:`1px solid ${BORDER}`}}>
                            <div style={{aspectRatio:'16/9',backgroundColor:'#e5e7eb'}} />
                            <div className="p-4 space-y-2">
                              <div className="h-3 rounded bg-gray-200 w-1/3" />
                              <div className="h-4 rounded bg-gray-200 w-5/6" />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </section>
                ))
              : byCat.map(cat=>(
                  <section key={cat.id} className="rounded-lg bg-white shadow-sm overflow-hidden" style={{border:`1px solid ${BORDER}`, borderTop:`3px solid ${CRIMSON}`}}>
                    <div className="p-4 sm:p-6">
                      <SectionH title={cat.name} to={`/category/${cat.slug}`} />
                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                        {cat.articles.map(a=>(
                          <ArticleCardWrapper key={a.id} article={a} category={cat} />
                        ))}
                      </div>
                    </div>
                  </section>
                ))}
          </div>

          {/* ── Sponsored ────────────────────────────────────────────────── */}
          {topAds.length > 0 && (
            <section className="rounded-lg bg-white shadow-sm overflow-hidden" style={{border:`1px solid ${BORDER}`, borderTop:`3px solid #d1d5db`}}>
              <div className="p-4 sm:p-6">
                <div className="mb-6 flex items-center justify-between" style={{ borderBottom:`1px solid #e5e7eb`, paddingBottom:'0.75rem' }}>
                  <div className="flex items-center gap-2">
                    <h2 className="font-editorial font-bold text-gray-900" style={{fontSize:'18px'}}>Sponsored</h2>
                    <span className="font-black uppercase text-gray-400"
                      style={{fontSize:'9px',letterSpacing:'0.15em',border:`1px solid ${BORDER}`,padding:'2px 6px'}}>
                      Ad
                    </span>
                  </div>
                  <Link to="/ads" className="flex items-center gap-1 font-black uppercase text-gray-400 transition-colors hover:text-crimson shrink-0"
                    style={{fontSize:'10px',letterSpacing:'0.1em'}}>
                    View All <ArrowRight size={11} />
                  </Link>
                </div>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                  {topAds.map(a=>(
                    <Link key={a.id} to={`/ads/${a.slug}`} className="group block overflow-hidden rounded-lg bg-white shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl"
                      style={{border:`1px solid ${BORDER}`}}>
                      <div className="overflow-hidden">
                        {a.coverImageUrl?.trim() ? (
                          <img src={getImageUrl(a.coverImageUrl)} alt={a.title} loading="lazy"
                            className="w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                            style={{aspectRatio:'16/9'}} />
                        ) : (
                          <div className="w-full flex items-center justify-center text-sm text-gray-400"
                            style={{aspectRatio:'16/9',backgroundColor:'#f3f4f6'}}>No image</div>
                        )}
                      </div>
                      <div className="p-4">
                        <span className="font-black uppercase text-gray-400" style={{fontSize:'10px',letterSpacing:'0.12em'}}>
                          Sponsored
                        </span>
                        <h3 className="font-editorial font-bold text-gray-900 leading-snug line-clamp-2 transition-colors group-hover:text-crimson"
                            style={{fontSize:'14px',marginTop:'6px'}}>
                          {a.title}
                        </h3>
                        {a.summary && (
                          <p className="mt-1.5 text-gray-500 line-clamp-2" style={{fontSize:'12px'}}>{a.summary}</p>
                        )}
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* ── Ad banner carousel ───────────────────────────────────────── */}
          <AdBannerCarousel ads={ads} />

        </div>
      </main>
    </div>
  );
};

export default HomePage;

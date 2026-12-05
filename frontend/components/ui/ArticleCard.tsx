import React from 'react';
import { Link } from 'react-router-dom';
import { Article, Category } from '../../types';
import { formatArticleDate } from '../../lib/articleDate';
import { getImageUrl } from '../../utils/imageUrl';
import { getYouTubeThumbnailUrl } from '../../utils/youtube';
import { Play, Clock, ArrowRight } from 'lucide-react';

export interface ArticleCardProps {
  article: Article;
  category?: Category;
  hideImage?: boolean;
  isAdvertisement?: boolean;
  className?: string;
}

const ArticleCard: React.FC<ArticleCardProps> = ({
  article, category, hideImage = false, isAdvertisement = false, className = '',
}) => {
  const isAd       = isAdvertisement || article.isAdvertisement;
  const targetPath = isAd ? `/ads/${article.slug}` : `/article/${article.slug}`;
  const date       = formatArticleDate(article, { year: 'numeric', month: 'short', day: 'numeric' });
  const videoThumbnail = getYouTubeThumbnailUrl(article.videoUrl);
  const imageSrc = videoThumbnail || getImageUrl(article.coverImageUrl);

  return (
    <article
      className={`group relative flex flex-col overflow-hidden rounded-lg bg-white shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl ${className}`}
      style={{ border: '1px solid #e5e7eb' }}
    >
      {/* Stretch link covers the entire card; category link sits above it via z-index */}
      <Link
        to={targetPath}
        aria-label={article.title}
        style={{ position: 'absolute', inset: 0, zIndex: 0 }}
      />

      {!hideImage && (
        <div className="relative overflow-hidden" style={{ zIndex: 1, pointerEvents: 'none' }}>
          <img
            src={imageSrc}
            alt={article.title}
            loading="lazy"
            decoding="async"
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="w-full object-cover transition-transform duration-500 group-hover:scale-[1.05]"
            style={{ aspectRatio: '16/9', backgroundColor: '#f3f4f6', display: 'block' }}
          />
          {/* Legibility gradient behind the category chip */}
          <div
            className="absolute inset-x-0 bottom-0 h-16"
            style={{ zIndex: 1, background: 'linear-gradient(transparent, rgba(0,0,0,0.45))' }}
          />
          {/* Subtle darkening overlay on hover */}
          <div
            className="absolute inset-0 bg-black transition-opacity duration-500 opacity-0 group-hover:opacity-10"
            style={{ zIndex: 1 }}
          />
          {videoThumbnail && (
            <div className="absolute inset-0 flex items-center justify-center" style={{ zIndex: 2 }}>
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/70 text-white shadow-lg backdrop-blur-sm transition-transform duration-300 group-hover:scale-110">
                <Play size={19} fill="currentColor" className="ml-0.5" />
              </span>
            </div>
          )}
          {/* Category chip over the image */}
          {category && (
            <Link
              to={`/category/${category.slug}`}
              className="absolute bottom-3 left-3 inline-block bg-crimson font-black uppercase text-white transition-colors hover:bg-crimson-dk"
              style={{
                fontSize: '10px', letterSpacing: '0.12em', padding: '4px 10px',
                borderRadius: '3px', zIndex: 2, pointerEvents: 'auto',
                backgroundColor: '#D50920',
              }}
            >
              {category.name}
            </Link>
          )}
        </div>
      )}

      <div className="relative flex flex-1 flex-col p-4" style={{ zIndex: 1, pointerEvents: 'none' }}>
        {(hideImage && category) || isAd ? (
          <div className="mb-2 flex items-center gap-2">
            {hideImage && category && (
              <Link
                to={`/category/${category.slug}`}
                className="text-crimson font-black uppercase transition-colors hover:text-crimson-dk"
                style={{ fontSize: '10px', letterSpacing: '0.12em', position: 'relative', zIndex: 2, pointerEvents: 'auto' }}
              >
                {category.name}
              </Link>
            )}
            {isAd && (
              <span
                className="font-semibold uppercase text-gray-400"
                style={{ fontSize: '10px', letterSpacing: '0.1em', border: '1px solid #e5e7eb', padding: '1px 5px' }}
              >
                Sponsored
              </span>
            )}
          </div>
        ) : null}

        <h3
          className="font-editorial font-bold leading-snug text-gray-900 line-clamp-3 transition-colors duration-200 group-hover:text-crimson"
          style={{ fontSize: '15px' }}
        >
          {article.title}
        </h3>

        <div className="mt-auto flex items-center justify-between pt-3">
          {date && (
            <span className="flex items-center gap-1.5 text-gray-400" style={{ fontSize: '11px' }}>
              <Clock size={11} className="shrink-0" />{date}
            </span>
          )}
          <span
            className="flex items-center gap-1 font-black uppercase text-crimson opacity-0 transition-all duration-300 group-hover:opacity-100"
            style={{ fontSize: '10px', letterSpacing: '0.1em' }}
            aria-hidden="true"
          >
            Read <ArrowRight size={11} />
          </span>
        </div>
      </div>
    </article>
  );
};

export default React.memo(ArticleCard);

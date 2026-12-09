import { Article } from '../types';

export const ARTICLE_TIME_ZONE = 'Asia/Colombo';

type ArticleWithDates = Pick<Article, 'publishedAt' | 'updatedAt' | 'createdAt'>;

export const getArticleDateString = (article: ArticleWithDates): string | null => {
  return article.publishedAt || article.createdAt || article.updatedAt || null;
};

export const compareArticlePublication = (a: ArticleWithDates, b: ArticleWithDates): number =>
  (Date.parse(getArticleDateString(b) || '') || 0) - (Date.parse(getArticleDateString(a) || '') || 0);

export const formatArticleDate = (
  article: ArticleWithDates,
  options: Intl.DateTimeFormatOptions,
  locale: string = 'en-US'
): string => {
  const dateString = getArticleDateString(article);

  return dateString ? new Date(dateString).toLocaleDateString(locale, { timeZone: ARTICLE_TIME_ZONE, ...options }) : '';
};

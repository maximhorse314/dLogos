/** The page-level SEO fields — `components/SEOHead`'s props and `app/_shared/lib/metadata.ts`'s input. */
export interface SEOHeadProps {
  url?: string;
  canonical?: string;
  title?: string;
  image?: string;
  description?: string;
  keywords?: string;
  ogType?: string;
  twitterCard?: string;
  twitterCreator?: string;
  robots?: string;
}

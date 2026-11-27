/**
 * Infographic Generation Types
 */

import { ThemeName, AspectRatioName } from './design-system';

export interface NomineeData {
  rank: number;
  handle: string;
  name: string;
  votes: number;
  imageUrl: string;
  bio?: string;
  followerCount?: number;
}

export interface PodcastData {
  id: string;
  name: string;
  slug: string;
  imageUrl?: string;
  totalNominees: number;
  totalSignatures: number;
}

export interface InfographicConfig {
  // Template selection
  template: TemplateName;

  // Theme & styling
  theme: ThemeName;
  aspectRatio: AspectRatioName;

  // Custom overrides (optional)
  customColors?: {
    background?: string;
    accent?: string;
    text?: string;
  };

  // Content customization
  title?: string;
  subtitle?: string;
  footerText?: string;
  showStats?: boolean;
  showBranding?: boolean;
  maxNominees?: number;

  // Output settings
  quality?: number; // 1-100
  format?: 'png' | 'jpeg' | 'webp';
}

export interface GenerateInfographicParams {
  podcastId: string;
  config: InfographicConfig;
}

export interface GenerateInfographicResult {
  success: boolean;
  url?: string;
  filePath?: string;  // Path in Supabase storage bucket
  width?: number;
  height?: number;
  error?: string;
}

export type TemplateName =
  | 'leaderboard'      // Horizontal row with gold theme
  | 'podium'           // Top 3 on winner podium
  | 'grid'             // Equal grid of all nominees
  | 'bento'            // Apple-style glass cards
  | 'minimal'          // Clean, simple layout
  | 'social-story'     // Vertical for stories
  | 'twitter-card'     // Optimized for Twitter
  | 'og-image';        // Open Graph preview

export interface TemplateMetadata {
  name: string;
  description: string;
  dimensions: { width: number; height: number };
  bestFor: string[];
  supportedThemes: ThemeName[];
  minNominees: number;
  maxNominees: number;
  preview?: string; // URL to preview image
}

export const TEMPLATE_METADATA: Record<TemplateName, TemplateMetadata> = {
  leaderboard: {
    name: 'Leaderboard',
    description: 'Championship horizontal row with gold accents',
    dimensions: { width: 1920, height: 1080 },
    bestFor: ['Twitter/X posts', 'Blog headers', 'Announcements'],
    supportedThemes: ['gold', 'violet', 'dark'],
    minNominees: 3,
    maxNominees: 7,
  },
  podium: {
    name: 'Winner Podium',
    description: 'Award ceremony style with dramatic podium',
    dimensions: { width: 1920, height: 1080 },
    bestFor: ['Winner announcements', 'Social posts'],
    supportedThemes: ['gold', 'violet'],
    minNominees: 3,
    maxNominees: 3,
  },
  grid: {
    name: 'Grid Layout',
    description: 'Premium glass cards in balanced grid',
    dimensions: { width: 1920, height: 1080 },
    bestFor: ['All nominees', 'Detailed breakdowns'],
    supportedThemes: ['gold', 'violet', 'light', 'dark'],
    minNominees: 4,
    maxNominees: 8,
  },
  bento: {
    name: 'Bento Grid',
    description: 'Apple-style asymmetric modules',
    dimensions: { width: 1920, height: 1080 },
    bestFor: ['Premium presentations', 'LinkedIn', 'Websites'],
    supportedThemes: ['gold', 'violet', 'dark'],
    minNominees: 3,
    maxNominees: 5,
  },
  minimal: {
    name: 'Minimal',
    description: 'Clean editorial typography',
    dimensions: { width: 1920, height: 1080 },
    bestFor: ['OG images', 'Link previews', 'Email headers'],
    supportedThemes: ['light', 'dark'],
    minNominees: 1,
    maxNominees: 5,
  },
  'social-story': {
    name: 'Spotlight',
    description: 'Cinematic spotlight with neon accents',
    dimensions: { width: 1920, height: 1080 },
    bestFor: ['Social media', 'Hero images'],
    supportedThemes: ['gold', 'violet', 'dark'],
    minNominees: 1,
    maxNominees: 5,
  },
  'twitter-card': {
    name: 'Cards',
    description: 'Floating cards with depth',
    dimensions: { width: 1920, height: 1080 },
    bestFor: ['Twitter/X', 'Social sharing'],
    supportedThemes: ['gold', 'violet', 'dark'],
    minNominees: 3,
    maxNominees: 5,
  },
  'og-image': {
    name: 'Editorial',
    description: 'Magazine-style layout',
    dimensions: { width: 1920, height: 1080 },
    bestFor: ['Link previews', 'Social sharing', 'SEO'],
    supportedThemes: ['gold', 'violet', 'light', 'dark'],
    minNominees: 1,
    maxNominees: 5,
  },
};

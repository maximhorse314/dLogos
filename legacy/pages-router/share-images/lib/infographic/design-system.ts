/**
 * dLogos Design System for Infographic Generation
 *
 * This file exports the design tokens used across all infographic templates.
 * Colors, fonts, and spacing values match the main dLogos application.
 */

export const DLD_COLORS = {
  // Primary brand colors
  violet: '#826BFF',
  amber: '#F59E0B',

  // Neutrals
  black: '#0A0A0A',
  darkGrey: '#1A1A1A',
  grey: '#6B7280',
  white: '#FFFFFF',

  // Gold gradient scale (for awards/rankings)
  gold: {
    1: '#947845', // darkest
    2: '#FFCC5F',
    3: '#E0C995',
    4: '#FFEECA',
    5: '#FFD880',
    6: '#EAB655', // accent
  },

  // Violet scale
  violetDark: '#272630',
  violetMid: '#5D4FAB',
  violetLight: '#7963F5',

  // Semantic colors
  success: '#10B981',
  warning: '#F59E0B',
  error: '#EF4444',
  info: '#3B82F6',

  // Gradients (as CSS strings)
  gradients: {
    gold: 'linear-gradient(135deg, #947845 0%, #FFCC5F 50%, #E0C995 100%)',
    violet: 'linear-gradient(135deg, #272630 0%, #5D4FAB 50%, #7963F5 100%)',
    goldRing: 'linear-gradient(135deg, #FFD880 0%, #EAB655 50%, #947845 100%)',
    dark: 'linear-gradient(135deg, #1A1A1A 0%, #0A0A0A 100%)',
  },
} as const;

export const DLD_FONTS = {
  // Primary heading font (serif)
  playfair: {
    family: 'Playfair Display',
    fallback: 'serif',
    weights: {
      regular: 400,
      medium: 500,
      semibold: 600,
      bold: 700,
    },
  },

  // Brand font (sans-serif)
  author: {
    family: 'Author',
    fallback: 'sans-serif',
    weights: {
      regular: 400,
      medium: 500,
    },
  },

  // Body font (sans-serif)
  dmSans: {
    family: 'DM Sans',
    fallback: 'sans-serif',
    weights: {
      regular: 400,
      medium: 500,
      semibold: 600,
      bold: 700,
    },
  },

  // System fallback
  system: {
    family: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial',
    fallback: 'sans-serif',
    weights: {
      regular: 400,
      medium: 500,
      semibold: 600,
      bold: 700,
    },
  },
} as const;

export const DLD_TYPOGRAPHY = {
  // Headings
  h1: { size: 48, lineHeight: 56, weight: 700, font: 'playfair' },
  h2: { size: 36, lineHeight: 44, weight: 700, font: 'playfair' },
  h3: { size: 28, lineHeight: 36, weight: 600, font: 'author' },
  h4: { size: 22, lineHeight: 28, weight: 600, font: 'author' },

  // Body
  bodyL: { size: 18, lineHeight: 28, weight: 400, font: 'dmSans' },
  bodyM: { size: 16, lineHeight: 24, weight: 400, font: 'dmSans' },
  bodyS: { size: 14, lineHeight: 20, weight: 400, font: 'dmSans' },

  // Captions & Labels
  captionL: { size: 14, lineHeight: 20, weight: 500, font: 'dmSans' },
  captionS: { size: 12, lineHeight: 16, weight: 500, font: 'dmSans' },
  label: { size: 11, lineHeight: 14, weight: 600, font: 'dmSans' },
} as const;

export const DLD_SPACING = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  '2xl': 48,
  '3xl': 64,
  '4xl': 96,
} as const;

export const DLD_RADIUS = {
  sm: 4,
  md: 8,
  lg: 12,
  xl: 16,
  '2xl': 24,
  full: 9999,
} as const;

// Infographic-specific presets
export const INFOGRAPHIC_PRESETS = {
  // Aspect ratios
  aspectRatios: {
    landscape16x9: { width: 1920, height: 1080 },
    landscape4x3: { width: 1600, height: 1200 },
    square: { width: 1080, height: 1080 },
    portrait9x16: { width: 1080, height: 1920 },
    ogImage: { width: 1200, height: 630 },
    twitterCard: { width: 1200, height: 675 },
  },

  // Avatar sizes
  avatarSizes: {
    xs: 32,
    sm: 48,
    md: 64,
    lg: 96,
    xl: 120,
    '2xl': 160,
  },

  // Common themes
  themes: {
    gold: {
      name: 'Gold Championship',
      background: DLD_COLORS.darkGrey,
      accent: DLD_COLORS.gold[2],
      text: DLD_COLORS.white,
      subtle: DLD_COLORS.grey,
      ring: DLD_COLORS.gradients.goldRing,
    },
    violet: {
      name: 'Violet Brand',
      background: DLD_COLORS.violetDark,
      accent: DLD_COLORS.violet,
      text: DLD_COLORS.white,
      subtle: DLD_COLORS.grey,
      ring: DLD_COLORS.gradients.violet,
    },
    light: {
      name: 'Light Clean',
      background: DLD_COLORS.white,
      accent: DLD_COLORS.violet,
      text: DLD_COLORS.black,
      subtle: DLD_COLORS.grey,
      ring: DLD_COLORS.gradients.violet,
    },
    dark: {
      name: 'Dark Minimal',
      background: DLD_COLORS.black,
      accent: DLD_COLORS.white,
      text: DLD_COLORS.white,
      subtle: DLD_COLORS.grey,
      ring: DLD_COLORS.gradients.gold,
    },
  },
} as const;

export type ThemeName = keyof typeof INFOGRAPHIC_PRESETS.themes;
export type AspectRatioName = keyof typeof INFOGRAPHIC_PRESETS.aspectRatios;

/**
 * Get SVG font string for a given font config
 */
export function getFontString(fontKey: keyof typeof DLD_FONTS): string {
  const font = DLD_FONTS[fontKey];
  return `${font.family}, ${font.fallback}`;
}

/**
 * Get typography styles as SVG-compatible object
 */
export function getTypographyStyle(variant: keyof typeof DLD_TYPOGRAPHY) {
  const style = DLD_TYPOGRAPHY[variant];
  const font = DLD_FONTS[style.font as keyof typeof DLD_FONTS];

  return {
    fontSize: style.size,
    lineHeight: style.lineHeight,
    fontWeight: style.weight,
    fontFamily: `${font.family}, ${font.fallback}`,
  };
}

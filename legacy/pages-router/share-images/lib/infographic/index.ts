/**
 * Infographic Generation Library
 *
 * Export all infographic-related modules for easy imports.
 *
 * Usage:
 *   import { generateInfographic, DLD_COLORS, TEMPLATE_METADATA } from '@/lib/infographic';
 */

// Design system exports
export {
  DLD_COLORS,
  DLD_FONTS,
  DLD_TYPOGRAPHY,
  DLD_SPACING,
  DLD_RADIUS,
  INFOGRAPHIC_PRESETS,
  getFontString,
  getTypographyStyle,
  type ThemeName,
  type AspectRatioName,
} from './design-system';

// Type exports
export {
  type NomineeData,
  type PodcastData,
  type InfographicConfig,
  type GenerateInfographicParams,
  type GenerateInfographicResult,
  type TemplateName,
  type TemplateMetadata,
  TEMPLATE_METADATA,
} from './types';

// Generator exports
export {
  generateInfographic,
  fetchNomineesFromAPI,
} from './generator';

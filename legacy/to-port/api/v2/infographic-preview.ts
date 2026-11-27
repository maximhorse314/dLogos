/**
 * Infographic Preview API
 *
 * GET /api/v2/infographic-preview?template=X&theme=Y
 *
 * Returns a preview image with mock data for any template/theme combination.
 * No authentication required - this is for previewing templates only.
 */

import type { NextApiRequest, NextApiResponse } from 'next';
import { generateInfographicImage } from '@/legacy/pages-router/share-images/lib/infographic/generator-og';
import { NomineeData, PodcastData, TemplateName } from '@/legacy/pages-router/share-images/lib/infographic/types';
import { ThemeName } from '@/legacy/pages-router/share-images/lib/infographic/design-system';

// Mock nominees for preview
const MOCK_NOMINEES: NomineeData[] = [
  { rank: 1, handle: '@alex_morgan', name: 'Alex Morgan', votes: 127, imageUrl: '' },
  { rank: 2, handle: '@jordan_lee', name: 'Jordan Lee', votes: 98, imageUrl: '' },
  { rank: 3, handle: '@casey_smith', name: 'Casey Smith', votes: 76, imageUrl: '' },
  { rank: 4, handle: '@riley_chen', name: 'Riley Chen', votes: 54, imageUrl: '' },
  { rank: 5, handle: '@taylor_kim', name: 'Taylor Kim', votes: 42, imageUrl: '' },
];

const MOCK_PODCAST: PodcastData = {
  id: 'preview',
  name: 'Sample Podcast',
  slug: 'sample-podcast',
  totalNominees: 25,
  totalSignatures: 450,
};

const VALID_TEMPLATES: TemplateName[] = [
  'leaderboard',
  'podium',
  'grid',
  'bento',
  'minimal',
  'social-story',
  'twitter-card',
  'og-image',
];

const VALID_THEMES: ThemeName[] = ['gold', 'violet', 'light', 'dark'];

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { template = 'leaderboard', theme = 'gold' } = req.query;

    // Validate template
    const templateName = (Array.isArray(template) ? template[0] : template) as TemplateName;
    if (!VALID_TEMPLATES.includes(templateName)) {
      return res.status(400).json({ error: 'Invalid template' });
    }

    // Validate theme
    const themeName = (Array.isArray(theme) ? theme[0] : theme) as ThemeName;
    if (!VALID_THEMES.includes(themeName)) {
      return res.status(400).json({ error: 'Invalid theme' });
    }

    // Generate the preview image
    const imageResponse = generateInfographicImage(MOCK_NOMINEES, MOCK_PODCAST, {
      template: templateName,
      theme: themeName,
      aspectRatio: 'landscape16x9',
      showStats: true,
      showBranding: true,
    });

    // Get the image buffer
    const arrayBuffer = await imageResponse.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Set cache headers (cache for 1 hour since previews don't change often)
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Length', buffer.length);

    return res.send(buffer);
  } catch (error) {
    console.error('Preview generation error:', error);
    return res.status(500).json({ error: 'Failed to generate preview' });
  }
}

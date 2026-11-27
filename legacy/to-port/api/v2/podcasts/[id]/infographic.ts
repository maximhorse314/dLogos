/**
 * Podcast Infographic Generation API
 *
 * GET  /api/v2/podcasts/[id]/infographic - Get templates/themes or history
 * POST /api/v2/podcasts/[id]/infographic - Generate infographic
 *
 * Requires authentication (admin or whitelisted users).
 */

import type { NextApiRequest, NextApiResponse } from 'next';
import { z } from 'zod';
import { createClient } from '@supabase/supabase-js';
import { ApiResponse } from '@/types/api';
import { successResponse, errorResponse } from '@/utils/apiHelpers';
import { withApiSecurity } from '@/utils/apiSecurity';
import { isWhitelistedEmail, isDLogosEmail } from '@/utils/utils';
import {
  generateInfographic,
  fetchNomineesFromAPI,
} from '@/legacy/pages-router/share-images/lib/infographic/generator';
import { TEMPLATE_METADATA, TemplateName } from '@/legacy/pages-router/share-images/lib/infographic/types';
import { INFOGRAPHIC_PRESETS, ThemeName } from '@/legacy/pages-router/share-images/lib/infographic/design-system';

/**
 * Create Supabase client with service role for database operations
 */
function createServiceClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Missing Supabase environment variables');
  }

  return createClient(supabaseUrl, serviceRoleKey);
}

const GenerateSchema = z.object({
  template: z.enum([
    'leaderboard',
    'podium',
    'grid',
    'bento',
    'minimal',
    'social-story',
    'twitter-card',
    'og-image',
  ] as const).default('leaderboard'),

  theme: z.enum(['gold', 'violet', 'light', 'dark'] as const).default('gold'),

  title: z.string().max(100).optional(),
  subtitle: z.string().max(100).optional(),
  footerText: z.string().max(100).optional(),

  maxNominees: z.number().int().min(1).max(12).optional(),
  showStats: z.boolean().default(true),
  showBranding: z.boolean().default(true),

  quality: z.number().int().min(1).max(100).default(90),
  format: z.enum(['png', 'jpeg', 'webp']).default('png'),

  // Custom color overrides
  customColors: z.object({
    background: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
    accent: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
    text: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  }).optional(),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  // Authenticate and authorize
  const securityResult = await withApiSecurity(req, res, {
    allowedMethods: ['POST', 'GET', 'OPTIONS'],
    requireAuth: true,
  });

  if (!securityResult || !('success' in securityResult) || !securityResult.success) {
    return;
  }

  const userEmail = securityResult.authResult?.user?.email;

  // Only allow admin/whitelisted users
  if (!userEmail || (!isDLogosEmail(userEmail) && !isWhitelistedEmail(userEmail))) {
    return res.status(403).json(errorResponse('Unauthorized: Admin access required'));
  }

  const podcastId = req.query.id as string;

  if (!podcastId || !/^[0-9a-f-]{36}$/i.test(podcastId)) {
    return res.status(400).json(errorResponse('Invalid podcast ID'));
  }

  // GET: Return available templates/themes OR history
  if (req.method === 'GET') {
    const { history } = req.query;

    // Return history of generated infographics for this podcast
    if (history === 'true') {
      try {
        const supabase = createServiceClient();

        const { data: infographics, error } = await supabase
          .from('generated_infographics')
          .select('*')
          .eq('podcast_id', podcastId)
          .order('created_at', { ascending: false })
          .limit(50);

        if (error) {
          console.error('Failed to fetch infographic history:', error);
          return res.status(500).json(errorResponse('Failed to fetch history'));
        }

        return res.status(200).json(successResponse({ infographics: infographics || [] }));
      } catch (error) {
        console.error('History fetch error:', error);
        return res.status(500).json(errorResponse('Failed to fetch history'));
      }
    }

    // Return available templates and themes
    return res.status(200).json(
      successResponse({
        templates: Object.entries(TEMPLATE_METADATA).map(([key, meta]) => ({
          id: key,
          ...meta,
        })),
        themes: Object.entries(INFOGRAPHIC_PRESETS.themes).map(([key, theme]) => ({
          id: key,
          name: theme.name,
          preview: {
            background: theme.background,
            accent: theme.accent,
            text: theme.text,
          },
        })),
        aspectRatios: Object.entries(INFOGRAPHIC_PRESETS.aspectRatios).map(
          ([key, dims]) => ({
            id: key,
            ...dims,
          })
        ),
      })
    );
  }

  // POST: Generate infographic
  if (req.method === 'POST') {
    try {
      const parseResult = GenerateSchema.safeParse(req.body);

      if (!parseResult.success) {
        return res.status(400).json(
          errorResponse(
            `Invalid parameters: ${parseResult.error.issues
              .map((i) => `${i.path.join('.')}: ${i.message}`)
              .join(', ')}`
          )
        );
      }

      const config = parseResult.data;

      // Fetch nominee data
      const data = await fetchNomineesFromAPI(podcastId, config.maxNominees || 5);

      if (!data) {
        return res.status(404).json(errorResponse('Could not fetch nomination data'));
      }

      const { nominees, podcast } = data;

      if (nominees.length === 0) {
        return res.status(400).json(errorResponse('No nominees found for this podcast'));
      }

      // Generate infographic
      const result = await generateInfographic(nominees, podcast, {
        template: config.template as TemplateName,
        theme: config.theme as ThemeName,
        aspectRatio: 'landscape16x9',
        title: config.title,
        subtitle: config.subtitle,
        footerText: config.footerText,
        maxNominees: config.maxNominees,
        showStats: config.showStats,
        showBranding: config.showBranding,
        quality: config.quality,
        format: config.format,
        customColors: config.customColors,
      });

      if (!result.success) {
        console.error("[podcasts/[id]/infographic] generation failed", result.error);
        return res.status(500).json(errorResponse("infographic_generation_failed", "Couldn't generate the infographic. Please try again."));
      }

      // Insert record into generated_infographics table
      let infographicRecord = null;
      try {
        const supabase = createServiceClient();

        const { data, error: insertError } = await supabase
          .from('generated_infographics')
          .insert({
            podcast_id: podcastId,
            template: config.template,
            theme: config.theme,
            config: {
              title: config.title,
              subtitle: config.subtitle,
              footerText: config.footerText,
              maxNominees: config.maxNominees,
              showStats: config.showStats,
              showBranding: config.showBranding,
              quality: config.quality,
              format: config.format,
              customColors: config.customColors,
            },
            asset_url: result.url,
            file_path: result.filePath,
            width: result.width,
            height: result.height,
            creator_id: securityResult.authResult?.user?.id || null,
          })
          .select()
          .single();

        if (insertError) {
          console.error('Failed to record infographic:', insertError);
          // Don't fail the request - image was generated successfully
        } else {
          infographicRecord = data;
        }
      } catch (dbError) {
        console.error('Database insert error:', dbError);
        // Don't fail the request - image was generated successfully
      }

      return res.status(200).json(
        successResponse({
          id: infographicRecord?.id,
          url: result.url,
          filePath: result.filePath,
          dimensions: {
            width: result.width,
            height: result.height,
          },
          config: {
            template: config.template,
            theme: config.theme,
            nominees: nominees.length,
          },
        })
      );
    } catch (error) {
      console.error('Infographic API error:', error);
      return res.status(500).json(errorResponse('Internal server error'));
    }
  }

  return res.status(405).json(errorResponse('Method not allowed'));
}

/**
 * Figma Template Infographic Generation API - Topics
 *
 * POST /api/v2/podcasts/[id]/infographic-figma-topics - Generate topics infographic from Figma template
 *
 * Uses Figma API to fetch template, replaces dynamic topic content,
 * renders with Puppeteer, and uploads to Supabase storage.
 *
 * Requires authentication (admin or whitelisted users).
 */

import type { NextApiRequest, NextApiResponse } from 'next';
import { z } from 'zod';
import { createClient } from '@supabase/supabase-js';
import { ApiResponse } from '@/types/api';
import { successResponse, errorResponse } from '@/utils/apiHelpers';
import { withApiSecurity } from '@/utils/apiSecurity';
import { isWhitelistedEmail, isDLogosEmail, formatTwitterHandle } from '@/utils/utils';
import {
  parseFigmaUrl,
  getFigmaTextFields,
  buildTopicReplacementsFromTextFields,
  buildTopicImageReplacements,
} from '@/legacy/pages-router/share-images/lib/infographic/figma-client';
import {
  renderFigmaToPng,
  fetchFigmaImages,
  extractImageRefs,
  findImageNodes,
} from '@/legacy/pages-router/share-images/lib/infographic/figma-renderer';

const BUCKET_NAME = 'generated-infographics';

/**
 * Create Supabase client with service role
 */
function createServiceClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Missing Supabase environment variables');
  }

  return createClient(supabaseUrl, serviceRoleKey);
}

/**
 * Upload image buffer to Supabase storage
 */
async function uploadToSupabase(
  imageBuffer: Buffer,
  filename: string
): Promise<{ url: string; filePath: string } | null> {
  try {
    const supabase = createServiceClient();

    const { error } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(filename, imageBuffer, {
        contentType: 'image/png',
        upsert: true,
      });

    if (error) {
      console.error('Failed to upload infographic:', error);
      return null;
    }

    const { data } = supabase.storage
      .from(BUCKET_NAME)
      .getPublicUrl(filename);

    return {
      url: data.publicUrl,
      filePath: filename,
    };
  } catch (error) {
    console.error('Supabase upload error:', error);
    return null;
  }
}

/**
 * Fetch podcast info
 */
async function fetchPodcastInfo(podcastId: string) {
  const supabase = createServiceClient();

  const { data: podcast, error } = await supabase
    .from('podcasts')
    .select('id, name, slug, image_url')
    .eq('id', podcastId)
    .single();

  if (error || !podcast) {
    console.error('Error fetching podcast:', error);
    return null;
  }

  return podcast;
}

/**
 * Fetch speaker/nominee info by x_handle
 * Reads from profiles (reserved profiles were merged into profiles during consolidation)
 */
async function fetchSpeakerInfo(xHandle: string) {
  const supabase = createServiceClient();
  const normalizedHandle = formatTwitterHandle(xHandle)!;

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('id, first_name, last_name, image_url, x_handle, slug')
    .eq('x_handle', normalizedHandle)
    .maybeSingle();

  if (error) {
    console.error('Error fetching speaker profile:', error);
    return null;
  }

  return profile ?? null;
}

interface TopicWithStats {
  id: string;
  title: string;
  votes_count: number;
}

/**
 * Fetch top topics for a speaker on a podcast
 */
async function fetchTopicsForSpeaker(podcastId: string, xHandle: string, limit: number): Promise<TopicWithStats[]> {
  const supabase = createServiceClient();
  const normalizedHandle = formatTwitterHandle(xHandle)!;

  // Use RPC function which returns computed votes_count
  const { data: topics, error } = await supabase.rpc('get_topics_with_stats', {
    p_nomination_id: null,
    p_podcast_id: podcastId,
    p_speaker_x_handle: normalizedHandle,
    p_type: null,
    p_sort: 'most_upvoted',
    p_trending_days: 7,
    p_limit: limit,
    p_offset: 0,
    p_user_id: null,
  });

  if (error) {
    console.error('Error fetching topics:', error);
    return [];
  }

  return (topics || []) as TopicWithStats[];
}

const GenerateFigmaTopicsSchema = z.object({
  figmaUrl: z.string().url().refine(
    (url) => url.includes('figma.com'),
    'Must be a valid Figma URL'
  ),

  // Required: speaker X handle to fetch topics for
  xHandle: z.string().min(1, 'X handle is required'),

  // Optional overrides
  title: z.string().max(100).optional(),
  subtitle: z.string().max(100).optional(),
  maxTopics: z.number().int().min(1).max(10).default(5),

  // Output settings
  width: z.number().int().min(100).max(4000).optional(),
  height: z.number().int().min(100).max(4000).optional(),
  scale: z.number().min(0.5).max(3).default(1),

  // Debug mode - returns template IDs instead of generating
  debug: z.boolean().default(false),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  // Authenticate and authorize
  const securityResult = await withApiSecurity(req, res, {
    allowedMethods: ['POST', 'OPTIONS'],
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

  if (req.method !== 'POST') {
    return res.status(405).json(errorResponse('Method not allowed'));
  }

  try {
    // Validate request body
    const parseResult = GenerateFigmaTopicsSchema.safeParse(req.body);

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

    // Check for Figma access token
    if (!process.env.FIGMA_ACCESS_TOKEN) {
      return res.status(500).json(
        errorResponse('Figma integration not configured. Add FIGMA_ACCESS_TOKEN to environment.')
      );
    }

    // Validate Figma URL has node-id
    try {
      const { nodeId } = parseFigmaUrl(config.figmaUrl);
      if (!nodeId) {
        return res.status(400).json(
          errorResponse('Figma URL must include a node-id parameter. Select a frame in Figma and copy the link.')
        );
      }
    } catch (urlError) {
      console.error("[podcasts/[id]/infographic-figma-topics] parse Figma URL failed", urlError);
      return res.status(400).json(
        errorResponse("invalid_figma_url", "Invalid Figma URL. Use a link to a frame in a Figma design or file.")
      );
    }

    // Parse Figma URL to get file key and node ID
    const { fileKey, nodeId, fileName } = parseFigmaUrl(config.figmaUrl);

    if (!nodeId) {
      return res.status(400).json(
        errorResponse('Figma URL must include a node-id parameter')
      );
    }

    // Normalize x_handle to @-prefixed lowercase
    const normalizedHandle = formatTwitterHandle(config.xHandle)!;

    // Fetch podcast info
    const podcast = await fetchPodcastInfo(podcastId);
    if (!podcast) {
      return res.status(404).json(errorResponse('Podcast not found'));
    }

    // Fetch speaker/nominee info
    const nominee = await fetchSpeakerInfo(config.xHandle);

    // Build nominee display name (fallback to handle if profile not found)
    const nomineeName = nominee?.first_name && nominee?.last_name
      ? `${nominee.first_name} ${nominee.last_name}`
      : nominee?.x_handle || config.xHandle;

    console.log('[infographic-figma-topics] Fetching text fields from Figma...');

    // Fetch text fields from Figma's node structure
    const { textFields, frameBounds } = await getFigmaTextFields(fileKey, nodeId);

    console.log('[infographic-figma-topics] Found', textFields.length, 'text fields');

    // Debug mode - return text field names from Figma structure
    if (config.debug) {
      // Also fetch image nodes for debug
      const nodeTreeUrl = `https://api.figma.com/v1/files/${fileKey}/nodes?ids=${encodeURIComponent(nodeId)}&geometry=paths`;
      const nodeTreeResponse = await fetch(nodeTreeUrl, {
        headers: { 'X-Figma-Token': process.env.FIGMA_ACCESS_TOKEN! },
      });
      const nodeTreeData = await nodeTreeResponse.json();
      const rootNode = nodeTreeData.nodes?.[nodeId]?.document;
      const imageNodes = rootNode ? findImageNodes(rootNode) : [];

      return res.status(200).json(
        successResponse({
          debug: true,
          figmaFile: fileName,
          frameDimensions: frameBounds,
          textFields: textFields.map(f => ({
            name: f.name,
            currentText: f.characters,
            position: { x: Math.round(f.bounds.x), y: Math.round(f.bounds.y) },
          })),
          imageFields: imageNodes.map(n => n.name),
          expectedNames: {
            text: ['title', 'subtitle', 'nom-name', 'topic-1', 'topic-2', 'topic-3', 'topic-4', 'topic-5', 'source-url'],
            images: ['nom-avatar', 'pod-image'],
          },
        })
      );
    }

    // Fetch topics data for the speaker on this podcast
    console.log('[infographic-figma-topics] Fetching topics data for speaker...');
    const topics = await fetchTopicsForSpeaker(podcastId, config.xHandle, config.maxTopics);

    if (topics.length === 0) {
      return res.status(400).json(errorResponse('No topics found for this speaker on this podcast'));
    }

    // Build replacements map from text fields and topic data
    const replacementsMap = buildTopicReplacementsFromTextFields(textFields, {
      title: config.title || 'Top topics and questions',
      subtitle: config.subtitle || podcast.name,
      nomineeName: nomineeName,
      topics: topics.map((t) => ({
        title: t.title,
      })),
      sourceUrl: `dlogos.xyz/podcasts/${podcast.slug}/guests/${nominee?.slug ?? normalizedHandle.replace(/^@/, '')}`,
    });

    console.log('[infographic-figma-topics] Built', replacementsMap.size, 'text replacements');

    // Fetch full node tree from Figma for rendering
    console.log('[infographic-figma-topics] Fetching full node tree...');

    const nodeTreeUrl = `https://api.figma.com/v1/files/${fileKey}/nodes?ids=${encodeURIComponent(nodeId)}&geometry=paths`;
    const nodeTreeResponse = await fetch(nodeTreeUrl, {
      headers: { 'X-Figma-Token': process.env.FIGMA_ACCESS_TOKEN! },
    });

    if (!nodeTreeResponse.ok) {
      throw new Error('Failed to fetch node tree from Figma');
    }

    const nodeTreeData = await nodeTreeResponse.json();
    const rootNode = nodeTreeData.nodes?.[nodeId]?.document;

    if (!rootNode) {
      throw new Error('Could not find frame in Figma file');
    }

    console.log('[infographic-figma-topics] Got node tree, type:', rootNode.type);

    // Extract image refs and fetch image URLs
    const imageRefs = extractImageRefs(rootNode);
    console.log('[infographic-figma-topics] Found', imageRefs.length, 'image refs');

    const imageUrls = await fetchFigmaImages(fileKey, imageRefs);
    console.log('[infographic-figma-topics] Fetched', imageUrls.size, 'image URLs');

    // Build image replacements for nominee avatar and podcast image
    const imageNodes = findImageNodes(rootNode);
    const imageReplacements = buildTopicImageReplacements(imageNodes, {
      nomineeAvatarUrl: nominee?.image_url,
      podcastImageUrl: podcast?.image_url,
    });
    console.log('[infographic-figma-topics] Built', imageReplacements.size, 'image replacements');

    // Convert replacementsMap (nodeId -> text) to (name -> text) for the renderer
    const textReplacements = new Map<string, string>();
    for (const field of textFields) {
      const newText = replacementsMap.get(field.nodeId);
      if (newText) {
        textReplacements.set(field.name, newText);
      }
    }

    // Log text replacements for debugging
    console.log('[infographic-figma-topics] Text replacements:');
    textReplacements.forEach((value, key) => {
      console.log(`  ${key} => "${value}"`);
    });

    // Render the design from scratch
    console.log('[infographic-figma-topics] Rendering design...');
    console.log('[infographic-figma-topics] Root node type:', rootNode.type, 'children:', rootNode.children?.length || 0);

    const pngBuffer = await renderFigmaToPng(
      rootNode,
      { text: textReplacements, images: imageReplacements },
      imageUrls,
      2 // scale
    );

    console.log('[infographic-figma-topics] Final PNG size:', pngBuffer.length);

    // Generate filename
    const timestamp = Date.now();
    const filename = `${podcast.slug}/figma-topics-${timestamp}.png`;

    // Upload to Supabase
    const uploadResult = await uploadToSupabase(pngBuffer, filename);

    if (!uploadResult) {
      return res.status(500).json(errorResponse('Failed to upload to storage'));
    }

    // Record in database
    let infographicRecord = null;
    try {
      const supabase = createServiceClient();

      const { data: record, error: insertError } = await supabase
        .from('generated_infographics')
        .insert({
          podcast_id: podcastId,
          template: 'figma-topics',
          theme: 'figma',
          config: {
            figmaUrl: config.figmaUrl,
            figmaFileKey: fileKey,
            figmaNodeId: nodeId,
            figmaFileName: fileName,
            nomineeXHandle: normalizedHandle,
            title: config.title,
            subtitle: config.subtitle,
            maxTopics: config.maxTopics,
            scale: config.scale,
          },
          asset_url: uploadResult.url,
          file_path: uploadResult.filePath,
          width: config.width || 1920,
          height: config.height || 1080,
        })
        .select()
        .single();

      if (insertError) {
        console.error('Failed to record infographic:', insertError);
      } else {
        infographicRecord = record;
      }
    } catch (dbError) {
      console.error('Database insert error:', dbError);
    }

    return res.status(200).json(
      successResponse({
        id: infographicRecord?.id,
        url: uploadResult.url,
        filePath: uploadResult.filePath,
        dimensions: {
          width: config.width || 1920,
          height: config.height || 1080,
        },
        figma: {
          fileKey,
          nodeId,
          fileName,
        },
        nomination: {
          nomineeName,
          nomineeHandle: normalizedHandle,
        },
        topics: topics.length,
      })
    );
  } catch (error) {
    console.error('Figma topics infographic API error:', error);

    // Provide helpful error messages
    if (error instanceof Error) {
      if (error.message.includes('FIGMA_ACCESS_TOKEN')) {
        return res.status(500).json(
          errorResponse('Figma access token not configured')
        );
      }
      if (error.message.includes('Figma API error')) {
        return res.status(400).json(
          errorResponse("figma_api_error", "Figma couldn't process the request. Check the Figma URL and access, then try again.")
        );
      }
      if (error.message.includes('Chrome not found')) {
        return res.status(500).json(
          errorResponse('Server rendering not available. Please try again later.')
        );
      }
    }

    return res.status(500).json(errorResponse('Internal server error'));
  }
}

// Increase body size limit for large payloads
export const config = {
  api: {
    bodyParser: {
      sizeLimit: '1mb',
    },
    responseLimit: '50mb',
  },
};

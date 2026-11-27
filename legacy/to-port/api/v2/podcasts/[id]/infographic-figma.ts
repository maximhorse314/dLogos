/**
 * Figma Template Infographic Generation API
 *
 * POST /api/v2/podcasts/[id]/infographic-figma - Generate infographic from Figma template
 *
 * Uses Figma API to fetch SVG template, replaces dynamic content,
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
import { isWhitelistedEmail, isDLogosEmail } from '@/utils/utils';
import { fetchNomineesFromAPI } from '@/legacy/pages-router/share-images/lib/infographic/generator';
import {
  parseFigmaUrl,
  getFigmaTextFields,
  buildReplacementsFromTextFields,
} from '@/legacy/pages-router/share-images/lib/infographic/figma-client';
import {
  renderFigmaToPng,
  fetchFigmaImages,
  extractImageRefs,
  findTextNodes,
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

const GenerateFigmaSchema = z.object({
  figmaUrl: z.string().url().refine(
    (url) => url.includes('figma.com'),
    'Must be a valid Figma URL'
  ),

  // Optional overrides
  title: z.string().max(100).optional(),
  subtitle: z.string().max(100).optional(),
  maxNominees: z.number().int().min(1).max(12).default(5),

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
    const parseResult = GenerateFigmaSchema.safeParse(req.body);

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
      console.error("[podcasts/[id]/infographic-figma] parse Figma URL failed", urlError);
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

    console.log('[infographic-figma] Fetching text fields from Figma...');

    // Fetch text fields from Figma's node structure (not SVG)
    const { textFields, frameBounds } = await getFigmaTextFields(fileKey, nodeId);

    console.log('[infographic-figma] Found', textFields.length, 'text fields');

    // Debug mode - return text field names from Figma structure
    if (config.debug) {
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
          expectedNames: [
            'title', 'subtitle',
            'nominee-1-name', 'nominee-1-handle', 'nominee-1-votes',
            'nominee-2-name', 'nominee-2-handle', 'nominee-2-votes',
            '...etc for each nominee...',
            'stats-nominees', 'stats-votes', 'source-url'
          ],
        })
      );
    }

    // Fetch nominee data
    console.log('[infographic-figma] Fetching nominee data...');
    const nomineeData = await fetchNomineesFromAPI(podcastId, config.maxNominees);

    if (!nomineeData) {
      return res.status(404).json(errorResponse('Could not fetch nomination data'));
    }

    const { nominees, podcast } = nomineeData;

    if (nominees.length === 0) {
      return res.status(400).json(errorResponse('No nominees found for this podcast'));
    }

    // Build replacements map from text fields and nominee data
    const replacementsMap = buildReplacementsFromTextFields(textFields, {
      title: config.title || `Top ${nominees.length} Most-Nominated Guests`,
      subtitle: config.subtitle || podcast.name,
      nominees: nominees.map((n) => ({
        name: n.name,
        handle: n.handle,
        votes: n.votes.toString(),
      })),
      statsNominees: `${podcast.totalNominees} Total Nominees`,
      statsVotes: `${podcast.totalSignatures} Votes`,
      sourceUrl: `dlogos.xyz/podcasts/${podcast.slug}`,
    });

    console.log('[infographic-figma] Built', replacementsMap.size, 'text replacements');

    // Fetch full node tree from Figma for rendering
    console.log('[infographic-figma] Fetching full node tree...');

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

    console.log('[infographic-figma] Got node tree, type:', rootNode.type);

    // Extract image refs and fetch image URLs
    const imageRefs = extractImageRefs(rootNode);
    console.log('[infographic-figma] Found', imageRefs.length, 'image refs');

    const imageUrls = await fetchFigmaImages(fileKey, imageRefs);
    console.log('[infographic-figma] Fetched', imageUrls.size, 'image URLs');

    // Build image replacements for nominee avatars
    const imageReplacements = new Map<string, string>();
    const imageNodes = findImageNodes(rootNode);

    // Map nominee images by layer name
    nominees.forEach((nominee, index) => {
      const n = index + 1;
      if (nominee.imageUrl) {
        // Try to find image node for this nominee
        const imageNode = imageNodes.find(node =>
          node.name.toLowerCase().includes(`nominee-${n}`) ||
          node.name.toLowerCase().includes(`nominee_${n}`) ||
          node.name.toLowerCase().includes(`avatar-${n}`) ||
          node.name.toLowerCase().includes(`avatar_${n}`)
        );
        if (imageNode) {
          imageReplacements.set(imageNode.name, nominee.imageUrl);
        }
      }
    });

    console.log('[infographic-figma] Built', imageReplacements.size, 'image replacements');

    // Convert replacementsMap (nodeId -> text) to (name -> text) for the renderer
    const textReplacements = new Map<string, string>();
    for (const field of textFields) {
      const newText = replacementsMap.get(field.nodeId);
      if (newText) {
        textReplacements.set(field.name, newText);
      }
    }

    // Log text replacements for debugging
    console.log('[infographic-figma] Text replacements:');
    textReplacements.forEach((value, key) => {
      console.log(`  ${key} => "${value}"`);
    });

    // Render the design from scratch
    console.log('[infographic-figma] Rendering design...');
    console.log('[infographic-figma] Root node type:', rootNode.type, 'children:', rootNode.children?.length || 0);

    const pngBuffer = await renderFigmaToPng(
      rootNode,
      { text: textReplacements, images: imageReplacements },
      imageUrls,
      2 // scale
    );

    console.log('[infographic-figma] Final PNG size:', pngBuffer.length);

    // Generate filename
    const timestamp = Date.now();
    const filename = `${podcast.slug}/figma-${timestamp}.png`;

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
          template: 'figma',
          theme: 'figma',
          config: {
            figmaUrl: config.figmaUrl,
            figmaFileKey: fileKey,
            figmaNodeId: nodeId,
            figmaFileName: fileName,
            title: config.title,
            subtitle: config.subtitle,
            maxNominees: config.maxNominees,
            scale: config.scale,
          },
          asset_url: uploadResult.url,
          file_path: uploadResult.filePath,
          width: config.width || 1920,
          height: config.height || 1080,
          // Note: creator_id omitted - would need profile to exist first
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
        nominees: nominees.length,
      })
    );
  } catch (error) {
    console.error('Figma infographic API error:', error);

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

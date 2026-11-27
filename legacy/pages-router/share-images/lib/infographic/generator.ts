/**
 * Infographic Generator Service
 *
 * Core service for generating infographics with real nomination data.
 * Uses @vercel/og (Satori) which works in Vercel serverless.
 */

import { createClient } from '@supabase/supabase-js';
import {
  NomineeData,
  PodcastData,
  InfographicConfig,
  GenerateInfographicResult,
  TEMPLATE_METADATA,
} from './types';
import { generateInfographicImage, imageResponseToBuffer } from './generator-og';

/**
 * Get proxied image URL for Satori (needs absolute URL)
 * External images like Twitter avatars need to be proxied
 */
function getProxiedImageUrlForSatori(imageUrl: string | null | undefined): string {
  if (!imageUrl) return '';

  // Already absolute dLogos URL or local path - use as is (but make absolute)
  if (imageUrl.includes('dlogos.xyz') || imageUrl.startsWith('/')) {
    const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://dlogos.xyz';
    return imageUrl.startsWith('/') ? `${baseUrl}${imageUrl}` : imageUrl;
  }

  // Supabase storage URLs - use directly
  if (imageUrl.includes('supabase.co')) {
    return imageUrl;
  }

  // External URLs - proxy through our server for Satori to fetch
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://dlogos.xyz';
  return `${baseUrl}/api/v2/image-proxy?url=${encodeURIComponent(imageUrl)}`;
}

const BUCKET_NAME = 'generated-infographics';

/**
 * Create Supabase client with service role for storage uploads
 */
function createStorageClient() {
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
    const supabase = createStorageClient();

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
 * Main generate function
 */
export async function generateInfographic(
  nominees: NomineeData[],
  podcast: PodcastData,
  config: InfographicConfig
): Promise<GenerateInfographicResult> {
  try {
    // Generate image using @vercel/og (Satori) - works in serverless
    const imageResponse = generateInfographicImage(nominees, podcast, config);
    const imageBuffer = await imageResponseToBuffer(imageResponse);

    // Generate filename with folder structure: {podcast-slug}/{template}-{timestamp}.png
    const timestamp = Date.now();
    const filename = `${podcast.slug}/${config.template}-${timestamp}.png`;

    // Upload to Supabase Storage
    const uploadResult = await uploadToSupabase(imageBuffer, filename);

    if (!uploadResult) {
      return {
        success: false,
        error: 'Failed to upload to storage',
      };
    }

    const { width, height } = TEMPLATE_METADATA[config.template].dimensions;

    return {
      success: true,
      url: uploadResult.url,
      filePath: uploadResult.filePath,
      width,
      height,
    };
  } catch (error) {
    console.error('Infographic generation error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Fetch nominees directly from database (more reliable than self-fetch)
 */
export async function fetchNomineesFromAPI(
  podcastId: string,
  limit: number = 5
): Promise<{ nominees: NomineeData[]; podcast: PodcastData } | null> {
  try {
    const supabase = createStorageClient();

    // Fetch podcast info
    const { data: podcast, error: podcastError } = await supabase
      .from('podcasts')
      .select('id, name, slug, image_url')
      .eq('id', podcastId)
      .single();

    if (podcastError || !podcast) {
      console.error('Failed to fetch podcast:', podcastError);
      return null;
    }

    // Fetch top nominees with signature counts using raw SQL
    const { data: nominationData, error: nominationError } = await supabase.rpc(
      'get_top_nominations_for_infographic',
      { p_podcast_id: podcastId, p_limit: limit }
    );

    // Fallback: if RPC doesn't exist, use direct query
    if (nominationError) {
      console.log('RPC not available, using direct query');

      // Get aggregated nominations
      const { data: signatures, error: sigError } = await supabase
        .from('nomination_signatures')
        .select('x_handle')
        .eq('podcast_id', podcastId);

      if (sigError || !signatures) {
        console.error('Failed to fetch signatures:', sigError);
        return null;
      }

      // Aggregate by handle (normalize: lowercase, strip @ prefix)
      const handleCounts = signatures.reduce((acc: Record<string, number>, sig) => {
        const handle = sig.x_handle.toLowerCase().replace(/^@/, '');
        acc[handle] = (acc[handle] || 0) + 1;
        return acc;
      }, {});

      // Sort and limit
      const topHandles = Object.entries(handleCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit);

      // Fetch profiles for top nominees from profiles
      // profiles stores x_handle with @ prefix (e.g., "@adammarblestone")
      // Ensure handle is clean (no @) before adding @ prefix
      const handlesWithAt = topHandles.map(([handle]) => {
        const cleanHandle = handle.toLowerCase().replace(/^@/, '');
        return `@${cleanHandle}`;
      });

      console.log('[infographic] Fetching profiles for handles:', handlesWithAt);
      const { data: profiles, error: profileError } = await supabase
        .from('profiles')
        .select('x_handle, first_name, last_name, image_url, bio, x_follower_count')
        .in('x_handle', handlesWithAt);

      if (profileError) {
        console.error('[infographic] Profile fetch error:', profileError);
      }
      console.log('[infographic] Fetched profiles:', profiles?.length, 'profiles');
      console.log('[infographic] Profile handles:', profiles?.map(p => p.x_handle));

      const profileMap = new Map(
        (profiles || []).map(p => [p.x_handle?.toLowerCase().replace(/^@/, ''), p])
      );

      const nominees: NomineeData[] = topHandles.map(([handle, votes], index) => {
        const cleanHandle = handle.toLowerCase().replace(/^@/, '');
        const profile = profileMap.get(cleanHandle);
        const proxiedImageUrl = getProxiedImageUrlForSatori(profile?.image_url);
        console.log(`[infographic] Nominee ${cleanHandle}: profile found=${!!profile}, image=${profile?.image_url ? 'yes' : 'no'}, proxied=${proxiedImageUrl ? 'yes' : 'no'}`);
        return {
          rank: index + 1,
          handle: `@${cleanHandle}`,
          name: profile?.first_name
            ? `${profile.first_name} ${profile.last_name || ''}`.trim()
            : cleanHandle,
          votes,
          imageUrl: proxiedImageUrl,
          bio: profile?.bio,
          followerCount: profile?.x_follower_count,
        };
      });

      const totalSignatures = Object.values(handleCounts).reduce((a, b) => a + b, 0);

      return {
        nominees,
        podcast: {
          id: podcastId,
          name: podcast.name || 'Podcast',
          slug: podcast.slug || 'podcast',
          imageUrl: podcast.image_url,
          totalNominees: Object.keys(handleCounts).length,
          totalSignatures,
        },
      };
    }

    // Use RPC result if available
    const nominees: NomineeData[] = (nominationData || []).map(
      (nom: any, index: number) => ({
        rank: index + 1,
        handle: `@${nom.x_handle}`,
        name: nom.first_name
          ? `${nom.first_name} ${nom.last_name || ''}`.trim()
          : nom.x_handle,
        votes: nom.signatures_count || 0,
        imageUrl: nom.image_url || '',
        bio: nom.bio,
        followerCount: nom.x_follower_count,
      })
    );

    const totalSignatures = nominees.reduce((sum, n) => sum + n.votes, 0);

    return {
      nominees,
      podcast: {
        id: podcastId,
        name: podcast.name || 'Podcast',
        slug: podcast.slug || 'podcast',
        imageUrl: podcast.image_url,
        totalNominees: nominees.length,
        totalSignatures,
      },
    };
  } catch (error) {
    console.error('Failed to fetch nominees:', error);
    return null;
  }
}

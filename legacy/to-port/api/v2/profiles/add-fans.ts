import { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import {
  createBackendSupabaseClient,
  getBackendSupabaseUser,
} from "@/services/backendAuthService";
import {
  formatTwitterHandle,
  getHighResTwitterAvatar,
  isDLogosEmail,
  isValidTwitterHandle,
} from "@/utils/utils";
import { ApifyService } from "@/services/apify";
import { storeXPhoto } from "@/services/profilePhotoService";

type Supabase = SupabaseClient<any, "public", any>;

interface FavoriteSummary {
  requested: string[];
  added: string[];
  alreadyExists: string[];
  missing: string[];
  invalid?: string[];
  insufficientFollowers?: string[];
  scrapeFailed?: string[];
}

interface RowResult {
  index: number;
  email: string;
  success: boolean;
  status: "created" | "updated" | "failed";
  message: string;
  profileId?: string;
  profileUsername?: string | null;
  profileXHandle?: string | null;
  profilePath?: string | null;
  favoritePodcasts?: FavoriteSummary;
  favoriteSpeakers?: FavoriteSummary;
  errors?: string[];
}

const XHandleSchema = z
  .string()
  .min(1)
  .transform((handle) => formatTwitterHandle(handle) ?? handle)
  .refine((handle) => isValidTwitterHandle(handle), {
    message: "Invalid X handle format",
  });

const FanProfileSchema = z.object({
  email: z.string().email(),
  first_name: z.string().min(1),
  last_name: z.string().optional(),
  x_handle: XHandleSchema.optional(),
  favorite_podcasts: z.array(z.string().min(1)).default([]),
  favorite_speakers: z.array(XHandleSchema).default([]),
});

const FansPayloadSchema = z.object({
  fans: z.array(FanProfileSchema).min(1, "At least one fan is required"),
});

type FanInput = z.infer<typeof FanProfileSchema>;

interface ApifyProfile {
  name?: string;
  desc?: string;
  avatar?: string;
  sub_count?: number;
  status?: string;
}

interface ProfileSnapshot {
  firstName: string | null;
  lastName: string | null;
  imageUrl: string | null;
  xHandle: string | null;
}

const FOLLOWER_THRESHOLD = 10000;
const apifyService = process.env.APIFY_API_TOKEN ? new ApifyService() : null;


export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 15, windowMs: 60000 },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const requester = await getBackendSupabaseUser(req);
  if (!requester?.email || !isDLogosEmail(requester.email)) {
    return res
      .status(403)
      .json(errorResponse("Only dLogos admins can add fans"));
  }

  const parseResult = FansPayloadSchema.safeParse(req.body);
  if (!parseResult.success) {
    const errorMessage = parseResult.error.issues
      .map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`)
      .join("; ");
    return res.status(400).json(errorResponse(errorMessage));
  }

  const supabase = createBackendSupabaseClient(req);
  const fans = parseResult.data.fans as FanInput[];

  // Process all fans in parallel since they're independent
  const processingPromises = fans.map(async (fan, i) => {
    try {
      const rowDetails = await processFanRecord(supabase, fan);

      return {
        index: i + 1,
        email: fan.email,
        success: true,
        ...rowDetails,
      } as RowResult;
    } catch (error) {
      console.error("Fan processing failure:", error);
      return {
        index: i + 1,
        email: fan.email,
        success: false,
        status: "failed",
        message:
          error instanceof Error
            ? error.message
            : "Unexpected error while processing fan",
        errors: [error instanceof Error ? error.message : "Unknown error"],
      } as RowResult;
    }
  });

  const results = await Promise.all(processingPromises);

  // Count successes, failures, and created fan profiles
  let successCount = 0;
  let failureCount = 0;
  let createdProfilesCount = 0;

  for (const result of results) {
    if (result.success) {
      successCount++;
      if (result.status === "created") {
        createdProfilesCount++;
      }
    } else {
      failureCount++;
    }
  }

  return res.status(200).json(
    successResponse({
      summary: {
        total: fans.length,
        success: successCount,
        failed: failureCount,
        profiles_created: createdProfilesCount,
      },
      results,
    }),
  );
}

async function processFanRecord(
  supabase: Supabase,
  fan: FanInput,
): Promise<Omit<RowResult, "index" | "email" | "success">> {
  const errorsList: string[] = [];

  let {
    profileId,
    profileUsername,
    profileXHandle,
    profileFirstName,
    profileLastName,
    profileImageUrl,
    created,
    message: profileMessage,
  } = await insertProfile(supabase, fan);

  try {
    const updatedSnapshot = await enrichFanProfileFromXHandle(
      supabase,
      profileId,
      fan.x_handle,
      {
        firstName: profileFirstName ?? null,
        lastName: profileLastName ?? null,
        imageUrl: profileImageUrl ?? null,
        xHandle: profileXHandle ?? null,
      },
    );

    profileFirstName = updatedSnapshot.firstName;
    profileLastName = updatedSnapshot.lastName;
    profileImageUrl = updatedSnapshot.imageUrl;
    profileXHandle = updatedSnapshot.xHandle;
  } catch (error) {
    console.error("Fan enrichment failure:", error);
    errorsList.push(
      error instanceof Error
        ? `Failed to enrich profile from X: ${error.message}`
        : "Failed to enrich profile from X",
    );
  }

  // if (fan.x_handle) {
  // TODO: Scrape X profile and update profile if needed
  // }

  // Run favorite podcasts and speakers in parallel
  const [podcastSummary, speakerSummary] = await Promise.all([
    addFavoritePodcasts(supabase, profileId, fan.favorite_podcasts),
    addFavoriteSpeakers(supabase, profileId, fan.favorite_speakers),
  ]);

  if (speakerSummary.invalid && speakerSummary.invalid.length > 0) {
    errorsList.push(
      `Skipped invalid speaker handles: ${speakerSummary.invalid.join(", ")}`,
    );
  }

  if (
    speakerSummary.insufficientFollowers &&
    speakerSummary.insufficientFollowers.length > 0
  ) {
    errorsList.push(
      `Skipped speakers below follower threshold (${FOLLOWER_THRESHOLD}): ${speakerSummary.insufficientFollowers.join(", ")}`,
    );
  }

  if (speakerSummary.scrapeFailed && speakerSummary.scrapeFailed.length > 0) {
    errorsList.push(
      `Failed to scrape speaker handles: ${speakerSummary.scrapeFailed.join(", ")}`,
    );
  }

  if (podcastSummary.missing.length > 0) {
    errorsList.push(
      `Podcast slugs not found: ${podcastSummary.missing.join(", ")}`,
    );
  }

  if (speakerSummary.missing.length > 0) {
    errorsList.push(
      `Speaker handles missing in reserved profiles: ${speakerSummary.missing.join(", ")}`,
    );
  }

  const favoritesAdded =
    podcastSummary.added.length > 0 || speakerSummary.added.length > 0;

  const statusMessage = created
    ? favoritesAdded
      ? "Profile created and favorites added"
      : "Profile created (favorites already up to date)"
    : favoritesAdded
      ? "Existing profile — favorites updated"
      : "Existing profile — favorites already up to date";

  return {
    status: created ? "created" : "updated",
    message: statusMessage,
    profileId,
    profileUsername,
    profileXHandle,
    profilePath: buildProfilePath({
      username: profileUsername,
      x_handle: profileXHandle ?? fan.x_handle ?? null,
    }),
    favoritePodcasts: podcastSummary,
    favoriteSpeakers: speakerSummary,
    ...(errorsList.length ? { errors: errorsList } : {}),
  };
}

async function insertProfile(
  supabase: Supabase,
  fan: FanInput,
): Promise<{
  profileId: string;
  profileUsername: string | null;
  profileXHandle: string | null;
  profileFirstName: string | null;
  profileLastName: string | null;
  profileImageUrl: string | null;
  created: boolean;
  message: string;
}> {
  const { email, first_name, last_name } = fan;

  const { data: existingProfile, error: fetchError } = await supabase
    .from("profiles")
    .select("id, first_name, last_name, x_handle, username, image_url")
    .eq("email", email.toLowerCase())
    .maybeSingle();

  if (fetchError) {
    throw new Error(`Failed to check existing profile: ${fetchError.message}`);
  }

  if (existingProfile) {
    // Profile exists - do not update, just return existing profile
    return {
      profileId: existingProfile.id,
      profileUsername: existingProfile.username ?? null,
      profileXHandle: existingProfile.x_handle ?? null,
      profileFirstName: existingProfile.first_name ?? null,
      profileLastName: existingProfile.last_name ?? null,
      profileImageUrl: existingProfile.image_url ?? null,
      created: false,
      message: "Profile already existed",
    };
  }

  const { data: newProfile, error: insertError } = await supabase
    .from("profiles")
    .insert({
      email: email.toLowerCase(),
      first_name,
      last_name,
      node_type: "fan",
      is_public: false,
    })
    .select("id, username, x_handle, first_name, last_name, image_url")
    .single();

  if (insertError || !newProfile) {
    throw new Error(insertError?.message || "Failed to create profile");
  }

  return {
    profileId: newProfile.id,
    profileUsername: newProfile.username ?? null,
    profileXHandle: newProfile.x_handle ?? null,
    profileFirstName: newProfile.first_name ?? null,
    profileLastName: newProfile.last_name ?? null,
    profileImageUrl: newProfile.image_url ?? null,
    created: true,
    message: "Profile created",
  };
}

async function addFavoritePodcasts(
  supabase: Supabase,
  profileId: string,
  requestedSlugs: string[],
): Promise<FavoriteSummary> {
  const normalizedSlugs = Array.from(
    new Set(
      requestedSlugs
        .map((slug) => slug.trim().toLowerCase())
        .filter(Boolean),
    ),
  );

  if (!normalizedSlugs.length) {
    return {
      requested: [],
      added: [],
      alreadyExists: [],
      missing: [],
    };
  }

  const { data: podcasts, error: podcastError } = await supabase
    .from("podcasts")
    .select("id, slug")
    .in("slug", normalizedSlugs);

  if (podcastError) {
    throw new Error(`Failed to fetch podcasts: ${podcastError.message}`);
  }

  const foundSlugs = new Set(podcasts?.map((p) => p.slug) ?? []);
  const missing = normalizedSlugs.filter((slug) => !foundSlugs.has(slug));

  const podcastIds = podcasts?.map((p) => p.id) ?? [];

  if (!podcastIds.length) {
    return {
      requested: normalizedSlugs,
      added: [],
      alreadyExists: [],
      missing,
    };
  }

  const { data: existingFavorites, error: existingError } = await supabase
    .from("podcast_favorites")
    .select("podcast_id")
    .eq("profile_id", profileId)
    .in("podcast_id", podcastIds);

  if (existingError) {
    throw new Error(
      `Failed to fetch existing podcast favorites: ${existingError.message}`,
    );
  }

  const existingIds = new Set(existingFavorites?.map((fav) => fav.podcast_id));
  const toInsert = podcasts!.filter((podcast) => !existingIds.has(podcast.id));

  if (toInsert.length > 0) {
    const insertPayload = toInsert.map((podcast) => ({
      podcast_id: podcast.id,
      profile_id: profileId,
    }));

    const { error: insertError } = await supabase
      .from("podcast_favorites")
      .insert(insertPayload);

    if (insertError) {
      throw new Error(
        `Failed to add favorite podcasts: ${insertError.message}`,
      );
    }
  }

  return {
    requested: normalizedSlugs,
    added: toInsert.map((p) => p.slug),
    alreadyExists: podcasts!
      .filter((podcast) => existingIds.has(podcast.id))
      .map((podcast) => podcast.slug),
    missing,
  };
}

async function addFavoriteSpeakers(
  supabase: Supabase,
  profileId: string,
  requestedHandles: string[],
): Promise<FavoriteSummary> {
  const normalizedHandles = Array.from(
    new Set(
      requestedHandles
        .map((handle) => formatTwitterHandle(handle))
        .filter((handle): handle is string => Boolean(handle)),
    ),
  );

  const invalidHandles = requestedHandles
    .map((handle) => formatTwitterHandle(handle))
    .filter(
      (handle): handle is string =>
        Boolean(handle) && !isValidTwitterHandle(handle),
    );

  const validHandles = normalizedHandles.filter((handle) =>
    isValidTwitterHandle(handle),
  ) as string[];

  if (!validHandles.length) {
    return {
      requested: requestedHandles,
      added: [],
      alreadyExists: [],
      missing: [],
      invalid: invalidHandles,
      insufficientFollowers: [],
      scrapeFailed: [],
    };
  }

  // Check if handles exist as speaker profiles in the profiles table
  // (reserved_profiles rows were merged into profiles with profile_type='reserved').
  const { data: existingProfiles, error: existingProfilesError } = await supabase
    .from("profiles")
    .select("x_handle")
    .in("x_handle", validHandles);

  if (existingProfilesError) {
    throw new Error(
      `Failed to check profiles: ${existingProfilesError.message}`,
    );
  }

  const reservedSet = new Set(
    existingProfiles?.map((profile) => profile.x_handle),
  );
  const insufficientFollowers: string[] = [];
  const scrapeFailed: string[] = [];

  const handlesRequiringScrape = validHandles.filter(
    (handle) => !reservedSet.has(handle),
  );

  for (const handle of handlesRequiringScrape) {
    const ensured = await ensureReservedProfileForHandle(supabase, handle);

    if (ensured === "created" || ensured === "exists") {
      reservedSet.add(handle);
      continue;
    }

    if (ensured === "insufficient_followers") {
      insufficientFollowers.push(handle);
      continue;
    }

    scrapeFailed.push(handle);
  }

  const handlesInReserved = validHandles.filter((handle) =>
    reservedSet.has(handle),
  );
  const stillMissing = validHandles.filter(
    (handle) => !reservedSet.has(handle),
  );

  if (handlesInReserved.length === 0) {
    return {
      requested: requestedHandles,
      added: [],
      alreadyExists: [],
      missing: stillMissing,
      invalid: invalidHandles,
      insufficientFollowers,
      scrapeFailed,
    };
  }

  const { data: existingFavorites, error: existingError } = await supabase
    .from("speaker_favorites")
    .select("x_handle")
    .eq("profile_id", profileId)
    .in("x_handle", handlesInReserved);

  if (existingError) {
    throw new Error(
      `Failed to fetch speaker favorites: ${existingError.message}`,
    );
  }

  const existingHandles = new Set(
    existingFavorites?.map((fav) => fav.x_handle),
  );
  const handlesToInsert = handlesInReserved.filter(
    (handle) => !existingHandles.has(handle),
  );

  if (handlesToInsert.length > 0) {
    const payload = handlesToInsert.map((handle) => ({
      profile_id: profileId,
      x_handle: handle,
    }));

    const { error: insertError } = await supabase
      .from("speaker_favorites")
      .insert(payload);

    if (insertError) {
      throw new Error(
        `Failed to add favorite speakers: ${insertError.message}`,
      );
    }
  }

  return {
    requested: requestedHandles,
    added: handlesToInsert,
    alreadyExists: handlesInReserved.filter((handle) =>
      existingHandles.has(handle),
    ),
    missing: stillMissing,
    invalid: invalidHandles,
    insufficientFollowers,
    scrapeFailed,
  };
}

async function enrichFanProfileFromXHandle(
  supabase: Supabase,
  profileId: string,
  rawHandle?: string | null,
  snapshot?: ProfileSnapshot,
): Promise<ProfileSnapshot> {
  const formattedHandle = formatTwitterHandle(rawHandle);
  const safeSnapshot: ProfileSnapshot = {
    firstName: snapshot?.firstName ?? null,
    lastName: snapshot?.lastName ?? null,
    imageUrl: snapshot?.imageUrl ?? null,
    xHandle: snapshot?.xHandle ?? null,
  };

  if (!formattedHandle) {
    return safeSnapshot;
  }

  const handleWasMissing = !safeSnapshot.xHandle;
  const updates: Record<string, string | null> = {};

  if (!safeSnapshot.xHandle) {
    updates.x_handle = formattedHandle;
    safeSnapshot.xHandle = formattedHandle;
  }

  const needsScrape =
    handleWasMissing ||
    !safeSnapshot.firstName ||
    !safeSnapshot.lastName ||
    !safeSnapshot.imageUrl;

  if (needsScrape) {
    const scrapedProfile = await scrapeXProfile(formattedHandle);

    if (scrapedProfile) {
      const { firstName, lastName } = splitName(scrapedProfile.name);
      const shouldOverwriteNames = handleWasMissing;

      if ((shouldOverwriteNames || !safeSnapshot.firstName) && firstName) {
        updates.first_name = firstName;
        safeSnapshot.firstName = firstName;
      }

      if ((shouldOverwriteNames || !safeSnapshot.lastName) && lastName) {
        updates.last_name = lastName;
        safeSnapshot.lastName = lastName;
      }

      if (!safeSnapshot.imageUrl && scrapedProfile.avatar) {
        const highResAvatar = getHighResTwitterAvatar(scrapedProfile.avatar);
        updates.image_url = highResAvatar;
        safeSnapshot.imageUrl = highResAvatar;
      }
    }
  }

  if (Object.keys(updates).length > 0) {
    const { error } = await supabase
      .from("profiles")
      .update(updates)
      .eq("id", profileId);

    if (error) {
      throw new Error(
        `Failed to update profile with scraped data: ${error.message}`,
      );
    }
  }

  return safeSnapshot;
}

async function ensureReservedProfileForHandle(
  supabase: Supabase,
  handle: string,
): Promise<
  "created" | "exists" | "insufficient_followers" | "scrape_failed" | "no_service"
> {
  if (!apifyService) {
    console.warn(
      `Apify service unavailable, cannot scrape handle ${handle} for reserved profile creation`,
    );
    return "no_service";
  }

  const scrapedProfile = await scrapeXProfile(handle);

  if (!scrapedProfile) {
    return "scrape_failed";
  }

  const followerCount = scrapedProfile.sub_count ?? 0;

  if (followerCount < FOLLOWER_THRESHOLD) {
    return "insufficient_followers";
  }

  const { firstName, lastName } = splitName(scrapedProfile.name);

  const { error: insertError } = await supabase
    .from("profiles")
    .insert({
      x_handle: handle,
      first_name: firstName,
      last_name: lastName,
      bio: scrapedProfile.desc ?? null,
      image_url: await storeXPhoto(
        scrapedProfile.avatar ? getHighResTwitterAvatar(scrapedProfile.avatar) : null,
      ),
      x_follower_count: followerCount,
      profile_type: "reserved",
      node_type: "kol",
    });

  if (insertError) {
    // Treat duplicate key errors as success due to race conditions
    if (insertError.code === "23505") {
      return "exists";
    }

    throw new Error(
      `Failed to insert profile for ${handle}: ${insertError.message}`,
    );
  }

  return "created";
}

async function scrapeXProfile(handle: string): Promise<ApifyProfile | null> {
  if (!apifyService) {
    return null;
  }

  const cleanHandle = handle.replace(/^@/, "");

  if (!cleanHandle) {
    return null;
  }

  try {
    const result = await apifyService.getUserProfile(cleanHandle);

    if (result?.avatar) {
      result.avatar = getHighResTwitterAvatar(result.avatar);
    }

    return result;
  } catch (error) {
    console.error(`Failed to scrape X profile for ${handle}:`, error);
    return null;
  }
}

function splitName(
  fullName?: string | null,
): { firstName: string | null; lastName: string | null } {
  if (!fullName) {
    return { firstName: null, lastName: null };
  }

  const parts = fullName.trim().split(/\s+/).filter(Boolean);

  if (!parts.length) {
    return { firstName: null, lastName: null };
  }

  const [firstName, ...rest] = parts;

  return {
    firstName: firstName ?? null,
    lastName: rest.length ? rest.join(" ") : null,
  };
}

function buildProfilePath({
  username,
  x_handle,
}: {
  username?: string | null;
  x_handle?: string | null;
}): string | null {
  const cleanIdentifier = (identifier?: string | null) => {
    if (!identifier) return null;
    const trimmed = identifier.trim();
    if (!trimmed) return null;
    const withoutAt = trimmed.replace(/^@+/, "");
    const withoutSlashes = withoutAt.replace(/\//g, "");
    return withoutSlashes || null;
  };

  const cleanedUsername = cleanIdentifier(username);
  if (cleanedUsername) {
    return `/profiles/${encodeURIComponent(cleanedUsername)}`;
  }

  const cleanedHandle = cleanIdentifier(x_handle);
  if (cleanedHandle) {
    return `/profiles/${encodeURIComponent(cleanedHandle)}`;
  }

  return null;
}


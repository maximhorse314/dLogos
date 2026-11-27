import { formatTwitterHandle, extractNameFromXHandle, extractTweetId, generateGuestPath } from "@/utils/utils";
import { getOrCreateProfile } from "@/admin-legacy/utils/profileResolver";
import { ApifyService } from "@/services/apify";
import { createConcurrencyLimiter, retryWithBackoff } from "@/utils/asyncQueue";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { deriveSourceFromUrl } from "@/utils/voteSource";
import { normalizeXPostDate, dateFromTweetId } from "@/utils/xPostDate";
import { storeXPhoto } from "@/services/profilePhotoService";
import { submitSeedingEnsure } from "@/services/opsRunner";
import { runInBackground } from "@/admin-legacy/services/opsRunner/runInBackground";
import { nominationTagsSeedRequest } from "@/services/seeding";

export interface TweetDetails {
  created_at: string;
  author_id: string;
  author_username: string;
  text?: string;
}

export interface VoteResult {
  success: boolean;
  error?: string;
  nomineeHandle: string;
  voterHandle: string;
  /** True only when this call created the signature (a duplicate is a success without it). */
  isNew?: boolean;
  /** The new signature (only when this call created it), for the `vote.recorded` side effect. */
  signatureId?: string;
  /** The nominee's profile id, returned by the post-insert update of a new signature. */
  nomineeProfileId?: string;
}

/**
 * Decide what `nomination_signatures.created_at` should be for an imported X vote
 * so the supporters table shows the ORIGINAL post date, not the upload time
 * (BLD-2206).
 *
 * Priority:
 *  1. The X API tweet `created_at` — authoritative; already ISO 8601.
 *  2. The tweet's own Snowflake ID, decoded locally (BLD-2464) — no API call,
 *     so it's available even when the X API is unreachable, rate-limited, or
 *     X_BEARER_TOKEN isn't configured. This is the same timestamp the tweet's
 *     `created_at` is itself derived from.
 *  3. A caller-provided timestamp (CSV `timestamp` column / scraper field),
 *     normalized from whatever human/ISO format it arrived in.
 *
 * Returns `null` when none of the above yields a usable date, in which case
 * the caller leaves the column at its DB default (NOW()).
 */
export function resolveSignatureCreatedAt(
  tweetCreatedAt?: string | null,
  providedTimestamp?: string | null,
  tweetId?: string | null
): string | null {
  return (
    normalizeXPostDate(tweetCreatedAt) ??
    dateFromTweetId(tweetId) ??
    normalizeXPostDate(providedTimestamp)
  );
}

export async function fetchTweetDetailsBatch(tweetIds: string[]): Promise<Map<string, TweetDetails>> {
  const bearerToken = process.env.X_BEARER_TOKEN;

  if (!bearerToken) {
    throw new Error("X_BEARER_TOKEN environment variable is not set");
  }

  if (tweetIds.length === 0) {
    return new Map();
  }

  if (tweetIds.length > 100) {
    throw new Error("Maximum 100 tweet IDs per request");
  }

  const queryParams = {
    ids: tweetIds.join(","),
    // We pull `text` so we can seed nomination_signatures.comment with the
    // original tweet body on admin imports — the supporters table renders
    // that as the voter's comment.
    "tweet.fields": "created_at,text",
    expansions: "author_id",
    "user.fields": "username",
  };

  const baseUrl = "https://api.twitter.com/2/tweets";
  const queryString = new URLSearchParams(queryParams).toString();
  const url = `${baseUrl}?${queryString}`;

  const data = await retryWithBackoff(
    async () => {
      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${bearerToken}`,
          "Content-Type": "application/json",
        },
      });

      if (response.status === 429) {
        const retryAfter = response.headers.get("retry-after");
        const waitMs = retryAfter ? parseInt(retryAfter) * 1000 : 60000;
        const error = new Error(`Twitter API rate limited (429). Retry after ${waitMs}ms`);
        (error as any).status = 429;
        (error as any).retryAfterMs = waitMs;
        throw error;
      }

      if (!response.ok) {
        const errorText = await response.text();
        const error = new Error(`Twitter API error: ${response.status} - ${errorText}`);
        (error as any).status = response.status;
        throw error;
      }

      return response.json();
    },
    {
      maxRetries: 3,
      initialDelayMs: 2000,
      maxDelayMs: 60000,
      isRetryable: (error: unknown) => {
        const status = (error as any)?.status;
        return status === 429 || (status >= 500 && status < 600);
      },
      onRetry: (attempt, error, delayMs) => {
        console.warn(`[X API] Retry attempt ${attempt}, waiting ${delayMs}ms:`, (error as Error).message);
      },
    }
  );

  const results = new Map<string, TweetDetails>();

  if (!data.data || !Array.isArray(data.data)) {
    return results;
  }

  const authorMap = new Map<string, string>();
  if (data.includes?.users) {
    for (const user of data.includes.users) {
      authorMap.set(user.id, user.username);
    }
  }

  for (const tweet of data.data) {
    const authorUsername = authorMap.get(tweet.author_id);
    if (authorUsername) {
      results.set(tweet.id, {
        created_at: tweet.created_at,
        author_id: tweet.author_id,
        author_username: authorUsername,
        text: typeof tweet.text === "string" ? tweet.text : undefined,
      });
    }
  }

  return results;
}

/**
 * Get or create a nominee profile in the profiles table.
 *
 * reserved_profiles is FROZEN and will be DROPPED — all writes go to profiles.
 */
export async function getNominee(
  xHandle: string,
  supabase: any,
  apifyService: ApifyService
): Promise<string> {
  const normalizedHandle = formatTwitterHandle(xHandle) ?? xHandle;

  // Check profiles (reserved_profiles was merged into profiles with profile_type='reserved')
  const { data: existingProfile, error: profileError } = await supabase
    .from("profiles")
    .select("x_handle")
    .eq("x_handle", normalizedHandle)
    .maybeSingle();

  if (profileError) {
    throw new Error(`Failed to check profiles: ${profileError.message}`);
  }

  if (existingProfile) {
    return normalizedHandle;
  }

  const cleanHandle = extractNameFromXHandle(normalizedHandle);
  const apifyData = await retryWithBackoff(
    () => apifyService.getUserProfile(cleanHandle),
    {
      maxRetries: 2,
      initialDelayMs: 5000,
      maxDelayMs: 30000,
      isRetryable: (error: unknown) => {
        const msg = (error as Error)?.message || "";
        return msg.includes("memory limit") || msg.includes("timeout") || msg.includes("ECONNRESET");
      },
      onRetry: (attempt, error, delayMs) => {
        console.warn(`[Apify] Retry attempt ${attempt} for nominee ${cleanHandle}, waiting ${delayMs}ms:`, (error as Error).message);
      },
    }
  );

  if (!apifyData || apifyData.status !== "active" || !apifyData.id) {
    throw new Error(`Failed to scrape nominee profile: ${normalizedHandle}`);
  }

  const followerCount = apifyData.sub_count || null;
  const nodeType = followerCount && followerCount >= 10000 ? "kol" : "fan";

  const { error: createError } = await supabase
    .from("profiles")
    .insert({
      x_handle: normalizedHandle,
      username: cleanHandle,
      first_name: apifyData.name?.split(" ")[0] || null,
      last_name: apifyData.name?.split(" ").slice(1).join(" ") || null,
      bio: apifyData.desc || null,
      image_url: await storeXPhoto(apifyData.avatar?.replace("_normal", "") || null),
      x_follower_count: followerCount,
      profile_type: "reserved",
      node_type: nodeType,
    });

  if (createError) {
    // Race condition: another concurrent request may have created the row
    if (createError.code === "23505") {
      return normalizedHandle;
    }
    throw new Error(`Failed to create nominee profile: ${createError.message}`);
  }

  return normalizedHandle;
}

/**
 * Batch create signatures for multiple nominations.
 * Writes to nomination_signatures table.
 */
export async function createVotesBatch(
  votes: Array<{
    podcastId: string;
    nomineeHandle: string;
    voterHandle: string;
    voterId: string;
    contentUrl?: string | null;
    tweetId?: string | null;
    timestamp?: string | null;
    /**
     * Original tweet body, when the CSV already includes it. Preferred over
     * anything we fetch from the X API — the CSV value is admin-curated and
     * doesn't depend on X API success/rate limits.
     */
    tweetText?: string | null;
  }>,
  supabase: any,
  tweetDetailsMap: Map<string, TweetDetails>,
  options: {
    /**
     * Have a nomination's FIRST vote ask ops-runner to seed its tags, off the response
     * path. A nomination with no votes before this one has no tags yet, so no read is
     * needed, and a nomination that already has votes (and maybe curated tags) is never
     * re-seeded from here.
     */
    seedNominationTags?: boolean;
  } = {}
): Promise<VoteResult[]> {
  // Fail fast: if any vote carries metadata that needs the service-role
  // client (timestamp, contentUrl, non-app source), make sure the env var
  // is available BEFORE we start creating signatures. Otherwise we'd
  // insert rows with created_at=NOW() and then fail the metadata update.
  const needsServiceRole = votes.some(v => v.contentUrl || v.timestamp);
  if (needsServiceRole && !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is not configured. " +
      "Cannot import votes with timestamps or tweet URLs without it."
    );
  }

  const results: VoteResult[] = [];

  for (const vote of votes) {
    try {
      const { data: voterProfile, error: voterError } = await supabase
        .from("profiles")
        .select("id, first_name, last_name, email, x_handle")
        .eq("id", vote.voterId)
        .single();

      if (voterError || !voterProfile) {
        results.push({
          success: false,
          error: `Voter profile not found: ${vote.voterHandle}`,
          nomineeHandle: vote.nomineeHandle,
          voterHandle: vote.voterHandle,
        });
        continue;
      }

      let firstName = voterProfile.first_name;
      let lastName = voterProfile.last_name;
      let email = voterProfile.email;

      if (!firstName || !lastName) {
        // Look up name from profiles (reserved_profiles was merged into profiles)
        const { data: extraProfile } = await supabase
          .from("profiles")
          .select("first_name, last_name")
          .eq("x_handle", formatTwitterHandle(vote.voterHandle)!)
          .maybeSingle();

        firstName = firstName || extraProfile?.first_name || extractNameFromXHandle(vote.voterHandle);
        lastName = lastName || extraProfile?.last_name || ".";
      }

      const username = extractNameFromXHandle(vote.voterHandle);
      email = email || `${username}@imported.dlogos.xyz`;

      const normalizedNominee = formatTwitterHandle(vote.nomineeHandle)!;

      // --- Dedup layer 1: exact signer_id match ---
      const { data: existingBySignerId, error: signerCheckError } = await supabase
        .from("nomination_signatures")
        .select("id")
        .eq("podcast_id", vote.podcastId)
        .eq("x_handle", normalizedNominee)
        .eq("signer_id", vote.voterId)
        .maybeSingle();

      if (signerCheckError) {
        console.error("[voteProcessing] existing-signature check (signer) failed", signerCheckError);
        results.push({
          success: false,
          error: "Failed to check existing signature",
          nomineeHandle: vote.nomineeHandle,
          voterHandle: vote.voterHandle,
        });
        continue;
      }

      if (existingBySignerId) {
        results.push({
          success: true,
          nomineeHandle: vote.nomineeHandle,
          voterHandle: vote.voterHandle,
        });
        continue;
      }

      // --- Dedup layer 2: email match ---
      const { data: existingByEmail, error: emailCheckError } = await supabase
        .from("nomination_signatures")
        .select("id")
        .eq("podcast_id", vote.podcastId)
        .eq("x_handle", normalizedNominee)
        .eq("email", email)
        .maybeSingle();

      if (emailCheckError) {
        console.error("[voteProcessing] existing-signature check (email) failed", emailCheckError);
        results.push({
          success: false,
          error: "Failed to check existing signature",
          nomineeHandle: vote.nomineeHandle,
          voterHandle: vote.voterHandle,
        });
        continue;
      }

      if (existingByEmail) {
        results.push({
          success: true,
          nomineeHandle: vote.nomineeHandle,
          voterHandle: vote.voterHandle,
        });
        continue;
      }

      // --- Dedup layer 3: same tweet URL already used for this nomination ---
      // Catches cross-profile duplicates (e.g. user signed organically then
      // the same tweet gets imported via CSV with a different profile).
      if (vote.contentUrl) {
        const { data: existingByContentUrl } = await supabase
          .from("nomination_signatures")
          .select("id")
          .eq("podcast_id", vote.podcastId)
          .eq("x_handle", normalizedNominee)
          .eq("content_url", vote.contentUrl)
          .limit(1);

        if (existingByContentUrl && existingByContentUrl.length > 0) {
          results.push({
            success: true,
            nomineeHandle: vote.nomineeHandle,
            voterHandle: vote.voterHandle,
          });
          continue;
        }
      }

      // NOTE: profiles.x_handle has a UNIQUE constraint, so one x_handle
      // can only map to one profile row. Cross-profile dedup (same person
      // with multiple profile rows) can't be caught by x_handle lookup.
      // The remaining gap is: user signs organically with email-only auth
      // (no x_handle on profile), then same person appears in CSV import.
      // That requires profile merging, which is a separate effort.

      // Validate tweet author if tweet URL provided
      let tweetCreatedAt: string | null = null;
      // CSV-provided text wins over X API text. Falls back to X API below if
      // the CSV didn't include a tweet_text column for this row.
      let tweetText: string | null = vote.tweetText?.trim() || null;
      if (vote.tweetId && tweetDetailsMap.has(vote.tweetId)) {
        const tweetDetails = tweetDetailsMap.get(vote.tweetId)!;
        const voterUsername = extractNameFromXHandle(vote.voterHandle).toLowerCase();
        const tweetAuthorUsername = tweetDetails.author_username.toLowerCase();

        if (voterUsername !== tweetAuthorUsername) {
          results.push({
            success: false,
            error: `Tweet author (@${tweetDetails.author_username}) does not match voter (@${voterUsername})`,
            nomineeHandle: vote.nomineeHandle,
            voterHandle: vote.voterHandle,
          });
          continue;
        }

        tweetCreatedAt = tweetDetails.created_at;
        if (!tweetText) {
          tweetText = tweetDetails.text?.trim() || null;
        }
      }

      // Create signature using RPC.
      // Only append a last initial when the last name actually starts with a
      // letter — otherwise the sentinel "." fallback below produces display
      // names like "Colin .." (initial "." + trailing ".").
      const resolvedFirstName = firstName || extractNameFromXHandle(vote.voterHandle);
      const lastInitial = lastName && /^[A-Za-z]/.test(lastName)
        ? lastName.charAt(0).toUpperCase()
        : null;
      const displayName = lastInitial
        ? `${resolvedFirstName} ${lastInitial}.`
        : resolvedFirstName;
      const { data: signatureResult, error: createError } = await supabase.rpc(
        "create_nomination_signature",
        {
          p_podcast_id: vote.podcastId,
          p_x_handle: normalizedNominee,
          p_signer_id: vote.voterId,
          p_first_name: resolvedFirstName,
          p_last_name: lastName || ".",
          p_email: email,
          p_display_name: displayName,
          p_is_public: true,
          p_comment: null,
          p_ip_hash: null,
          p_referrer_code: null,
        }
      );

      if (createError) {
        if (createError.code === "23505" || createError.message?.includes("duplicate") || createError.message?.includes("unique")) {
          results.push({
            success: true,
            nomineeHandle: vote.nomineeHandle,
            voterHandle: vote.voterHandle,
          });
          continue;
        }
        throw new Error(createError.message);
      }

      if (!signatureResult || signatureResult.length === 0) {
        throw new Error("Failed to create signature - no result returned");
      }

      const signatureId = signatureResult[0].id;
      // The RPC reports a signature it found rather than created as is_new: false.
      const isNew = signatureResult[0].is_new !== false;
      // Position on this nomination (MAX + 1 per podcast and nominee): 1 is its first vote.
      const isFirstVote = isNew && signatureResult[0].signature_number === 1;
      let nomineeProfileId: string | undefined;

      // Update with metadata. Use the service-role client because admin
      // authorization is verified at the route entry (dLogos email check in
      // add-voters.ts / API-key check in external/upload-votes.ts). Using the
      // caller's JWT here was relying on the "Admin update for signatures"
      // RLS policy — any admin whose email didn't end @dlogos.xyz would have
      // silently failed the metadata write, leaving source='app' and
      // content_url=NULL despite a valid tweetUrl being supplied.
      // Source is derived from the content URL's domain (x.com → "x",
      // reddit.com → "reddit", etc. — see utils/voteSource.ts). Every vote on
      // this path is an admin/external import, never an organic in-app vote, so
      // an unknown or missing URL falls back to "admin" (not "app"). This keeps
      // admin-added votes distinct from organic app votes — only votes made
      // from within the app are tagged "app" (→ dLogos badge); admin imports
      // with an x.com URL stay "x" (→ X badge).
      const derivedSource = deriveSourceFromUrl(vote.contentUrl);
      const source = derivedSource === "app" ? "admin" : derivedSource;
      const updateData: Record<string, any> = { source };

      if (vote.contentUrl) {
        updateData.content_url = vote.contentUrl;
      }

      // Persist the ORIGINAL X post date (BLD-2206): the X API tweet date wins,
      // else the date decoded from the tweet's own Snowflake ID (BLD-2464),
      // else the caller-provided timestamp, normalized to ISO so a
      // human-format value ("10:51 PM · Nov 16 2025") doesn't silently fail
      // the DB write.
      const resolvedCreatedAt = resolveSignatureCreatedAt(tweetCreatedAt, vote.timestamp, vote.tweetId);
      if (resolvedCreatedAt) {
        updateData.created_at = resolvedCreatedAt;
      }

      // Seed the comment with the original tweet body so it shows up in the
      // supporters table. We only got here because the RPC just inserted this
      // row with p_comment=null, so there's nothing to overwrite — the
      // "never overwrite an existing comment" guarantee comes from the fact
      // that we never touch this column on an already-existing signature
      // (those rows hit the dedup early-returns above).
      if (tweetText) {
        updateData.comment = tweetText;
      }

      if (Object.keys(updateData).length > 1 || updateData.source !== "app") {
        const serviceSupabase = createBackendServiceRoleClient();
        // Returning nominee_profile_id costs nothing extra on this write, and is the id a
        // nomination-tags seed needs (see options.seedNominationTags).
        const { data: updated, error: updateError } = await serviceSupabase
          .from("nomination_signatures")
          .update(updateData)
          .eq("id", signatureId)
          .select("nominee_profile_id")
          .maybeSingle();
        nomineeProfileId = updated?.nominee_profile_id ?? undefined;

        if (updateError) {
          // Surface the failure to the caller — previously swallowed.
          console.error("Error updating signature metadata:", {
            signatureId,
            updateData,
            error: updateError,
          });
          results.push({
            success: false,
            error: "Signature created but metadata update failed",
            nomineeHandle: vote.nomineeHandle,
            voterHandle: vote.voterHandle,
          });
          continue;
        }
      }

      results.push({
        success: true,
        nomineeHandle: vote.nomineeHandle,
        voterHandle: vote.voterHandle,
        isNew,
        nomineeProfileId,
        ...(isNew ? { signatureId } : {}),
      });

      if (options.seedNominationTags && isFirstVote && nomineeProfileId) {
        runInBackground(submitSeedingEnsure(nominationTagsSeedRequest(vote.podcastId, nomineeProfileId, normalizedNominee)));
      }
    } catch (error) {
      // The detail (Twitter API text, driver errors) stays in the log; the
      // per-vote result crosses the network.
      console.error("[voteProcessing] vote failed", error);
      results.push({
        success: false,
        error: "Vote could not be processed",
        nomineeHandle: vote.nomineeHandle,
        voterHandle: vote.voterHandle,
      });
    }
  }

  return results;
}

/**
 * Pre-flight batch check of existing profiles.
 * Returns a profile cache and set of handles already in profiles to minimize Apify calls.
 *
 * reserved_profiles is FROZEN and will be DROPPED — all lookups go through profiles only.
 * Any reserved_profiles rows that existed were merged into profiles (profile_type='reserved').
 */
export async function prefetchProfiles(
  allHandles: string[],
  supabase: any
): Promise<{
  profileCache: Map<string, { handle: string; id: string }>;
  existingReservedHandles: Set<string>;
}> {
  const profileCache = new Map<string, { handle: string; id: string }>();

  const { data: existingProfiles } = await supabase
    .from("profiles")
    .select("id, x_handle")
    .in("x_handle", allHandles);

  if (existingProfiles) {
    for (const p of existingProfiles) {
      profileCache.set(p.x_handle, { handle: p.x_handle, id: p.id });
    }
  }

  // existingReservedHandles now mirrors profileCache (reserved rows live in profiles).
  // We return the same set so callers that check existingReservedHandles still work
  // without requiring a separate code change in resolveNomineesAndVoters.
  const existingReservedHandles = new Set<string>(profileCache.keys());

  return { profileCache, existingReservedHandles };
}

/**
 * Process nominees and voters with concurrency limit (max 3 concurrent Apify calls).
 * Returns sets/maps of successfully resolved nominees and voters.
 */
export async function resolveNomineesAndVoters(
  uniqueNominees: Set<string>,
  uniqueVoters: Set<string>,
  profileCache: Map<string, { handle: string; id: string }>,
  existingReservedHandles: Set<string>,
  supabase: any,
  apifyService: ApifyService
): Promise<{
  successfulNominees: Set<string>;
  voterData: Map<string, { handle: string; id: string }>;
}> {
  const limit = createConcurrencyLimiter(3);
  const successfulNominees = new Set<string>();
  const voterData = new Map<string, { handle: string; id: string }>();

  const nomineePromises = Array.from(uniqueNominees).map((nomineeHandle) =>
    limit(async () => {
      try {
        if (existingReservedHandles.has(nomineeHandle)) {
          successfulNominees.add(nomineeHandle);
          return;
        }
        if (profileCache.has(nomineeHandle)) {
          successfulNominees.add(nomineeHandle);
          return;
        }
        await getNominee(nomineeHandle, supabase, apifyService);
        successfulNominees.add(nomineeHandle);
      } catch (error) {
        console.error(`Error processing nominee ${nomineeHandle}:`, error);
      }
    })
  );

  const voterPromises = Array.from(uniqueVoters).map((voterHandle) =>
    limit(async () => {
      try {
        if (profileCache.has(voterHandle)) {
          voterData.set(voterHandle, profileCache.get(voterHandle)!);
          return;
        }
        const data = await getOrCreateProfile(voterHandle, supabase, apifyService);
        profileCache.set(voterHandle, data);
        voterData.set(voterHandle, data);
      } catch (error) {
        console.error(`Error processing voter ${voterHandle}:`, error);
      }
    })
  );

  await Promise.allSettled([...nomineePromises, ...voterPromises]);

  return { successfulNominees, voterData };
}

/**
 * Nomination page paths for the successful votes in a batch, on the nominee's
 * profile slug (canonical). One lookup resolves every handle; a handle with no
 * slug keeps the handle path (resolved only by the App Router guest page; see docs/tech-debt.md).
 */
export async function nominationUrlsFor(
  supabase: any,
  podcastSlug: string,
  results: Array<{ success: boolean; nomineeHandle: string }>
): Promise<string[]> {
  const handles = Array.from(
    new Set(
      results
        .filter((r) => r.success)
        .map((r) => formatTwitterHandle(r.nomineeHandle))
        .filter((h): h is string => !!h)
    )
  );
  if (handles.length === 0) return [];

  const { data, error } = await supabase.from("profiles").select("x_handle, slug").in("x_handle", handles);
  if (error) console.error("[nominationUrlsFor] slug lookup failed:", error.message);
  const slugByHandle = new Map<string, string | null>(
    (data ?? []).map((p: { x_handle: string; slug: string | null }) => [p.x_handle, p.slug])
  );

  const urls = new Set<string>();
  for (const handle of handles) {
    const path = generateGuestPath(podcastSlug, { slug: slugByHandle.get(handle), x_handle: handle });
    if (path) urls.add(path);
  }
  return Array.from(urls);
}

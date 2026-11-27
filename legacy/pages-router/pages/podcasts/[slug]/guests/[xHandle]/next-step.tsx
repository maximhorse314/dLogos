"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/router";
import { GetServerSideProps } from "next";
import Head from "next/head";
import Link from "next/link";
import { PodcastImage } from "@/components/ui/PodcastImage";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ArrowLeft } from "lucide-react";
import {
	Podcast,
	PodcastNomination,
} from "@/interfaces/podcast";
import { CrossVoteSection } from "@/components/podcast/CrossVoteSection";
import { OtherNomineesSection } from "@/components/podcast/OtherNomineesSection";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { UserIdentity } from "@/interfaces/petition";
import {
	formatTwitterHandle,
	isValidTwitterHandle,
	generateDisplayName,
	transformDbToPodcast,
	getInitials,
	getAvatarImageUrl,
	sanitizeForSerialization,
} from "@/utils/utils";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import { useAuthState } from "@/hooks/useAuthState";
import { getProxiedImageUrl } from "@/utils/imageProxy";

interface NextStepPageProps {
	podcast: Podcast | null;
	guest: UserIdentity | null;
	emergingPodcasts: Podcast[];
	otherNominees: PodcastNomination[];
	error: string | null;
}

interface RouteParams {
	slug: string;
	xHandle: string;
}

function validateRouteParams(params: any): RouteParams | null {
	const { slug, xHandle } = params || {};

	if (!slug || !xHandle) {
		return null;
	}

	const slugStr = Array.isArray(slug) ? slug[0] : slug;
	const xHandleStr = Array.isArray(xHandle) ? xHandle[0] : xHandle;

	if (!slugStr || !xHandleStr) {
		return null;
	}

	return { slug: slugStr, xHandle: xHandleStr };
}

function createErrorProps(error: string): NextStepPageProps {
	return {
		podcast: null,
		guest: null,
		emergingPodcasts: [],
		otherNominees: [],
		error
	};
}

export const getServerSideProps: GetServerSideProps<NextStepPageProps> = async (context) => {
	const routeParams = validateRouteParams(context.params);
	if (!routeParams) {
		return {
			props: createErrorProps("Missing required parameters"),
		};
	}

	const { slug, xHandle: rawIdentifier } = routeParams;
	const { query } = context;

	// ── Phase 7: slug-canonical routing ────────────────────────────────────────
	const resolvedProfile = await resolveNomineeIdentifier(rawIdentifier);
	if (!resolvedProfile) {
		return { props: createErrorProps("Guest not found") };
	}

	const paramLower = rawIdentifier.toLowerCase();
	if (paramLower !== resolvedProfile.slug) {
		const passthrough = new URLSearchParams();
		for (const [k, v] of Object.entries(query)) {
			if (k === "slug" || k === "xHandle") continue;
			if (Array.isArray(v)) { passthrough.set(k, v[0]); } else if (v) { passthrough.set(k, v); }
		}
		const qs = passthrough.toString();
		const destination = `/podcasts/${slug}/guests/${resolvedProfile.slug}/next-step${qs ? `?${qs}` : ""}`;
		return { redirect: { destination, permanent: true } };
	}

	const formattedHandle = resolvedProfile.x_handle;
	// ───────────────────────────────────────────────────────────────────────────

	try {
		const supabase = createBackendSupabaseClient();

		// 1. Get podcast by slug
		const { data: podcastData, error: podcastError } = await supabase
			.from("podcasts")
			.select("id, name, slug, image_url")
			.eq("slug", slug)
			.single();

		if (podcastError || !podcastData) {
			return {
				props: createErrorProps("Podcast not found"),
			};
		}

		const podcast: Podcast = {
			...transformDbToPodcast(podcastData),
			image_url: getProxiedImageUrl(podcastData.image_url),
		};

		// 2. Check if the nominee was nominated for the podcast.
		// X-less nominees (no x_handle): check nomination_signatures by profile FK.
		let hasNomination = false;
		if (formattedHandle) {
			const { data: votesCountData, error: votesCountError } = await supabase
				.rpc("get_podcast_nomination_votes_count", {
					p_podcast_id: podcastData.id,
					p_x_handle: formattedHandle,
				});
			hasNomination = !votesCountError && votesCountData && votesCountData > 0;
		} else {
			const { count } = await supabase
				.from("nomination_signatures")
				.select("id", { count: "exact", head: true })
				.eq("podcast_id", podcastData.id)
				.eq("nominee_profile_id", resolvedProfile.id);
			hasNomination = (count ?? 0) > 0;
		}

		if (!hasNomination) {
			return { props: createErrorProps("Guest nomination not found") };
		}

		const guest: UserIdentity = {
			id: resolvedProfile.id,
			first_name: resolvedProfile.first_name,
			last_name: resolvedProfile.last_name,
			x_handle: resolvedProfile.x_handle,
			bio: resolvedProfile.bio,
			image_url: resolvedProfile.image_url,
		} as UserIdentity;

		// 4. Get emerging podcasts (featured list used on podcasts index page)
		let emergingPodcasts: Podcast[] = [];

		const { data: featuredPodcasts, error: featuredError } = await supabase
			.from("podcasts")
			.select("id, name, slug, image_url, description")
			.gt("spotify_rank", 0)
			.order("spotify_rank")
			.limit(4);

		if (featuredError || !featuredPodcasts) {
			return {
				props: createErrorProps("Failed to fetch featured podcasts"),
			};
		}

		emergingPodcasts = (featuredPodcasts as Podcast[]).filter((pod: Podcast) => pod.id !== podcast.id).slice(0, 3);

		// 5. Get other nominees for this podcast using RPC function (exclude current guest)
		const { data: otherNomineesData } = await supabase
			.rpc("get_podcast_nomination_votes", {
				p_podcast_id: podcast.id,
				p_group_by_voter: false,
				p_nominations_per_page: 4, // Get more to filter out current guest
				p_include_podcast: false,
				p_include_votes: false,
			});

		const otherNominees: PodcastNomination[] = (otherNomineesData || [])
			.filter((nom: PodcastNomination) => !formattedHandle || nom.x_handle?.toLowerCase() !== formattedHandle.toLowerCase())
			.slice(0, 3);

		// Sanitize objects to replace undefined with null for JSON serialization
		const sanitizedPodcast = sanitizeForSerialization(podcast);
		const sanitizedGuest = sanitizeForSerialization(guest);
		const sanitizedEmergingPodcasts = emergingPodcasts.map(p => sanitizeForSerialization(p));
		const sanitizedOtherNominees = otherNominees.map(n => sanitizeForSerialization(n));

		return {
			props: {
				podcast: sanitizedPodcast,
				guest: sanitizedGuest,
				emergingPodcasts: sanitizedEmergingPodcasts,
				otherNominees: sanitizedOtherNominees,
				error: null,
			},
		};
	} catch (error) {
		console.error("Error in getServerSideProps:", error);
		return {
			props: createErrorProps("Failed to load page data"),
		};
	}
};

export default function NextStepPage({ podcast, guest, emergingPodcasts, otherNominees, error }: NextStepPageProps) {
	const router = useRouter();
	const { userInfo, userSignedIn } = useAuthState();
	const [showAuthDialog, setShowAuthDialog] = useState(false);

	const displayName = guest ? generateDisplayName(guest) : "";
	const guestImage = getAvatarImageUrl(guest?.image_url) || "";
	const formattedXHandle = guest?.x_handle || null;

	const handleAuthRequired = useCallback(() => {
		setShowAuthDialog(true);
	}, []);

	if (error || !podcast || !guest) {
		return (
			<div className="container mx-auto px-4 py-8">
				<div className="max-w-3xl mx-auto text-center py-16 bg-card rounded-lg border border-border">
					<h2 className="text-2xl font-bold text-red-500 mb-4">{error || "Failed to load page"}</h2>
					<Button asChild>
						<Link href="/podcasts">Back to Podcasts</Link>
					</Button>
				</div>
			</div>
		);
	}

	const pageTitle = `What's next after voting for ${displayName}? | dLogos`;
	const pageDescription = `You voted for ${displayName} on ${podcast.name}! Discover more podcasts where ${displayName} should appear and other guests to support.`;

	return (
		<>
			<Head>
				<title>{pageTitle}</title>
				<meta name="title" content={pageTitle} />
				<meta name="description" content={pageDescription} />
				<meta name="robots" content="noindex, follow" />
			</Head>

			<div className="container mx-auto px-4 py-8 md:py-12">
				<div className="max-w-7xl mx-auto">
					{/* Back Button */}
					<div className="mb-6">
						<Button
							variant="ghost"
							size="sm"
							onClick={() => router.back()}
							className="gap-2"
						>
							<ArrowLeft className="h-4 w-4" />
							Back
						</Button>
					</div>

					{/* Header Section */}
					<div className="text-center mb-12">
						<h1 className="text-3xl md:text-4xl font-bold mb-4 text-foreground">
							Where else should <span className="bg-gradient-to-r from-yellow-400 via-yellow-500 to-yellow-600 bg-clip-text text-transparent">{displayName}</span> appear?
						</h1>
						<p className="text-lg text-muted-foreground max-w-2xl mx-auto">
							Help amplify {displayName}&apos;s voice across the podcast landscape. Vote for which shows should feature them next!
						</p>
					</div>

					{/* Nomination preview hero */}
					<section className="mb-12">
						<div className="relative py-2 sm:py-3 md:py-4">
							<div className="flex flex-row items-center justify-center gap-2 sm:gap-3 md:gap-4">
								{/* Nominee Profile */}
								<div className="relative group/nominee flex flex-col items-center hover:scale-105 transition-transform duration-200 flex-shrink-0">
									<div className="relative">
										<div className="absolute -inset-1 sm:-inset-1.5 bg-gradient-to-r from-yellow-400 via-yellow-500 to-yellow-600 rounded-full blur-md opacity-75 group-hover/nominee:opacity-100 transition duration-300 animate-pulse"></div>
										<div className="relative bg-white dark:bg-[#0e0b16] p-0.5 rounded-full">
											<Avatar className="h-14 w-14 sm:h-16 sm:w-16 md:h-20 md:w-20">
												<AvatarImage src={guestImage} alt={displayName} className="object-cover" />
												<AvatarFallback className="text-sm sm:text-base md:text-lg font-semibold bg-yellow-100 dark:bg-yellow-200 text-yellow-700 dark:text-yellow-800">
													{getInitials(displayName)}
												</AvatarFallback>
											</Avatar>
										</div>
										<div className="absolute -bottom-0.5 -right-0.5 bg-blue-500 text-white rounded-full p-0.5 sm:p-1 shadow-lg border-2 border-white dark:border-gray-100">
											<svg
												xmlns="http://www.w3.org/2000/svg"
												viewBox="0 0 20 20"
												fill="currentColor"
												className="w-2.5 h-2.5 sm:w-3 sm:h-3"
											>
												<path
													fillRule="evenodd"
													d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
													clipRule="evenodd"
												/>
											</svg>
										</div>
									</div>
									<div className="mt-1.5 sm:mt-2 text-center min-w-0 max-w-20 sm:max-w-24 md:max-w-28">
										<div className="bg-yellow-100 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded px-1.5 py-0.5 sm:rounded-lg sm:px-2 sm:py-1 text-yellow-800 dark:text-yellow-200 font-semibold text-xs truncate">
											{displayName}
										</div>
									</div>
								</div>

								{/* Connection Arrow */}
								<div className="flex flex-col items-center justify-center flex-shrink-0 px-1 sm:px-2">
									<div className="animate-bounce">
										<svg
											className="w-4 h-4 sm:w-5 sm:h-5 md:w-6 md:h-6 text-foreground"
											fill="currentColor"
											viewBox="0 0 20 20"
										>
											<path
												fillRule="evenodd"
												d="M10.293 3.293a1 1 0 011.414 0l6 6a1 1 0 010 1.414l-6 6a1 1 0 01-1.414-1.414L14.586 11H3a1 1 0 110-2h11.586l-4.293-4.293a1 1 0 010-1.414z"
												clipRule="evenodd"
											/>
										</svg>
									</div>
								</div>

								{/* Podcast */}
								<div className="relative group/podcast flex flex-col items-center hover:scale-105 transition-transform duration-200 flex-shrink-0">
									<div className="relative">
										<div className="absolute -inset-1 sm:-inset-1.5 rounded-lg blur-md opacity-75 group-hover/podcast:opacity-100 transition duration-300 animate-pulse" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}></div>
										<div className="relative bg-white dark:bg-[#0e0b16] p-0.5 rounded-md sm:rounded-lg">
											<PodcastImage
												src={podcast.image_url || "/images/default-podcast.png"}
												alt={podcast.name}
												width={80}
												height={80}
												className="h-14 w-14 sm:h-16 sm:w-16 md:h-20 md:w-20 rounded-sm sm:rounded-md object-cover"
											/>
										</div>
									</div>
									<div className="mt-1.5 sm:mt-2 text-center min-w-0 max-w-20 sm:max-w-24 md:max-w-28">
										<div className="bg-purple-100 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800 rounded px-1.5 py-0.5 sm:rounded-lg sm:px-2 sm:py-1 text-purple-800 dark:text-purple-200 font-semibold text-xs truncate">
											{podcast.name}
										</div>
									</div>
								</div>
							</div>
						</div>
					</section>

					{/* Top Section - Same guest on different podcasts */}
					<CrossVoteSection
						emergingPodcasts={emergingPodcasts}
						nomineeDisplayName={displayName}
						formattedXHandle={formattedXHandle}
						guestImageUrl={guestImage}
					/>

					{/* Divider Section */}
					<div className="text-center mb-12 mt-16">
						<h2 className="text-3xl md:text-4xl font-bold mb-4 text-foreground">
							More voices on <span className="bg-gradient-to-r from-dld-violet to-dld-violetLight bg-clip-text text-transparent">{podcast.name}</span>
						</h2>
						<p className="text-lg text-muted-foreground max-w-2xl mx-auto">
							These nominees are heating up the leaderboard. Help them reach the host&apos;s radar!
						</p>
					</div>

					{/* Bottom Section - Different guests on same podcast */}
					<OtherNomineesSection
						otherNominees={otherNominees}
						podcast={podcast}
					/>

					{/* CTA Section */}
					<div className="flex flex-col sm:flex-row justify-center gap-4 pt-12 border-t border-border">
						<Button asChild variant="outline" size="lg">
							<Link href={`/podcasts/${podcast.slug}`}>
								Back to {podcast.name}
							</Link>
						</Button>
						<Button asChild size="lg">
							<Link href="/podcasts">
								Explore All Podcasts
							</Link>
						</Button>
					</div>
				</div>
			</div>

			{/* Authentication Dialog */}
			<AuthenticationDialog
				open={showAuthDialog}
				onOpenChange={setShowAuthDialog}
				onComplete={() => {
					setShowAuthDialog(false);
				}}
			/>
		</>
	);
}

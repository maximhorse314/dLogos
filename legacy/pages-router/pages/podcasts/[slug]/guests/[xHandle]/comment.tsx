"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/router";
import { GetServerSideProps } from "next";
import Head from "next/head";
import Image from "next/image";
import Link from "next/link";
import { PodcastImage } from "@/components/ui/PodcastImage";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { ReloadIcon } from "@radix-ui/react-icons";
import { ChevronLeft, ArrowUp } from "lucide-react";
import { useAuthState } from "@/hooks/useAuthState";
import { toast } from "@/components/ui/use-toast";
import { captureEvent } from "@/utils/analytics";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PodcastBase, PodcastNomination, PodcastNominationVote } from "@/interfaces/podcast";
import { getProxiedImageUrl } from "@/utils/imageProxy";
import {
	formatTwitterHandle,
	isValidTwitterHandle,
	generateDisplayName,
	getAvatarImageUrl,
	getInitials,
	generateGuestPath,
	transformDbToPodcast,
	sanitizeForSerialization,
} from "@/utils/utils";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import { usePodcastNominationVotes } from "@/hooks/usePodcastNominationVotes";
import { UserIdentity } from "@/interfaces/petition";

interface CommentPageProps {
	podcast: PodcastBase | null;
	guest: UserIdentity | null;
	votes?: PodcastNominationVote[];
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

function createErrorProps(error: string): CommentPageProps {
	return {
		podcast: null,
		guest: null,
		votes: undefined,
		error,
	};
}

export const getServerSideProps: GetServerSideProps<CommentPageProps> = async (
	context,
) => {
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
		const destination = `/podcasts/${slug}/guests/${resolvedProfile.slug}/comment${qs ? `?${qs}` : ""}`;
		return { redirect: { destination, permanent: true } };
	}

	const formattedHandle = resolvedProfile.x_handle;
	// ───────────────────────────────────────────────────────────────────────────

	try {
		const supabase = createBackendSupabaseClient();

		// Get podcast data
		const { data: podcastData, error: podcastError } = await supabase
			.from("podcasts")
			.select("id, name, slug, description, image_url, seo_image_url")
			.eq("slug", slug)
			.single();

		if (podcastError || !podcastData) {
			return {
				props: createErrorProps("Podcast not found"),
			};
		}

		const podcast: PodcastBase = {
			...transformDbToPodcast(podcastData),
			image_url: getProxiedImageUrl(podcastData.image_url),
		};

		// Verify that nominations exist for this nominee and podcast.
		// X-less nominees (no x_handle): check nomination_signatures by profile FK.
		let hasNomination = false;
		if (formattedHandle) {
			const { data: votesCountData, error: votesCountError } = await supabase
				.rpc("get_podcast_nomination_votes_count", {
					p_podcast_id: podcast.id,
					p_x_handle: formattedHandle,
				});
			hasNomination = !votesCountError && votesCountData && votesCountData > 0;
		} else {
			const { count } = await supabase
				.from("nomination_signatures")
				.select("id", { count: "exact", head: true })
				.eq("podcast_id", podcast.id)
				.eq("nominee_profile_id", resolvedProfile.id);
			hasNomination = (count ?? 0) > 0;
		}

		if (!hasNomination) {
			return {
				props: {
					podcast: sanitizeForSerialization(podcast),
					guest: null,
					votes: undefined,
					error: "Guest nomination not found",
				},
			};
		}

		const guest: UserIdentity = {
			first_name: resolvedProfile.first_name,
			last_name: resolvedProfile.last_name,
			x_handle: resolvedProfile.x_handle,
			// Thread slug so the client-side share redirect can build the correct
			// URL even for X-less nominees (no x_handle).
			slug: resolvedProfile.slug,
			bio: resolvedProfile.bio,
			image_url: resolvedProfile.image_url,
		} as UserIdentity;

		// Get last 10 votes with voter details (X-less nominees: skip, return empty)
		const { data: votesData, error: votesError } = formattedHandle
			? await supabase.rpc("get_podcast_votes", {
					p_podcast_id: podcast.id,
					p_x_handle: formattedHandle,
					p_include_podcast: false,
					p_include_nominee: false,
					p_nominee_profile_id: resolvedProfile.id,
				})
			: { data: [], error: null };

		const votes: PodcastNominationVote[] = votesData as PodcastNominationVote[] || [];

		// Sanitize objects to replace undefined with null for JSON serialization
		const sanitizedPodcast = sanitizeForSerialization(podcast);
		const sanitizedGuest = sanitizeForSerialization(guest);
		const sanitizedVotes = sanitizeForSerialization(votes);

		return {
			props: {
				podcast: sanitizedPodcast,
				guest: sanitizedGuest,
				votes: sanitizedVotes,
				error: null,
			},
		};
	} catch (error) {
		console.error("Error in getServerSideProps:", error);
		return {
			props: createErrorProps("Failed to load data"),
		};
	}
};

export default function PodcastVoteCommentPage({
	podcast,
	guest,
	votes: initialVotes,
	error,
}: CommentPageProps) {
	const { userInfo, isLoaded: isAuthLoaded } = useAuthState();
	const router = useRouter();
	const [showAllComments, setShowAllComments] = useState(false);
	// TODO: Upvote functionality - needs backend implementation
	// const [upvotedComments, setUpvotedComments] = useState<Set<string>>(new Set());

	const displayName = guest ? generateDisplayName(guest) : "";
	const guestPath = podcast
		? generateGuestPath(podcast.slug, { slug: guest?.slug, x_handle: guest?.x_handle }) || ""
		: "";

	// Use the hook to get votes with comments and update functionality
	// The hook will use initialVotes from SSR as fallback while fetching
	const { votes: myVotes, updateVote, isLoading: isLoadingMyVotes } = usePodcastNominationVotes({
		podcastId: podcast?.id,
		xHandle: guest?.x_handle,
		checkVoter: true,
		includePodcast: false,
		includeNominee: false,
		includeVoter: false,
		onVoteSuccess: () => {
			// Track comment submission
			captureEvent("podcast_v1:vote_comment_submit", {
				podcast_id: podcast!.id,
				nominee_x_handle: guest!.x_handle,
				comment_length: comment.length,
				has_comment: comment.trim().length > 0,
				user_id: userInfo?.id,
				source: "vote_comment_page",
			});

			// Redirect to share page — slug-first, works for X-less nominees.
			router.push(`${guestPath}/share`);
		}
	});

	const { votes, isLoading: isLoadingVotes } = usePodcastNominationVotes({
		podcastId: podcast?.id,
		xHandle: guest?.x_handle,
		includePodcast: false,
		includeNominee: false,
		fallbackVotes: initialVotes,
	});

	// Set comment from user's existing vote, default to empty string
	const [comment, setComment] = useState(myVotes?.[0]?.comment || "");

	// Update comment when myVotes changes (after hook loads)
	useEffect(() => {
		if (myVotes?.[0]?.comment) {
			setComment(myVotes[0].comment);
		}
	}, [myVotes]);
	
	// Handle error states
	if (error || !podcast || !guest) {
		return (
			<div className="max-w-3xl mx-auto text-center py-16 px-4">
				<div className="bg-card/80 backdrop-blur-xl rounded-xl border border-dld-white/10 p-8 shadow-lg">
					<h2 className="text-2xl font-bold text-red-500 dark:text-red-400 mb-4">
						{error || "Failed to load comment page"}
					</h2>
					<p className="text-muted-foreground mb-6">
						There was an error loading this page.
					</p>
					<Button
						onClick={() => router.push("/podcasts")}
						className="bg-gradient-to-r from-dld-violet to-dld-violetLight hover:from-dld-violet/90 hover:to-dld-violetLight/90 text-white shadow-md hover:shadow-lg transition-all duration-200"
					>
						Back to Podcasts
					</Button>
				</div>
			</div>
		);
	}


	const handleSkip = () => {
		// Track skip action
		captureEvent("podcast_v1:vote_comment_skip", {
			podcast_id: podcast!.id,
			nominee_x_handle: guest!.x_handle,
			user_id: userInfo?.id,
			source: "vote_comment_page",
		});

		// Redirect to share page — slug-first, works for X-less nominees.
		router.push(`${guestPath}/share`);
	};

	// TODO: Upvote functionality - needs backend implementation
	// const handleUpvoteToggle = (commentId: string, source: string) => {
	//     const isCurrentlyUpvoted = upvotedComments.has(commentId);
	//     
	//     setUpvotedComments((prev) => {
	//         const newSet = new Set(prev);
	//         if (isCurrentlyUpvoted) {
	//             newSet.delete(commentId);
	//         } else {
	//             newSet.add(commentId);
	//         }
	//         return newSet;
	//     });
	//
	//     captureEvent("podcast_v1:vote_comment_like", {
	//         podcast_id: podcast.id,
	//         nominee_id: guest.id,
	//         comment_id: commentId,
	//         source,
	//         action: isCurrentlyUpvoted ? "remove" : "add",
	//     });
	//
	//     // This would require a new API endpoint for vote comment likes
	// };

	// SEO data
	const baseUrl =
		process.env.NEXT_PUBLIC_SITE_URL ||
		process.env.NEXT_PUBLIC_BASE_URL ||
		"https://dlogos.xyz";
	const pageTitle = `Share your thoughts about ${displayName} on ${podcast.name} | dLogos`;
	const pageDescription = `Add your voice to the ${displayName} nomination for ${podcast.name}. Share why you think this would be a valuable conversation.`;

	return (
		<>
			<Head>
				<title>{pageTitle}</title>
				<meta name="title" content={pageTitle} />
				<meta name="description" content={pageDescription} />
				<meta name="viewport" content="width=device-width, initial-scale=1" />
			</Head>

			<div className="max-w-4xl mx-auto px-4 py-6">
				{/* Progress Steps */}
				{/* Back Button */}
				<Button
					variant="ghost"
					size="sm"
					onClick={() => router.back()}
					className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors"
				>
					<ChevronLeft className="h-4 w-4" />
					Back
				</Button>

				<div className="mb-8">
					<div className="px-4 lg:px-6 mb-6">
						<div className="flex items-center justify-center gap-1 md:gap-4">
							{/* Step 1 - Vote */}
							<button
								onClick={() => router.push(guestPath || `/podcasts/${podcast.slug}`)}
								className="flex items-center gap-2 cursor-pointer hover:opacity-100 transition-opacity"
							>
								<div className="w-[1.4rem] h-[1.4rem] rounded-full flex items-center justify-center shadow-md bg-dld-violet dark:bg-dld-violet text-white opacity-50 hover:opacity-70">
									<svg
										xmlns="http://www.w3.org/2000/svg"
										className="h-3 w-3"
										fill="none"
										viewBox="0 0 24 24"
										stroke="currentColor"
										strokeWidth={2}
									>
										<path
											strokeLinecap="round"
											strokeLinejoin="round"
											d="M5 13l4 4L19 7"
										/>
									</svg>
								</div>
								<span className="text-sm hidden lg:inline text-dld-violet dark:text-dld-violetLight opacity-80 hover:opacity-100">
									Vote
								</span>
							</button>

							{/* Line between steps 1 and 2 */}
							<hr className="w-12 md:w-24 border-t-2 border-dld-violet dark:border-dld-violet" />

							{/* Step 2 - Comment */}
							<div className="flex items-center gap-2 transition-all duration-200 group relative cursor-default">
								<div className="w-[1.4rem] h-[1.4rem] rounded-full flex items-center justify-center border-2 border-dld-violet dark:border-dld-violet text-dld-violet dark:text-dld-violetLight shadow-md">
									<span className="text-xs font-semibold">2</span>
								</div>
								<span className="text-sm hidden lg:inline font-bold text-dld-violet dark:text-dld-violetLight">
									Comment
								</span>
							</div>

							{/* Line between steps 2 and 3 */}
							<hr className="w-12 md:w-24 border-t-2 border-border/40" />

							{/* Step 3 - Share */}
							<button
								onClick={() => router.push(`${guestPath}/share`)}
								className="flex items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity"
							>
								<div className="w-[1.4rem] h-[1.4rem] rounded-full flex items-center justify-center border-2 border-border/40 text-muted-foreground hover:border-dld-violetLight hover:text-dld-violetLight transition-colors">
									<span className="text-xs">3</span>
								</div>
								<span className="text-sm hidden lg:inline text-muted-foreground hover:text-dld-violetLight transition-colors">
									Share
								</span>
							</button>
						</div>
					</div>
				</div>

				<div className="text-center mb-2">
					<h1 className="text-3xl font-bold mb-4 text-foreground">Tell us why you voted!</h1>
					<p className="text-lg text-muted-foreground max-w-xl mx-auto">
						Your comment helps podcast hosts understand why this guest would be valuable.
					</p>
				</div>

				{/* Nomination preview hero */}
				<section className="">
					<div className="relative py-2 sm:py-3 md:py-4">
						<div className="flex flex-row items-center justify-center gap-2 sm:gap-3 md:gap-4">
							{/* Nominee Profile */}
							<div className="relative group/nominee flex flex-col items-center hover:scale-105 transition-transform duration-200 flex-shrink-0">
								<div className="relative">
									<div className="absolute -inset-1 sm:-inset-1.5 bg-gradient-to-r from-yellow-400 via-yellow-500 to-yellow-600 rounded-full blur-md opacity-75 group-hover/nominee:opacity-100 transition duration-300 animate-pulse"></div>
									<div className="relative bg-white dark:bg-[#0e0b16] p-0.5 rounded-full">
										<Avatar className="h-14 w-14 sm:h-16 sm:w-16 md:h-20 md:w-20">
											<AvatarImage src={guest?.image_url} alt={displayName} className="object-cover" />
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

				<div className="space-y-8">
					{/* Main Content */}
					<div className="max-w-3xl mx-auto">
						<div className="bg-card/80 backdrop-blur-xl rounded-xl border border-dld-white/10 shadow-lg">
							<div className="p-2 sm:p-4 pb-0">
								<Textarea
									id="comment"
									placeholder={`I think ${displayName} would bring valuable insights about...`}
									value={comment}
									onChange={(e) => setComment(e.target.value)}
									className="min-h-[100px] resize-none bg-background/50 border-border/60 dark:border-dld-violet/40 focus:border-dld-violet/50"
									maxLength={500}
								/>
								<div className="mt-2 flex justify-end">
									<span className="text-xs sm:text-sm text-muted-foreground font-medium">{comment.length}/500</span>
								</div>
							</div>

							<div className="px-6 sm:px-8 pb-4 sm:pb-6 pt-3">
								<div className="flex flex-col gap-3 items-center">
									<Button
										onClick={() => updateVote(comment.trim())}
										disabled={isLoadingMyVotes}
										className="w-full max-w-sm bg-gradient-to-r from-dld-violet to-dld-violetLight hover:from-dld-violet/90 hover:to-dld-violetLight/90 text-white shadow-md hover:shadow-lg transition-all duration-200"
									>
										{isLoadingMyVotes ? (
											<>
												<ReloadIcon className="mr-2 h-4 w-4 animate-spin" />
												Saving...
											</>
										) : (
											"Continue to share"
										)}
									</Button>
								</div>
							</div>
						</div>
					</div>

					{/* Comments Section */}
					<div className="w-full max-w-3xl mx-auto">
						<div className="bg-card/80 backdrop-blur-xl rounded-xl border-2 border-dld-violet/40 dark:border-dld-violet/40 shadow-lg">
							<div className="p-6 sm:p-8">
								<div className="flex items-start justify-between gap-3 mb-4 pb-4 border-b border-border/40">
									<div>
										<h3 className="text-lg font-semibold text-foreground">Recent comments</h3>
										<p className="text-xs sm:text-sm text-muted-foreground mt-1">
											Signals from supporters backing this nomination.
										</p>
									</div>
									<button
										type="button"
										onClick={() => setShowAllComments(true)}
										className="text-xs sm:text-sm font-medium text-dld-violet dark:text-dld-violetLight underline underline-offset-4 hover:text-dld-violet dark:hover:text-dld-violetLight transition-colors whitespace-nowrap"
									>
										View all
									</button>
								</div>

								<div className="space-y-6">
									{votes?.length === 0 ? (
										<div className="text-center py-8 text-muted-foreground">
											<p className="text-sm">No comments yet. Be the first to share why you voted!</p>
										</div>
									) : (
										votes?.slice(0, 3).map((vote: PodcastNominationVote, index: number) => {
											const voterName = generateDisplayName(vote.voter);
											const voterHandle = vote.voter?.x_handle || vote.voter?.username ? `@${vote.voter?.x_handle?.replace("@", "") || vote.voter?.username}` : null;

											return (
												<div key={vote.id}>
													{index > 0 && <hr className="border-border/40 my-6" />}
													<div className="flex items-start gap-3 sm:gap-4">
														<HexagonVoterAvatar
															src={getAvatarImageUrl(vote.voter?.image_url)}
															alt={voterName}
															initials={getInitials(voterName)}
															size="lg"
														/>
														<div className="space-y-1 flex-1 min-w-0">
															<div className="flex items-center gap-2 text-sm sm:text-base">
																<span className="font-semibold text-foreground">{voterName}</span>
																{voterHandle && (
																	<span className="text-xs sm:text-sm text-muted-foreground">{voterHandle}</span>
																)}
																{/* {voteComment.isNominator && (
																	<span className="text-xs bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400 px-2 py-0.5 rounded-full">
																		Nominator
																	</span>
																)} */}
															</div>
															<p className="text-xs sm:text-sm leading-relaxed text-muted-foreground">
																&ldquo;{vote.comment}&rdquo;
															</p>
														</div>
														{/* TODO: Upvote button - needs backend implementation
                                                        <button
                                                            type="button"
                                                            onClick={() => handleUpvoteToggle(voteComment.id, "vote_comment_sidebar")}
                                                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 dark:focus-visible:ring-purple-700 transition-all duration-200 flex-shrink-0 ${upvotedComments.has(voteComment.id)
                                                                ? "bg-emerald-100 dark:bg-emerald-900/30 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-200 dark:hover:bg-emerald-900/50"
                                                                : "border-border/60 text-dld-violet dark:text-dld-violetLight hover:bg-purple-50 dark:hover:bg-purple-950/50"
                                                                }`}
                                                        >
                                                            <ArrowUp className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                                                            <span>0</span>
                                                        </button>
                                                        */}
													</div>
												</div>
											);
										})
									)}
								</div>
							</div>
						</div>
					</div>

					{/* Skip for now button */}
					<div className="flex justify-center mt-8">
						<Button
							variant="ghost"
							onClick={handleSkip}
							disabled={isLoadingMyVotes}
							className="w-full max-w-md text-gray-400 hover:text-gray-500 hover:bg-muted/50 transition-colors"
						>
							Skip for now
						</Button>
					</div>
				</div>
			</div>

			{/* All Comments Modal */}
			<Dialog open={showAllComments} onOpenChange={setShowAllComments}>
				<DialogContent className="max-w-3xl max-h-[85vh] sm:max-h-[80vh] overflow-y-auto bg-card/95 backdrop-blur-xl border-dld-white/10 sm:top-[50%] sm:left-[50%] sm:translate-x-[-50%] sm:translate-y-[-50%] top-auto bottom-0 left-0 right-0 translate-x-0 translate-y-0 rounded-t-2xl sm:rounded-2xl data-[state=open]:slide-in-from-bottom sm:data-[state=open]:slide-in-from-bottom-0">
					<DialogHeader>
						<DialogTitle className="text-xl font-bold text-foreground">All comments</DialogTitle>
					</DialogHeader>

					<div className="space-y-6 mt-4">
						{votes?.length === 0 ? (
							<div className="text-center py-8 text-muted-foreground">
								<p className="text-sm">No comments yet. Be the first to share why you voted!</p>
							</div>
						) : (
							votes?.map((vote: PodcastNominationVote, index: number) => {
								const voterName = generateDisplayName(vote.voter);
								const voterHandle = vote.voter?.x_handle || vote.voter?.username ? `@${vote.voter?.x_handle?.replace("@", "") || vote.voter?.username}` : null;

								return (
									<div key={vote.id}>
										{index > 0 && <hr className="border-border/40 my-6" />}
										<div className="flex items-start gap-3 sm:gap-4">
											<HexagonVoterAvatar
												src={getAvatarImageUrl(vote.voter?.image_url)}
												alt={voterName}
												initials={getInitials(voterName)}
												size="lg"
											/>
											<div className="space-y-1 flex-1 min-w-0">
												<div className="flex items-center gap-2 text-sm sm:text-base">
													<span className="font-semibold text-foreground">{voterName}</span>
													{voterHandle && (
														<span className="text-xs sm:text-sm text-muted-foreground">{voterHandle}</span>
													)}
													{/* {voteComment.isNominator && (
														<span className="text-xs bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400 px-2 py-0.5 rounded-full">
															Nominator
														</span>
													)} */}
												</div>
												<p className="text-xs sm:text-sm leading-relaxed text-muted-foreground">
													&ldquo;{vote.comment}&rdquo;
												</p>
											</div>
											{/* TODO: Upvote button - needs backend implementation
                                            <button
                                                type="button"
                                                onClick={() => handleUpvoteToggle(voteComment.id, "vote_comment_modal")}
                                                className={`inline-flex items-center gap-1.5 rounded-full border px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 dark:focus-visible:ring-purple-700 transition-all duration-200 flex-shrink-0 ${upvotedComments.has(voteComment.id)
                                                    ? "bg-emerald-100 dark:bg-emerald-900/30 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-200 dark:hover:bg-emerald-900/50"
                                                    : "border-border/60 text-dld-violet dark:text-dld-violetLight hover:bg-purple-50 dark:hover:bg-purple-950/50"
                                                    }`}
                                            >
                                                <ArrowUp className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                                                <span>0</span>
                                            </button>
                                            */}
										</div>
									</div>
								);
							})
						)}
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
}




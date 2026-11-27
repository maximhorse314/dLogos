import React, { useState, useEffect, useMemo, useCallback } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { TooltipProvider } from "@/components/ui/tooltip";
import { FavoriteButton } from "@/components/FavoriteButton";
import { V3ResponsiveModal } from "@/components/v3";
import { GlassCard } from "@/components/v3";
import { Search, Headphones, X, Loader2 } from "lucide-react";
import { Podcast } from "@/interfaces/podcast";
import { usePodcastFavorite } from "@/hooks/usePodcastFavorite";
import { useAuthState } from "@/hooks/useAuthState";
import useSWR from "swr";
import { SWR_KEYS } from "@/utils/swrKeys";

import Image from "next/image";
const fetcher = async (url: string) => {
	const response = await fetch(url);
	if (!response.ok) {
		throw new Error(`HTTP error! status: ${response.status}`);
	}
	return response.json();
};

const stripHtml = (html: string): string => {
	if (!html) return "";
	return html.replace(/<[^>]*>/g, "").trim();
};

interface AddFavoritePodcastModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onFavoriteAdded?: () => void;
}

interface PodcastCardProps {
	podcast: Podcast;
	onFavoriteToggle?: () => void;
}

const PodcastCard: React.FC<PodcastCardProps> = ({ podcast, onFavoriteToggle }) => {
	const { isFavorited, isLoading, toggleFavorite } = usePodcastFavorite(podcast.id);

	const handleFavoriteClick = useCallback((e: React.MouseEvent) => {
		e.preventDefault();
		e.stopPropagation();
		toggleFavorite(podcast.name);
		onFavoriteToggle?.();
	}, [toggleFavorite, onFavoriteToggle, podcast.name]);

	return (
		<GlassCard className="relative p-4">
			<div className="flex items-start gap-3">
				<div className="w-14 h-14 rounded-lg overflow-hidden flex-shrink-0 p-[2px]" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}>
					{podcast.image_url ? (
						<Image
							src={podcast.image_url}
							alt={podcast.name || "Podcast"}
							width={56}
							height={56}
							sizes="56px"
							className="w-full h-full object-cover rounded-[5px]"
						/>
					) : (
						<div className="w-full h-full rounded-[5px] bg-dld-violet/10 flex items-center justify-center">
							<Headphones className="w-6 h-6 text-dld-violet" />
						</div>
					)}
				</div>

				<div className="flex-1 min-w-0 pr-8">
					<h3 className="font-semibold text-sm text-gray-900 dark:text-white line-clamp-2 mb-1">
						{podcast.name || "Unnamed Podcast"}
					</h3>

					{podcast.description && (
						<p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2 mb-2">
							{stripHtml(podcast.description)}
						</p>
					)}

					<div className="flex items-center gap-2">
						{podcast.total_episodes_count && (
							<Badge variant="secondary" className="text-xs bg-gray-100 dark:bg-dld-white/[0.05] text-gray-600 dark:text-gray-400 border-0">
								{podcast.total_episodes_count} episodes
							</Badge>
						)}

						{podcast.categories && podcast.categories.length > 0 && (
							<Badge variant="outline" className="text-xs border-dld-violet/30 text-dld-violet">
								{podcast.categories[0]}
							</Badge>
						)}
					</div>
				</div>

				<div className="absolute top-3 right-3">
					<FavoriteButton
						handleClick={handleFavoriteClick}
						isLoading={isLoading}
						isFavorited={isFavorited}
					/>
				</div>
			</div>
		</GlassCard>
	);
};

const PodcastCardSkeleton: React.FC = () => (
	<GlassCard hover={false} className="p-4">
		<div className="flex items-start gap-3">
			<Skeleton className="w-14 h-14 rounded-lg" />
			<div className="flex-1 space-y-2">
				<Skeleton className="h-4 w-3/4" />
				<Skeleton className="h-3 w-full" />
				<Skeleton className="h-3 w-1/2" />
				<div className="flex gap-2">
					<Skeleton className="h-5 w-16" />
					<Skeleton className="h-5 w-12" />
				</div>
			</div>
			<Skeleton className="w-6 h-6 rounded" />
		</div>
	</GlassCard>
);

export const AddFavoritePodcastModal: React.FC<AddFavoritePodcastModalProps> = ({
	open,
	onOpenChange,
	onFavoriteAdded
}) => {
	const [searchTerm, setSearchTerm] = useState("");
	const [debouncedSearchTerm, setDebouncedSearchTerm] = useState("");

	useEffect(() => {
		const timer = setTimeout(() => {
			setDebouncedSearchTerm(searchTerm);
		}, 300);
		return () => clearTimeout(timer);
	}, [searchTerm]);

	const podcastsParams = useMemo(() => {
		const params: Record<string, any> = {
			limit: 10,
			sortBy: "popularity"
		};
		if (debouncedSearchTerm.trim()) {
			params.search = debouncedSearchTerm.trim();
		}
		return params;
	}, [debouncedSearchTerm]);

	const {
		data: podcastsData,
		error: podcastsError,
		isLoading: isPodcastsLoading,
		mutate: mutatePodcasts
	} = useSWR(
		open ? SWR_KEYS.podcasts(podcastsParams) : null,
		fetcher,
		{
			revalidateOnFocus: false,
			revalidateOnReconnect: false,
			dedupingInterval: 30000,
			errorRetryCount: 1
		}
	);

	const podcasts: Podcast[] = podcastsData?.success ? (podcastsData.data?.podcasts || []).slice(0, 10) : [];

	const handleSearchChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
		setSearchTerm(e.target.value);
	}, []);

	const clearSearch = useCallback(() => {
		setSearchTerm("");
		setDebouncedSearchTerm("");
	}, []);

	const handleFavoriteToggle = useCallback(() => {
		onFavoriteAdded?.();
		setTimeout(() => {
			mutatePodcasts();
		}, 100);
	}, [onFavoriteAdded, mutatePodcasts]);

	useEffect(() => {
		if (!open) {
			setSearchTerm("");
			setDebouncedSearchTerm("");
		}
	}, [open]);

	const isSearching = debouncedSearchTerm.trim().length > 0 && isPodcastsLoading;

	const handleClose = useCallback(() => {
		onOpenChange(false);
	}, [onOpenChange]);

	return (
		<V3ResponsiveModal
			isOpen={open}
			onClose={handleClose}
			title="Add Favorite Podcasts"
			maxWidth="max-w-2xl xl:max-w-4xl"
		>
			<TooltipProvider>
				<div className="flex flex-col px-6 pb-6" style={{ maxHeight: "calc(80vh - 80px)", minHeight: "300px" }}>
					{/* Search Bar */}
					<div className="relative mb-4 flex-shrink-0">
						<Search className="absolute left-4 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400 dark:text-gray-600" />
						<input
							type="text"
							placeholder="Search for podcasts..."
							value={searchTerm}
							onChange={handleSearchChange}
							className="w-full h-11 pl-11 pr-10 rounded-lg bg-white dark:bg-dld-white/[0.04] border border-gray-200 dark:border-dld-white/10 text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-600 text-sm focus:outline-none focus:ring-2 focus:ring-dld-violet/30 transition-colors"
						/>
						{searchTerm && (
							<Button
								variant="ghost"
								size="sm"
								onClick={clearSearch}
								className="absolute right-2 top-1/2 transform -translate-y-1/2 h-8 w-8 p-0 hover:bg-gray-200 dark:hover:bg-dld-white/[0.05]"
							>
								<X className="w-4 h-4 text-gray-500" />
							</Button>
						)}
					</div>

					{/* Header */}
					<div className="flex items-center justify-between mb-4 flex-shrink-0">
						<div className="flex items-center gap-2">
							<h3 className="text-sm font-medium text-gray-500 dark:text-gray-400">
								{debouncedSearchTerm.trim()
									? `Search results for "${debouncedSearchTerm}"`
									: "Popular Podcasts"
								}
							</h3>
							{isSearching && (
								<Loader2 className="w-4 h-4 animate-spin text-dld-violet" />
							)}
						</div>
						{podcasts.length > 0 && (
							<Badge className="bg-dld-violet/10 text-dld-violet border-0">
								{podcasts.length} podcast{podcasts.length !== 1 ? "s" : ""}
							</Badge>
						)}
					</div>

					{/* Scrollable Content */}
					<div className="flex-1 overflow-y-auto custom-scrollbar min-h-0 pr-2 -mr-2">
						{isPodcastsLoading && !podcasts.length ? (
							<div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pr-2">
								{Array.from({ length: 6 }).map((_, index) => (
									<PodcastCardSkeleton key={index} />
								))}
							</div>
						) : podcastsError ? (
							<div className="text-center py-8 pr-2">
								<div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-dld-violet/10 flex items-center justify-center">
									<Headphones className="w-8 h-8 text-dld-violet/50" />
								</div>
								<p className="text-gray-500 dark:text-gray-400 mb-3">Failed to load podcasts. Please try again.</p>
								<Button
									variant="outline"
									size="sm"
									onClick={() => mutatePodcasts()}
									className="border-dld-violet/30 text-dld-violet hover:bg-dld-violet/10"
								>
									Retry
								</Button>
							</div>
						) : podcasts.length === 0 ? (
							<div className="text-center py-8 pr-2">
								<div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-dld-violet/10 flex items-center justify-center">
									<Headphones className="w-8 h-8 text-dld-violet/50" />
								</div>
								<p className="text-gray-500 dark:text-gray-400">
									{debouncedSearchTerm.trim()
										? "No podcasts found. Try a different search term."
										: "No podcasts available at the moment."
									}
								</p>
							</div>
						) : (
							<div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-4 pr-2">
								{podcasts.map((podcast) => (
									<PodcastCard
										key={podcast.id}
										podcast={podcast}
										onFavoriteToggle={handleFavoriteToggle}
									/>
								))}
							</div>
						)}
					</div>

					{/* Footer */}
					<div className="flex justify-end gap-2 pt-4 mt-4 border-t border-gray-200 dark:border-dld-white/10 flex-shrink-0">
						<Button
							onClick={handleClose}
							className="bg-dld-violet hover:bg-dld-violet/90 text-white border-0"
						>
							Done
						</Button>
					</div>
				</div>
			</TooltipProvider>
		</V3ResponsiveModal>
	);
};

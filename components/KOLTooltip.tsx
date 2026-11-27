import React from "react";
import { useRouter } from "next/router";
import { createPortal } from "react-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Wand2, ChevronRight } from "lucide-react";
import { UserIdentity } from "@/interfaces/petition";
import { PodcastNomination } from "@/interfaces/podcast";
import { generateDisplayName, generateProfileUrl, initialsFromName } from "@/utils/utils";
import { imageUrlOr } from "@/lib/images/renderable";

import Image from "next/image";
interface KOLTooltipProps {
	nominee: PodcastNomination;
	isVisible: boolean;
	onMouseEnter?: () => void;
	onMouseLeave?: () => void;
	// Add position props to position the tooltip relative to the trigger element
	position?: { x: number; y: number };
}

export const KOLTooltip: React.FC<KOLTooltipProps> = ({ 
	nominee, 
	isVisible, 
	onMouseEnter, 
	onMouseLeave,
	position = { x: 0, y: 0 }
}) => {
	const router = useRouter();
	const profile: UserIdentity = nominee.nominee as UserIdentity;
	const displayName = generateDisplayName(profile);
	const [failedImageSrc, setFailedImageSrc] = React.useState<string | null>(null);
	const imageBroken = !!profile?.image_url && failedImageSrc === profile?.image_url;

	const voteCount = nominee.votes_count || 0;

	// Truncate bio for tooltip display
	const truncatedBio = profile?.bio && profile.bio.length > 100
		? `${profile.bio.substring(0, 100)}...`
		: profile?.bio;

	const profileUrl = generateProfileUrl(profile);

	const handleViewProfile = () => {
		if (profileUrl) {
			router.push(profileUrl);
		}
	};

	// Only render if visible and we're in the browser
	if (!isVisible || typeof window === "undefined") {
		return null;
	}

	const tooltipContent = (
		<div
			className="fixed z-[99999] transition-all duration-200 pointer-events-auto"
			style={{ 
				left: `${position.x}px`,
				top: `${position.y - 10}px`, // Reduced offset to minimize gap
				transform: "translate(-50%, -100%)", // Center horizontally and position above
				width: "280px",
				paddingBottom: "8px" // Add padding to cover gap between avatar and tooltip
			}}
			onMouseEnter={onMouseEnter}
			onMouseLeave={onMouseLeave}
		>
			<Card className="shadow-2xl border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900
				transition-all duration-200 hover:shadow-3xl backdrop-blur-sm bg-opacity-95 dark:bg-opacity-95">
				<CardContent className="p-4 space-y-3">
					{/* Header with avatar and basic info */}
					<div className="flex items-start space-x-3">
						{/* Gold Ring Avatar */}
						<div className="relative w-12 h-12 flex-shrink-0">
							<div className="absolute inset-0 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] shadow-md">
								<div className="w-full h-full rounded-full bg-white dark:bg-gray-900 p-[2px]">
									{profile?.image_url && !imageBroken ? (
										<Image
											width={48}
											height={48}
											sizes="48px"
											src={imageUrlOr(profile.image_url)}
											alt={displayName}
											className="w-full h-full object-cover rounded-full"
											onError={() => setFailedImageSrc(profile?.image_url ?? null)}
										/>
									) : (
										<div className="w-full h-full rounded-full bg-gradient-to-br from-amber-900/30 to-amber-800/20 flex items-center justify-center text-sm font-bold text-dld-goldInk">
											{initialsFromName(displayName)}
										</div>
									)}
								</div>
							</div>
						</div>
						<div className="flex-1 min-w-0">
							<h4 className="font-semibold text-gray-900 dark:text-white text-sm leading-tight truncate">
								{displayName}
							</h4>
							{profile?.x_handle && (
								<p className="text-xs text-blue-600 dark:text-blue-400 mt-0.5 font-medium">
									{profile.x_handle}
								</p>
							)}
						</div>
					</div>

					{/* Bio section */}
					{truncatedBio && (
						<div className="space-y-2">
							<p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
								{truncatedBio}
							</p>
						</div>
					)}

					{/* Vote count */}
					<div className="flex items-center justify-center bg-amber-50 dark:bg-amber-900/20 rounded-lg py-2 px-3">
						<div className="flex items-center space-x-2">
							<Wand2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
							<span className="text-sm font-semibold text-amber-700 dark:text-amber-300">
								{voteCount.toLocaleString()} vote{voteCount !== 1 ? "s" : ""}
							</span>
						</div>
					</div>


					{/* Bottom section with clickable button */}
					<div className="border-t border-gray-100 dark:border-gray-800 pt-3">
						{profileUrl && (
							<Button
								onClick={handleViewProfile}
								variant="outline"
								size="sm"
								className="w-full"
							>
								View Profile
								<ChevronRight className="w-3 h-3 ml-1.5" />
							</Button>
						)}
						{!profileUrl && (
							<p className="text-xs text-gray-500 dark:text-gray-500 text-center">
								Click avatar to view details
							</p>
						)}
					</div>
				</CardContent>

				{/* Arrow pointing down with better positioning */}
				<div className="absolute top-full left-1/2 transform -translate-x-1/2 -translate-y-px">
					<div className="w-0 h-0 border-l-[6px] border-r-[6px] border-t-[6px] border-l-transparent border-r-transparent border-t-white dark:border-t-gray-900"></div>
				</div>
			</Card>
		</div>
	);

	// Render the tooltip using a portal to the document body
	return createPortal(tooltipContent, document.body);
};

import React from "react";
import { useRouter } from "next/router";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Heart, ChevronRight, DollarSign } from "lucide-react";
import { PetitionSignature } from "@/interfaces/petition";
import {
	generateDisplayName, 
	formatCurrency,
	generateProfileUrl,
} from "@/utils/utils";

interface FanTooltipProps {
	signature: PetitionSignature;
	isVisible: boolean;
	onMouseEnter?: () => void;
	onMouseLeave?: () => void;
}

export const FanTooltip: React.FC<FanTooltipProps> = ({ signature, isVisible, onMouseEnter, onMouseLeave }) => {
	const router = useRouter();

	const displayName = signature.display_name || generateDisplayName(signature.signer);

	// Truncate comment for tooltip display
	const truncatedComment = signature.comment && signature.comment.length > 80
		? `${signature.comment.substring(0, 80)}...`
		: signature.comment;

	// Create a mock profile object for generateProfileUrl
	// Try to use available profile data to generate URL
	const mockProfile = (signature.signer?.username || signature.signer?.x_handle) ? {
		username: signature.signer?.username,
		first_name: signature.signer?.first_name,
		last_name: signature.signer?.last_name,
		x_handle: signature.signer?.x_handle
	} : null;

	const profileUrl = mockProfile ? generateProfileUrl(mockProfile) : null;

	const handleViewProfile = (e?: React.MouseEvent) => {
		if (e) {
			e.preventDefault();
			e.stopPropagation();
		}
		if (profileUrl) {
			router.push(profileUrl);
		}
	};

	const handleCardClick = (e: React.MouseEvent) => {
		// Only navigate if clicking on the card itself, not interactive elements
		if (e.target === e.currentTarget || (e.target as HTMLElement).closest(".tooltip-content")) {
			handleViewProfile(e);
		}
	};

	return (
		<div
			className={`absolute -top-4 left-1/2 transform -translate-x-1/2 -translate-y-full z-[9999] transition-all duration-200 ${isVisible ? "opacity-100 scale-100 pointer-events-auto" : "opacity-0 scale-95 pointer-events-none"
				}`}
			style={{ width: "280px" }}
			onMouseEnter={onMouseEnter}
			onMouseLeave={onMouseLeave}
		>
			<Card
				className={`shadow-2xl border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 transition-all duration-200 ${profileUrl ? "cursor-pointer hover:shadow-3xl hover:border-blue-300 dark:hover:border-blue-600" : " "}`}
				onClick={profileUrl ? handleCardClick : undefined}
			>
				<CardContent className="p-4 tooltip-content">
					{/* Header with avatar and basic info */}
					<div className="flex items-center gap-3 mb-3">
						<Avatar className="w-12 h-12 ring-2 ring-blue-100 dark:ring-blue-900">
							<AvatarImage
								src={signature.signer?.image_url || ""}
								alt={displayName}
								className="object-cover"
							/>
							<AvatarFallback className="bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 font-semibold">
								{displayName.split(" ").map(n => n[0]).join("")}
							</AvatarFallback>
						</Avatar>
						<div className="flex-1 min-w-0">
							<h3 className="font-semibold text-sm text-gray-900 dark:text-gray-100 truncate">
								{displayName}
							</h3>
							{signature.signer?.x_handle && (
								<p className="text-xs text-blue-600 dark:text-blue-400 truncate">
									{signature.signer?.x_handle}
								</p>
							)}
						</div>
					</div>

					{/* Comment section */}
					{truncatedComment && (
						<div className="mb-3">
							<p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed italic">
								{truncatedComment}
							</p>
						</div>
					)}

					{/* Stats section */}
					<div className="flex items-center justify-center gap-2 mb-3">
						<Heart className="w-3 h-3 text-red-500" />
						<span className="text-xs font-medium text-gray-700 dark:text-gray-300">
							Supporter
						</span>
						{signature.amount && Number(signature.amount) > 0 && (
							<>
								<span className="text-xs text-gray-400">•</span>
								<div className="flex items-center gap-1">
									<DollarSign className="w-3 h-3 text-green-500" />
									<span className="text-xs font-medium text-gray-700 dark:text-gray-300">
										{formatCurrency(signature.amount)}
									</span>
								</div>
							</>
						)}
					</div>

					{/* Bottom section with clickable button */}
					<div className="border-t border-gray-100 dark:border-gray-800 pt-3">
						{profileUrl && (
							<div className="space-y-2">
								<Button
									onClick={handleViewProfile}
									variant="outline"
									size="sm"
									className="w-full h-8 text-xs font-medium border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/20 hover:border-blue-300 dark:hover:border-blue-700 transition-all duration-200"
								>
									View Profile
									<ChevronRight className="w-3 h-3 ml-1.5" />
								</Button>
								<p className="text-xs text-gray-400 dark:text-gray-500 text-center">
									or click anywhere on this card
								</p>
							</div>
						)}
						{!profileUrl && (
							<p className="text-xs text-gray-500 dark:text-gray-500 text-center">
								Profile not available
							</p>
						)}
					</div>
				</CardContent>

				{/* Arrow pointing down */}
				<div className="absolute top-full left-1/2 transform -translate-x-1/2 w-0 h-0 border-l-4 border-r-4 border-t-4 border-l-transparent border-r-transparent border-t-white dark:border-t-gray-900"></div>
			</Card>
		</div>
	);
};

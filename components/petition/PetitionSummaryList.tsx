import React from "react";
import { PetitionSummaryCard } from "./PetitionSummaryCard";
import { Target, Heart } from "lucide-react";
import { PetitionSummary } from "@/interfaces/petition";

interface PetitionSummaryListProps {
  petitions?: PetitionSummary[];
  emptyStateTitle: string;
  emptyStateDescription: string;
  emptyStateIcon?: React.ComponentType<{ className?: string }>;
  loading?: boolean;
}

export const PetitionSummaryList: React.FC<PetitionSummaryListProps> = ({
  petitions = [],
  emptyStateTitle,
  emptyStateDescription,
  emptyStateIcon: EmptyIcon = Target,
  loading = false,
}) => {
  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {[...Array(6)].map((_, index) => (
          <div key={index} className="animate-pulse">
            <div className="bg-muted h-32 w-full rounded-t-lg"></div>
            <div className="p-4 space-y-3">
              <div className="h-4 bg-muted rounded w-3/4"></div>
              <div className="h-3 bg-muted rounded w-full"></div>
              <div className="h-3 bg-muted rounded w-2/3"></div>
              <div className="h-8 bg-muted rounded w-20 mt-4"></div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (petitions.length === 0) {
    return (
      <div className="text-center py-12 text-gray-500">
        <EmptyIcon className="w-16 h-16 mx-auto mb-4 opacity-50" />
        <h3 className="text-lg font-medium mb-2">{emptyStateTitle}</h3>
        <p className="text-sm text-muted-foreground max-w-md mx-auto">
          {emptyStateDescription}
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {petitions.map((petition) => (
        <PetitionSummaryCard key={petition.slug} petition={petition} />
      ))}
    </div>
  );
}; 

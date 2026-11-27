"use client";

import React, { useState } from "react";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useNominationWhatPeopleAreSaying } from "@/hooks/useNominationWhatPeopleAreSaying";
import { AdminSectionControls } from "@/components/admin/AdminSectionControls";
import { SectionSeedDialog } from "@/components/admin/SectionSeedDialog";

interface NominationWhatPeopleAreSayingSectionProps {
  podcastId: string;
  /** Already '@'-prefixed form from formatTwitterHandle */
  xHandle: string;
  podcastName?: string;
  className?: string;
}

export function NominationWhatPeopleAreSayingSection({
  podcastId,
  xHandle,
  podcastName,
  className = "",
}: NominationWhatPeopleAreSayingSectionProps) {
  const { isAdmin, isLoaded: isAuthLoaded } = useIsAdmin();
  const { comments, isLoading, mutate: mutateWhatPeopleAreSaying } =
    useNominationWhatPeopleAreSaying(podcastId, xHandle);

  // Hooks must run before any early return
  const [seedOpen, setSeedOpen] = useState(false);

  // Don't render if no comments and not admin (wait for auth to load first)
  if (!isLoading && isAuthLoaded && comments.length === 0 && !isAdmin) {
    return null;
  }

  const canUseSeedDialog = Boolean(isAdmin && podcastId && xHandle && podcastName);

  return (
    <section
      className={`space-y-4 pt-10 sm:pt-16 border-t border-[#342249]/10 dark:border-white/10 ${className}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="font-author text-[22px] sm:text-[28px] font-[550] text-gray-900 dark:text-white tracking-[-0.015em] leading-[1.15]">
          What People Are Saying
        </h2>
        {isAdmin && canUseSeedDialog && (
          <AdminSectionControls
            isAdmin={isAdmin}
            onSeedWithAI={() => setSeedOpen(true)}
          />
        )}
      </div>

      {/* Loading state */}
      {(isLoading || !isAuthLoaded) && (
        <div className="py-8 flex items-center justify-center">
          <div className="flex items-center space-x-2">
            <div className="h-2 w-2 bg-gray-300 dark:bg-gray-600 rounded-full animate-pulse" />
            <div className="h-2 w-2 bg-gray-300 dark:bg-gray-600 rounded-full animate-pulse delay-150" />
            <div className="h-2 w-2 bg-gray-300 dark:bg-gray-600 rounded-full animate-pulse delay-300" />
          </div>
        </div>
      )}

      {/* Empty state (admin only) */}
      {!isLoading && isAuthLoaded && comments.length === 0 && isAdmin && (
        <p className="text-sm text-gray-500 dark:text-gray-400 italic">
          No comments yet. Seed with AI to generate.
        </p>
      )}

      {/* Comments list */}
      {comments.length > 0 && (
        <div className="space-y-3">
          {comments.map((comment) => (
            <div
              key={comment.id}
              className="rounded-xl border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.03] dark:backdrop-blur-sm px-4 py-3"
            >
              <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed whitespace-pre-wrap">
                {comment.content}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Seed Dialog */}
      {canUseSeedDialog && podcastId && xHandle && podcastName && (
        <SectionSeedDialog
          open={seedOpen}
          onOpenChange={setSeedOpen}
          title="What People Are Saying"
          podcastId={podcastId}
          podcastName={podcastName}
          showAuthorToggle
          seedEndpoint="/api/v2/admin/seed-nomination/seed-comments"
          // force_regenerate so the standalone "Seed with AI" dialog always
          // re-runs Claude even when existing AI-seeded comments exist.
          seedParams={{ x_handle: xHandle, force_regenerate: true }}
          promptKey="nomination_seed_comments"
          renderReview={(data) => (
            <p className="text-sm">{data?.items_created ?? 0} seed comments added.</p>
          )}
          onSave={async (_data, _postAsDlogos) => {
            mutateWhatPeopleAreSaying();
          }}
        />
      )}
    </section>
  );
}

export default NominationWhatPeopleAreSayingSection;

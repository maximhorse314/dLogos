"use client";

import React, { useState, useRef } from "react";
import { EditableSectionHeading, type EditableSectionHeadingHandle } from "@/components/nomination/EditableSectionHeading";
import { EditableSectionSubheading, type EditableSectionSubheadingHandle } from "@/components/nomination/EditableSectionSubheading";
import {
  Pencil1Icon,
  PlusIcon,
  TrashIcon,
  ChevronDownIcon,
  ChevronUpIcon,
} from "@radix-ui/react-icons";
import { Button } from "@/components/ui/button";
import Text from "@/components/ui/atoms/typography/Text";
import { AdminSectionControls } from "@/components/admin/AdminSectionControls";
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
import { SectionSeedDialog } from "@/components/admin/SectionSeedDialog";
import {
  UpdatesReview,
  type UpdateRow,
} from "@/components/admin/seedNomination/reviews/UpdatesReview";
import { useAccessToken } from "@/hooks/useAccessToken";
import { toast } from "@/components/ui/use-toast";
import { stripDeletedRows } from "@/utils/admin/stripDeletedRows";

interface Update {
  id: string;
  title: string;
  content: string;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
  created_by?: {
    id: string;
    display_name: string | null;
  } | null;
}

interface NominationUpdatesSectionProps {
  updates: Update[];
  /**
   * Still fetching. Keeps the section mounted so a nomination that DOES have
   * updates doesn't render its hairline, vanish, and come back a moment later.
   */
  isLoading?: boolean;
  // Admin mode
  isAdmin?: boolean;
  onAddUpdate?: () => void;
  onEditUpdate?: (update: Update) => void;
  onDeleteUpdate?: (updateId: string) => void;
  podcastId?: string;
  xHandle?: string;
  podcastName?: string;
  onSeedSuccess?: () => void;
  customTitle?: string;
  onSaveHeading?: (next: string | null) => void;
  onResetHeading?: () => void;
  customSubtitle?: string;
  onSaveSubtitle?: (next: string | null) => void;
  onResetSubtitle?: () => void;
}

/**
 * The update's day, fixed to UTC so the server and the browser print the same date (a local
 * time zone would disagree across midnight and fail hydration).
 */
function formatUpdateDay(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/**
 * One entry on the updates timeline (Brian, 2026-09-26, from the airy prototype): a violet dot
 * and a hairline joining it to the next entry, the day, the title in Author, the body. No card
 * around it, so the section reads as a story rather than a stack of boxes.
 */
function UpdateItem({
  update,
  isLast,
  isAdmin,
  onEdit,
  onDelete,
}: {
  update: Update;
  isLast: boolean;
  isAdmin?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const [isExpanded, setIsExpanded] = useState(false);

  const maxPreviewLength = 280;
  const needsTruncation = update.content.length > maxPreviewLength;
  const displayedContent =
    needsTruncation && !isExpanded
      ? update.content.slice(0, maxPreviewLength).trimEnd() + "…"
      : update.content;

  const day = formatUpdateDay(update.created_at);

  return (
    <li className="relative pl-6">
      <span aria-hidden="true" className="absolute left-0 top-[7px] h-2 w-2 rounded-full bg-dld-violet" />
      {!isLast && (
        <span
          aria-hidden="true"
          className="absolute bottom-[-30px] left-[3.5px] top-[22px] w-px bg-[#342249]/10 dark:bg-white/10"
        />
      )}

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {day && <p className="text-[13px] text-dld-ink/55 dark:text-white/55">{day}</p>}
          {update.title && (
            <h3 className="mt-1 font-author text-[19px] font-semibold leading-snug text-dld-ink dark:text-white">
              {update.title}
            </h3>
          )}
        </div>

        {/* Admin Actions */}
        {isAdmin && (
          <div className="flex flex-none items-center gap-1">
            {onEdit && (
              <button
                onClick={onEdit}
                className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-dld-white/[0.05] rounded-md transition-colors"
                title="Edit update"
              >
                <Pencil1Icon className="w-4 h-4" />
              </button>
            )}
            {onDelete && (
              <button
                onClick={onDelete}
                className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-md transition-colors"
                title="Delete update"
              >
                <TrashIcon className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>

      <p className="mt-2 whitespace-pre-wrap text-[16px] leading-[1.7] text-dld-ink/75 dark:text-white/75">
        {displayedContent}
      </p>

      {needsTruncation && (
        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className="mt-2 inline-flex items-center gap-1 text-[15px] font-semibold text-dld-ink underline decoration-dld-violet/40 underline-offset-4 hover:decoration-dld-violet dark:text-white"
        >
          {isExpanded ? "Show less" : "Read more"}
          {isExpanded ? <ChevronUpIcon className="h-4 w-4" /> : <ChevronDownIcon className="h-4 w-4" />}
        </button>
      )}
    </li>
  );
}

export function NominationUpdatesSection({
  updates,
  isLoading = false,
  isAdmin = false,
  onAddUpdate,
  onEditUpdate,
  onDeleteUpdate,
  podcastId,
  xHandle,
  podcastName,
  onSeedSuccess,
  customTitle,
  onSaveHeading,
  onResetHeading,
  customSubtitle,
  onSaveSubtitle,
  onResetSubtitle,
}: NominationUpdatesSectionProps) {
  const [seedOpen, setSeedOpen] = useState(false);
  const { accessToken } = useAccessToken();
  const headingRef = useRef<EditableSectionHeadingHandle>(null);
  const subheadingRef = useRef<EditableSectionSubheadingHandle>(null);

  const canUseSeedDialog = Boolean(isAdmin && podcastId && xHandle && podcastName);

  // Sort updates by created_at desc
  const sortedUpdates = [...updates].sort((a, b) => {
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  // Client-side reveal over the already-fetched list — matches
  // NominationCatalystsSection's own pattern. `updates` here is already the
  // full list (the /updates route has no pagination of its own), so "Show
  // more" costs nothing beyond a slice; it never triggers a new fetch.
  const INITIAL_VISIBLE = 2;
  const PAGE_SIZE = 5;
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE);
  const visibleUpdates = sortedUpdates.slice(0, visibleCount);
  const hasMoreUpdates = sortedUpdates.length > visibleUpdates.length;
  const canShowFewerUpdates = visibleCount > INITIAL_VISIBLE;

  // Nothing to show and no admin controls to add it — hide entirely (header,
  // hairline and empty-state box included) rather than parking a "nothing here"
  // panel between two real sections, which reads as a broken slot. Same rule and
  // same loading guard as NominationCatalystsSection. Admins keep the section:
  // posting the first update is theirs to do and the empty state carries that CTA.
  if (!isLoading && updates.length === 0 && !isAdmin) return null;

  return (
    <section className="pt-10 sm:pt-16 border-t border-[#342249]/10 dark:border-white/10">
      <V3SectionHeader
        title="Updates"
        collapsible={false}
        subtitle={
          <EditableSectionSubheading
            ref={subheadingRef}
            defaultSubtitle={null}
            customSubtitle={customSubtitle}
            onSave={onSaveSubtitle}
          />
        }
        titleNode={(isStuck) => (
          <EditableSectionHeading
            ref={headingRef}
            defaultTitle="Updates"
            customTitle={customTitle}
            onSave={onSaveHeading}
            className={isStuck ? "text-xl sm:text-2xl" : undefined}
          />
        )}
        rightContent={
          isAdmin ? (
            <div className="flex items-center gap-1">
              {onAddUpdate && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onAddUpdate}
                  className="text-gray-500 hover:text-gray-900 dark:hover:text-white"
                >
                  <PlusIcon className="w-4 h-4 mr-1" />
                  Post Update
                </Button>
              )}
              <AdminSectionControls
                isAdmin={isAdmin}
                onEditHeading={
                  onSaveHeading ? () => headingRef.current?.enterEdit() : undefined
                }
                onResetHeading={onResetHeading}
                onEditSubheading={
                  onSaveSubtitle ? () => subheadingRef.current?.enterEdit() : undefined
                }
                onResetSubheading={onResetSubtitle}
                onSeedWithAI={canUseSeedDialog ? () => setSeedOpen(true) : undefined}
              />
            </div>
          ) : undefined
        }
      >
        <div className="space-y-4">
        {/* Empty state. In a settled render only admins reach this (everyone else
            got the null above); a non-admin sees it only in the brief window
            before the fetch resolves, hence the neutral copy on that branch. */}
      {updates.length === 0 && (
        <div className="bg-gray-50 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm rounded-xl p-6 text-center">
          <Text variant="bodyM" className="text-gray-500 dark:text-gray-400 mb-3">
            {isAdmin
              ? "No updates yet. Post updates to keep supporters informed about progress."
              : "No updates yet. Check back as the nomination gathers momentum."}
          </Text>
          {isAdmin && (
            <Button variant="outline" size="sm" onClick={onAddUpdate}>
              <PlusIcon className="w-4 h-4 mr-1" />
              Post First Update
            </Button>
          )}
        </div>
      )}

      {/* Updates timeline */}
      {visibleUpdates.length > 0 && (
        <ol className="space-y-9 pt-1">
          {visibleUpdates.map((update, i) => (
            <UpdateItem
              key={update.id}
              update={update}
              isLast={i === visibleUpdates.length - 1}
              isAdmin={isAdmin}
              onEdit={onEditUpdate ? () => onEditUpdate(update) : undefined}
              onDelete={
                onDeleteUpdate
                  ? () => {
                      if (window.confirm("Delete this update? This cannot be undone.")) {
                        onDeleteUpdate(update.id);
                      }
                    }
                  : undefined
              }
            />
          ))}
        </ol>
      )}

      {(hasMoreUpdates || canShowFewerUpdates) && (
        <div className="flex items-center gap-6 pl-6 pt-3">
          {hasMoreUpdates && (
            <button
              onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
              className="text-[15px] font-semibold text-dld-ink underline decoration-dld-violet/40 underline-offset-4 hover:decoration-dld-violet dark:text-white"
            >
              Show more updates ({sortedUpdates.length - visibleUpdates.length})
            </button>
          )}
          {canShowFewerUpdates && (
            <button
              onClick={() => setVisibleCount(INITIAL_VISIBLE)}
              className="text-[15px] text-dld-ink/60 underline decoration-dld-ink/20 underline-offset-4 hover:text-dld-ink dark:text-white/60"
            >
              Show fewer
            </button>
          )}
        </div>
      )}
        </div>
      </V3SectionHeader>
      {canUseSeedDialog && podcastId && xHandle && podcastName && (
        <SectionSeedDialog
          open={seedOpen}
          onOpenChange={setSeedOpen}
          title="Updates"
          podcastId={podcastId}
          podcastName={podcastName}
          showAuthorToggle
          seedEndpoint="/api/v2/admin/seed-nomination/updates"
          // mode=generate returns rows for review/edit without writing; save
          // re-POSTs the same endpoint with mode=apply + edited rows.
          // force_regenerate so generate doesn't short-circuit when AI rows exist.
          seedParams={{ x_handle: xHandle, mode: "generate", force_regenerate: true }}
          promptKey="nomination_updates"
          renderReview={(data, onChange) => {
            const rows: UpdateRow[] = Array.isArray(data?.rows) ? data.rows : [];
            return (
              <UpdatesReview
                items={rows}
                onChange={(next) => onChange({ ...data, rows: next })}
              />
            );
          }}
          onSave={async (data, postAsDlogos) => {
            const rows: UpdateRow[] = stripDeletedRows(Array.isArray(data?.rows) ? data.rows : []);
            if (rows.length === 0) {
              toast({ variant: "destructive", title: "Nothing to save — add at least one update." });
              throw new Error("empty rows");
            }
            const res = await fetch("/api/v2/admin/seed-nomination/updates", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${accessToken ?? ""}`,
              },
              body: JSON.stringify({
                podcast_id: podcastId,
                x_handle: xHandle,
                mode: "apply",
                rows,
                post_as_dlogos: postAsDlogos,
              }),
            });
            const payload = await res.json();
            if (!res.ok || !payload.success) {
              throw new Error(payload?.message || payload?.error || `HTTP ${res.status}`);
            }
            onSeedSuccess?.();
          }}
        />
      )}
    </section>
  );
}

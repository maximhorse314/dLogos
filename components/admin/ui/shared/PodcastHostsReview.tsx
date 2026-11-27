"use client";

import React, { useState } from "react";
import Image from "next/image";
import { ExternalLink, Globe, Loader2, PencilLine, Search } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { LabeledField } from "@/components/admin/manage/fields/LabeledField";
import { UrlField } from "@/components/admin/manage/fields/UrlField";
import { RowListEditor } from "@/components/admin/ui/shared/RowListEditor";
import { WebPeopleResults } from "@/app/_shared/search/WebPeopleResults";
import { useSpeakerSearch } from "@/hooks/queries/useSpeakerSearch";
import { useAccessToken } from "@/hooks/useAccessToken";
import { makeTempId } from "@/utils/admin/saveTargets/opsQueue";
import type { ReviewProps } from "@/components/admin/manage/types";
import type { HubHostProfile as HostProfile } from "@/services/admin/hub/hosts";
import { imageUrlOr } from "@/lib/images/renderable";
import { createHostProfileAction } from "@/app/_shared/admin/hubActions";

/**
 * One host card. A linked card is a podcast_hosts link to a profile: `id` is the
 * podcast_hosts row (loaded links), `profile_id` the profile; name / slug / x_handle /
 * image_url are display copies — only `profile_id` and the row's position are written.
 *
 * "Add host" appends an unlinked card (`profile_id` ""), which opens on a search
 * (`mode: "search"`); "Add manually" switches it to the manual fields
 * (`mode: "manual"`), whose "Create speaker" makes the profile and links it. An
 * unlinked card left empty is dropped on save; a half-filled one blocks the save.
 * `_key` is the card's React key until it is linked (never `_tempId`, which marks AI
 * drafts).
 */
export type PodcastHostRow = {
  id?: string;
  _key?: string;
  _deleted?: boolean;
  profile_id: string;
  name: string;
  slug?: string | null;
  x_handle?: string | null;
  image_url?: string | null;
  mode?: "search" | "manual";
};

type PickedProfile = {
  id?: string;
  slug?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  x_handle?: string | null;
  image_url?: string | null;
};

const displayName = (p: PickedProfile) =>
  [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || p.x_handle || p.slug || "";

export const newHostCard = (): PodcastHostRow => ({ _key: makeTempId(), profile_id: "", name: "", mode: "search" });

const linkedCard = (row: PodcastHostRow, p: PickedProfile): PodcastHostRow => ({
  _key: row._key,
  profile_id: p.id as string,
  name: displayName(p),
  slug: p.slug ?? null,
  x_handle: p.x_handle ?? null,
  image_url: p.image_url ?? null,
});

/** A speaker page link: the profile slug, else the handle (handle URLs redirect). */
const speakerHref = (h: Pick<PodcastHostRow, "slug" | "x_handle">) =>
  h.slug ? `/profiles/${h.slug}` : h.x_handle ? `/${h.x_handle.replace(/^@/, "")}` : null;

function Avatar({ name, src, size = 36 }: { name: string; src?: string | null; size?: number }) {
  const initials =
    name
      .split(/\s+/)
      .map((w) => w[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase() || "?";
  return (
    <div
      className="relative shrink-0 overflow-hidden rounded-full bg-gradient-to-br from-amber-900/30 to-amber-800/20 text-dld-gold2 flex items-center justify-center text-[11px] font-semibold"
      style={{ width: size, height: size }}
    >
      <span>{initials}</span>
      {src && (
        <Image
          src={imageUrlOr(src)}
          alt=""
          fill
          sizes={`${size}px`}
          className="object-cover"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).style.display = "none";
          }}
        />
      )}
    </div>
  );
}

/** The host cards: linked hosts (reorderable — the first is primary — and removable)
 *  and, for each "Add host", a card that searches for the person or takes them manually. */
export function PodcastHostsReview(props: ReviewProps<PodcastHostRow>) {
  // Saved order = the linked, non-removed cards in list order; the first of those is primary.
  const primaryId = props.items.find((h) => !h._deleted && h.profile_id)?.profile_id;
  const linked = new Set(props.items.filter((h) => !h._deleted && h.profile_id).map((h) => h.profile_id));
  const podcastId = typeof props.context?.podcast_id === "string" ? props.context.podcast_id : "";

  return (
    <RowListEditor<PodcastHostRow>
      items={props.items}
      onChange={props.onChange}
      disabled={props.disabled}
      rowSchema={props.rowSchema}
      hideInternalAdd={props.hideInternalAdd}
      showOrderControls
      getKey={(h, i) => h.id ?? h._key ?? (h.profile_id || i)}
      emptyMessage="No hosts linked yet. Use “Add host” to find them on dLogos or the web."
      renderRow={(host, _idx, onItemChange) => {
        if (!host.profile_id) {
          return host.mode === "manual" ? (
            <ManualHostCard
              row={host}
              podcastId={podcastId}
              disabled={props.disabled}
              onChange={onItemChange}
              onLink={(p) => onItemChange(linkedCard(host, p))}
            />
          ) : (
            <HostSearchCard
              linked={linked}
              disabled={props.disabled}
              onPick={(p) => onItemChange(linkedCard(host, p))}
              onManual={() => onItemChange({ ...host, mode: "manual" })}
            />
          );
        }
        const href = speakerHref(host);
        return (
          <div className="flex items-center gap-3">
            <Avatar name={host.name} src={host.image_url} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <span className="truncate text-sm font-medium">{host.name}</span>
                {host.profile_id === primaryId && (
                  <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Primary
                  </span>
                )}
              </div>
              <div className="truncate text-xs text-muted-foreground">
                {[host.x_handle, host.slug ? `/profiles/${host.slug}` : null].filter(Boolean).join(" · ")}
              </div>
            </div>
            {href && (
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 text-muted-foreground hover:text-foreground"
                aria-label={`Open ${host.name}'s speaker page`}
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        );
      }}
    />
  );
}

const WEB_SEARCH_ENABLED = process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED === "true";

/**
 * A new host card's search: dLogos speakers as the Cmd+K overlay finds them, then —
 * when the person isn't on dLogos — "Search the web" through the shared web-people
 * pipeline, which creates their speaker profile on pick. Every result with a profile
 * id is listed; a missing slug only changes the subtitle.
 */
function HostSearchCard({
  linked,
  disabled,
  onPick,
  onManual,
}: {
  linked: Set<string>;
  disabled?: boolean;
  onPick: (p: PickedProfile) => void;
  onManual: () => void;
}) {
  const [query, setQuery] = useState("");
  const [webQuery, setWebQuery] = useState<string | null>(null);
  const search = useSpeakerSearch(query);
  const results = (search.data ?? []).filter((p) => p.id);
  const q = query.trim();

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setWebQuery(null);
            }}
            disabled={disabled}
            placeholder="Search speakers by name or @handle…"
            className="h-8 pl-7 text-xs"
          />
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onManual} disabled={disabled} className="h-8 gap-1.5 text-xs">
          <PencilLine className="h-3.5 w-3.5" />
          Add manually
        </Button>
      </div>

      {q.replace(/^@/, "").length >= 2 && (
        <div className="max-h-80 overflow-y-auto rounded-md border bg-background">
          <div className="flex items-center gap-2 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            On dLogos
            {search.isFetching && <Loader2 className="h-3 w-3 animate-spin" />}
          </div>
          {search.isError && <p className="px-3 py-2 text-xs text-destructive">Couldn&rsquo;t search speakers — try again.</p>}
          {!search.isFetching && !search.isError && search.data && results.length === 0 && (
            <p className="px-3 py-2 text-xs text-muted-foreground">No dLogos speakers match &ldquo;{q}&rdquo;.</p>
          )}
          {results.map((p) => {
            const already = linked.has(p.id as string);
            const name = displayName(p);
            return (
              <button
                key={p.id}
                type="button"
                disabled={disabled || already}
                onClick={() => onPick(p)}
                className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-muted disabled:cursor-default disabled:opacity-50"
              >
                <Avatar name={name} src={p.image_url} size={28} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium">{name}</div>
                  <div className="truncate text-[11px] text-muted-foreground">
                    {[p.x_handle, p.slug ? `/profiles/${p.slug}` : null].filter(Boolean).join(" · ")}
                  </div>
                </div>
                {already && <span className="shrink-0 text-[10px] text-muted-foreground">Already a host</span>}
              </button>
            );
          })}

          {WEB_SEARCH_ENABLED && (
            <div className="border-t">
              {webQuery === null ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={disabled || q.length < 4}
                  onClick={() => setWebQuery(q)}
                  className="h-8 w-full justify-start gap-2 rounded-none text-xs"
                >
                  <Globe className="h-3.5 w-3.5" />
                  {q.length < 4 ? "Type at least 4 characters to search the web" : `Not here? Search the web for “${q}”`}
                </Button>
              ) : (
                <WebPeopleResults
                  query={webQuery}
                  enabled
                  surface="admin_hosts"
                  // Fires once the profile exists: created from the web result (a
                  // reserved speaker profile, indexed for search) or an existing one the
                  // admin confirmed. WebPeopleResults puts the full name in first_name.
                  onResolved={(identity) =>
                    onPick({
                      id: identity.id,
                      slug: identity.slug,
                      first_name: identity.first_name,
                      x_handle: identity.x_handle,
                      image_url: identity.image_url,
                    })
                  }
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** "Add manually": the host's name, X handle and photo; "Create speaker" makes (or, for a
 *  known handle, finds) their speaker profile and links this card to it. */
function ManualHostCard({
  row,
  podcastId,
  disabled,
  onChange,
  onLink,
}: {
  row: PodcastHostRow;
  podcastId: string;
  disabled?: boolean;
  onChange: (next: PodcastHostRow) => void;
  onLink: (p: HostProfile) => void;
}) {
  const { accessToken } = useAccessToken();
  const [creating, setCreating] = useState(false);

  const create = async () => {
    setCreating(true);
    try {
      const body = await createHostProfileAction(accessToken, podcastId, {
        name: row.name,
        x_handle: row.x_handle ?? "",
        image_url: row.image_url ?? "",
      });
      if (!body?.success || !body.data?.profile) {
        toast.error(body?.message || "Couldn't create the speaker — please try again.");
        return;
      }
      toast.success(body.message || "Speaker created.");
      onLink(body.data.profile as HostProfile);
    } catch {
      toast.error("Couldn't create the speaker — please try again.");
    } finally {
      setCreating(false);
    }
  };

  const busy = disabled || creating;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <LabeledField label="Name" hint="required" name="name">
          <Input
            autoFocus
            value={row.name}
            onChange={(e) => onChange({ ...row, name: e.target.value })}
            disabled={busy}
            placeholder="e.g. Dwarkesh Patel"
            className="h-8 text-xs"
          />
        </LabeledField>
        <LabeledField label="X handle" hint="optional" name="x_handle">
          <Input
            value={row.x_handle ?? ""}
            onChange={(e) => onChange({ ...row, x_handle: e.target.value })}
            disabled={busy}
            placeholder="@handle"
            className="h-8 text-xs"
          />
        </LabeledField>
      </div>
      <UrlField
        label="Photo URL"
        hint="optional"
        name="image_url"
        value={row.image_url ?? ""}
        onChange={(v) => onChange({ ...row, image_url: v })}
        disabled={busy}
      />
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onChange({ ...row, mode: "search" })}
          disabled={busy}
          className="h-7 gap-1.5 text-xs"
        >
          <Search className="h-3.5 w-3.5" />
          Search instead
        </Button>
        <Button type="button" size="sm" onClick={create} disabled={busy || !row.name.trim()} className="h-7 gap-1.5 text-xs">
          {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Create speaker
        </Button>
      </div>
    </div>
  );
}

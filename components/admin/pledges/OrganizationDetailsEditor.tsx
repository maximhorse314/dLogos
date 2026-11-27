"use client";

import { useState } from "react";
import { Loader2, Pencil, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { OrganizationSocialLink, VerifiedOrganization } from "@/interfaces/pledge";
import { organizationDisplayName } from "@/lib/pledging/organizationLogo";

/**
 * EDITING WHAT A BENEFICIARY ORGANIZATION SAYS ABOUT ITSELF.
 *
 * The directory used to be a read-only mirror of every.org with three switches bolted on. An
 * admin could turn a row off, mark it TEOS-verified and (since `OrganizationImageEditor`) give it
 * a logo — but the name on the fan-facing card, the mission line under it and any link out were
 * whatever the import happened to fetch. This is the rest of that editor, and it sits beside the
 * image one on the same row and opens the same way: in place, not in a dialog, because an admin
 * fixing a directory is usually fixing several rows in one pass and a modal makes that a
 * sequence of interruptions.
 *
 * THE LEGAL NAME IS NOT A FIELD. `name` and `ein` identify the entity — the import dedupes on
 * one, remittance reconciles on the other, and the consent snapshot froze the first into every
 * pledge already made. They are shown here, greyed, so an admin can SEE what they are editing the
 * presentation of; the route rejects them outright if anything ever tries to send them.
 *
 * ONE LINK LIST, LABEL AND URL. Socials and arbitrary links (annual report, Charity Navigator,
 * newsroom) are the same thing to a fan reading a card, and the label makes them self-describing
 * — the shape `profiles.social_links` has used all along, so an admin who has edited a speaker's
 * socials already knows this control.
 *
 * NOTHING SAVES UNTIL SAVE. The switches on the surrounding row PATCH per keystroke, which is
 * fine for a boolean and wrong for prose: a half-typed mission is not a mission, and this form's
 * fields are the ones a fan reads.
 */

export interface OrganizationDetailsEditorProps {
  organization: VerifiedOrganization;
  onSave: (
    organizationId: string,
    updates: Partial<Omit<VerifiedOrganization, "id" | "total_raised_cents">>
  ) => Promise<unknown>;
}

/** Rows carry their own key so a link can be retitled without React remounting the inputs. */
interface LinkRow extends OrganizationSocialLink {
  key: string;
}

let linkRowSequence = 0;
function toLinkRows(links: OrganizationSocialLink[] | null | undefined): LinkRow[] {
  return (Array.isArray(links) ? links : []).map((link) => ({
    key: `link-${(linkRowSequence += 1)}`,
    name: typeof link?.name === "string" ? link.name : "",
    url: typeof link?.url === "string" ? link.url : "",
  }));
}

export function OrganizationDetailsEditor({ organization, onSave }: OrganizationDetailsEditorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [displayName, setDisplayName] = useState(organization.display_name ?? "");
  const [displayDescription, setDisplayDescription] = useState(organization.display_description ?? "");
  const [longDescription, setLongDescription] = useState(organization.long_description ?? "");
  const [websiteUrl, setWebsiteUrl] = useState(organization.website_url ?? "");
  const [links, setLinks] = useState<LinkRow[]>(() => toLinkRows(organization.social_links));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function open() {
    // Re-seeded from the row on every open, so a cancelled edit is genuinely discarded and a
    // re-sync from every.org that landed since is not overwritten with a stale draft.
    setDisplayName(organization.display_name ?? "");
    setDisplayDescription(organization.display_description ?? "");
    setLongDescription(organization.long_description ?? "");
    setWebsiteUrl(organization.website_url ?? "");
    setLinks(toLinkRows(organization.social_links));
    setError(null);
    setIsOpen(true);
  }

  function updateLink(key: string, patch: Partial<OrganizationSocialLink>) {
    setLinks((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  async function handleSave() {
    setError(null);

    // Wholly blank rows are the natural residue of an "Add link" the admin changed their mind
    // about, so they are dropped rather than reported as an error.
    const filled = links.filter((row) => row.name.trim() || row.url.trim());
    const incomplete = filled.find((row) => !row.name.trim() || !/^https?:\/\//i.test(row.url.trim()));
    if (incomplete) {
      setError("Every link needs a label and an http(s) URL.");
      return;
    }

    setIsSaving(true);
    try {
      await onSave(organization.id, {
        display_name: displayName.trim(),
        display_description: displayDescription.trim(),
        long_description: longDescription.trim(),
        website_url: websiteUrl.trim(),
        social_links: filled.map((row) => ({ name: row.name.trim(), url: row.url.trim() })),
      });
      setIsOpen(false);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "That did not save.");
    } finally {
      setIsSaving(false);
    }
  }

  if (!isOpen) {
    return (
      <Button size="sm" variant="outline" onClick={open}>
        <Pencil className="mr-2 h-3.5 w-3.5" />
        Edit details
      </Button>
    );
  }

  return (
    // `w-full` so the open form takes its own line in the row of collapsed buttons it shares
    // with the image editor, rather than being squeezed beside one.
    <div className="w-full space-y-3 rounded-lg border border-border/50 p-3">
      <p className="text-xs text-muted-foreground">
        Legal name <span className="font-medium text-foreground">{organization.name}</span>
        {organization.ein ? ` • EIN ${organization.ein}` : ""} — set from the EIN record and not
        editable here. Fans see the display name below.
      </p>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground" htmlFor={`org-display-name-${organization.id}`}>
            Display name
          </label>
          <Input
            id={`org-display-name-${organization.id}`}
            value={displayName}
            disabled={isSaving}
            onChange={(event) => setDisplayName(event.target.value)}
            placeholder={organization.name}
            className="h-8 text-xs"
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground" htmlFor={`org-website-${organization.id}`}>
            Website
          </label>
          <Input
            id={`org-website-${organization.id}`}
            value={websiteUrl}
            disabled={isSaving}
            onChange={(event) => setWebsiteUrl(event.target.value)}
            placeholder="https://example.org"
            className="h-8 text-xs"
          />
        </div>
      </div>

      <div className="space-y-1">
        <label className="text-xs font-medium text-muted-foreground" htmlFor={`org-details-${organization.id}`}>
          Details (short) — the line under the name on the beneficiary card
        </label>
        <Textarea
          id={`org-details-${organization.id}`}
          value={displayDescription}
          disabled={isSaving}
          rows={2}
          onChange={(event) => setDisplayDescription(event.target.value)}
          className="text-xs"
        />
      </div>

      <div className="space-y-1">
        <label className="text-xs font-medium text-muted-foreground" htmlFor={`org-long-${organization.id}`}>
          Long description — used where there is room, and as a fallback when the short line is empty
        </label>
        <Textarea
          id={`org-long-${organization.id}`}
          value={longDescription}
          disabled={isSaving}
          rows={4}
          onChange={(event) => setLongDescription(event.target.value)}
          className="text-xs"
        />
      </div>

      <div className="space-y-2">
        <div className="text-xs font-medium text-muted-foreground">
          Links — socials, annual report, charity rating. The label is what the card shows.
        </div>
        {links.map((row, index) => (
          <div key={row.key} className="flex items-center gap-2">
            <Input
              value={row.name}
              disabled={isSaving}
              onChange={(event) => updateLink(row.key, { name: event.target.value })}
              placeholder="Label (e.g. X, Annual report)"
              aria-label={`Link ${index + 1} label for ${organizationDisplayName(organization)}`}
              className="h-8 w-40 text-xs"
            />
            <Input
              value={row.url}
              disabled={isSaving}
              onChange={(event) => updateLink(row.key, { url: event.target.value })}
              placeholder="https://…"
              aria-label={`Link ${index + 1} URL for ${organizationDisplayName(organization)}`}
              className="h-8 flex-1 text-xs"
            />
            <Button
              size="sm"
              variant="ghost"
              disabled={isSaving}
              aria-label={`Remove link ${index + 1}`}
              onClick={() => setLinks((current) => current.filter((candidate) => candidate.key !== row.key))}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        ))}
        <Button
          size="sm"
          variant="outline"
          disabled={isSaving}
          onClick={() => setLinks((current) => [...current, { key: `link-${(linkRowSequence += 1)}`, name: "", url: "" }])}
        >
          <Plus className="mr-2 h-3.5 w-3.5" />
          Add link
        </Button>
      </div>

      {error && <p className="text-xs text-destructive">{error}</p>}

      <div className="flex items-center gap-2">
        <Button size="sm" disabled={isSaving} onClick={() => void handleSave()}>
          {isSaving && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
          Save details
        </Button>
        <Button size="sm" variant="ghost" disabled={isSaving} onClick={() => setIsOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

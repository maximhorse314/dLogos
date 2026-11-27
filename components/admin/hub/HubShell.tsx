// components/admin/hub/HubShell.tsx
"use client";
import React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X, ExternalLink, Eye } from "lucide-react";
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from "@/components/ui/tooltip";
import e from "@/components/explore-delphi/explore.module.css";
import h from "./hub.module.css";
import { HUB_COPY } from "./copy";
import { HUB_SECTION_IDS, type HubEntity, type HubSectionId } from "./types";
import { HubEntityMark } from "./HubEntityMark";
import { setViewAsFan, VIEW_AS_FAN_COPY } from "@/lib/admin/viewAsFan";

export interface HubShellProps {
  mode: "modal" | "inline";
  open: boolean;
  onClose: () => void;
  entity: HubEntity;
  sourceLabel: string | null;
  section: HubSectionId;
  onSectionChange: (s: HubSectionId) => void;
  /** Rail entries to omit for this entity — Seed/Manage aren't available for
   *  every kind (a nominee with no slug or handle has no Manage; see seedManageContext.ts). */
  hiddenSections?: readonly HubSectionId[];
  /**
   * True while a Hub-native section (Seed/Manage) is mid-generate or mid-save.
   * Blocks the header close button, Esc and outside-click — the same guard
   * those flows had as standalone modals — ported from FullScreenModal.
   */
  closeBlocked?: boolean;
  closeBlockedMessage?: string;
  /**
   * The active section's own footer (Seed's Generate/Save bar, Manage's Save
   * bar) — rendered OUTSIDE the scrollable main panel, in its own flex row, so
   * it always spans the panel's full width and sits at its bottom regardless
   * of how little content the section has (a `position: sticky` footer INSIDE
   * the scroll area only sticks once you've scrolled past it, so a short
   * section left it floating right after the last card with empty space
   * beneath). Absent for sections with nothing to save (Overview, Tools, …).
   */
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Switch on fan view, then show the entity's page. As a modal the hub is open
 * over that page already (its URL may be an alias, e.g. /profiles/<username>),
 * so it just closes; inline on /admin it goes to the page.
 */
function viewEntityAsFan(mode: HubShellProps["mode"], href: string, onClose: () => void) {
  setViewAsFan(true);
  if (mode === "modal") onClose();
  else window.location.assign(href);
}

const KIND_LABEL: Record<HubEntity["kind"], string> = { podcast: "Podcast", speaker: "Speaker", nomination: "Nomination" };

function Frame({
  mode, entity, sourceLabel, section, onSectionChange, onClose,
  hiddenSections, closeBlocked = false, closeBlockedMessage, footer, children,
}: Omit<HubShellProps, "open">) {
  const hidden = new Set(hiddenSections ?? []);
  const visibleSections = HUB_SECTION_IDS.filter((id) => !hidden.has(id));
  return (
    <>
      <header className={h.head}>
        <HubEntityMark entity={entity} />
        <div className={h.headText}>
          <h2 className={h.headTitle}>{entity.name}</h2>
          <div className={h.headMeta}>
            <span className={`${h.chip} ${h.chipAccent}`}>{KIND_LABEL[entity.kind]}</span>
            {sourceLabel && <span className={`${h.chip} ${h.chipWarn}`}>{sourceLabel}</span>}
            <a className={h.linkBtn} href={entity.href} target="_blank" rel="noreferrer">
              {HUB_COPY.openPage} <ExternalLink size={12} aria-hidden />
            </a>
            <button
              type="button"
              className={h.linkBtn}
              disabled={closeBlocked}
              onClick={() => viewEntityAsFan(mode, entity.href, onClose)}
            >
              {VIEW_AS_FAN_COPY.enter} <Eye size={12} aria-hidden />
            </button>
          </div>
        </div>
        <div className={h.headActions}>
          {mode === "modal" && (
            <TooltipProvider delayDuration={200}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className={h.iconBtn}
                    aria-label={HUB_COPY.close}
                    data-disabled={closeBlocked || undefined}
                    onClick={() => { if (!closeBlocked) onClose(); }}
                  >
                    <X size={18} aria-hidden />
                  </button>
                </TooltipTrigger>
                {closeBlocked && (
                  <TooltipContent side="bottom" sideOffset={6}>
                    {closeBlockedMessage ?? "Action in progress — cannot close"}
                  </TooltipContent>
                )}
              </Tooltip>
            </TooltipProvider>
          )}
        </div>
      </header>
      <div className={h.body}>
        <nav className={h.rail} role="tablist" aria-label="Admin Hub sections" aria-orientation="vertical">
          {visibleSections.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={section === id}
              aria-controls={`hub-panel-${id}`}
              className={`${h.railBtn} ${section === id ? h.railBtnOn : ""}`}
              onClick={() => onSectionChange(id)}
            >
              {HUB_COPY.sections[id]}
            </button>
          ))}
        </nav>
        <div className={h.bodyRight}>
          <div className={h.main}>
            <div className={h.mainInner} id={`hub-panel-${section}`} role="tabpanel">
              {children}
            </div>
          </div>
          {footer && <div className={h.footerBar}>{footer}</div>}
        </div>
      </div>
    </>
  );
}

/**
 * The hub's chrome. `modal` = Radix Dialog, full-screen, portalled to body,
 * wearing explore-delphi's `.root` so every token resolves outside the page's
 * own root (g106). `inline` = the same frame inside the /admin Hub tab.
 */
export function HubShell(props: HubShellProps) {
  const { mode, open, onClose, entity, closeBlocked = false } = props;
  if (mode === "inline") {
    return (
      <div className={`${e.root} ${h.inlineFrame}`} data-admin-hub>
        <Frame {...props} />
      </div>
    );
  }
  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!o && !closeBlocked) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={h.overlay} />
        <Dialog.Content
          className={`${e.root} ${h.panel}`}
          data-admin-hub
          aria-describedby={undefined}
          onEscapeKeyDown={(ev) => { if (closeBlocked) ev.preventDefault(); }}
          onPointerDownOutside={(ev) => { if (closeBlocked) ev.preventDefault(); }}
          onInteractOutside={(ev) => { if (closeBlocked) ev.preventDefault(); }}
        >
          <Dialog.Title className={h.srOnly}>{HUB_COPY.title}: {entity.name}</Dialog.Title>
          <Frame {...props} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

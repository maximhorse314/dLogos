import { useEffect, useRef, useState, type ReactNode } from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { CATALYST_TAGS_SHOWN } from "@/constants/catalystResearch";
import type { TagCatalyst } from "./liveData";
import s from "@/app/(standalone)/nominate/_components/nominate.module.css";

/** The line under every catalyst tag row, in the flow and in the Spin and Swipe sheets. */
export const CATALYST_TAG_HINT = "One catalyst sharing can exponentially increase visibility!";

/** Pointer hover waits a beat so a pointer crossing the row does not flash cards. */
const HOVER_OPEN_MS = 250;
/** Touch has no hover: press and hold shows the card; a tap still toggles the tag. */
const LONG_PRESS_MS = 450;

export function formatFollowers(n: number): string {
  const trim = (v: string) => v.replace(/\.0$/, "");
  if (n >= 1_000_000) return `${trim((n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1))}M`;
  if (n >= 1_000) return `${trim((n / 1_000).toFixed(n >= 100_000 ? 0 : 1))}k`;
  return String(n);
}

/** A person's face, or their initial when the photo is missing or broken. */
function CatalystFace({ name, imageUrl, className }: { name: string; imageUrl: string; className: string }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [imageUrl]);
  const initial = Array.from(name.trim())[0]?.toUpperCase() ?? "";
  return (
    <span className={className} aria-hidden="true">
      {imageUrl && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className={s.catalystPillImg} src={imageUrl} alt="" onError={() => setBroken(true)} />
      ) : (
        initial
      )}
    </span>
  );
}

function CatalystCard({ catalyst: c }: { catalyst: TagCatalyst }) {
  return (
    <>
      <div className={s.catalystCardHead}>
        <CatalystFace name={c.name} imageUrl={c.imageUrl} className={`${s.catalystPillFace} ${s.catalystCardFace}`} />
        <div>
          <div className={s.catalystCardName}>{c.name}</div>
          <div className={s.catalystCardMeta}>
            @{c.handle}
            {c.followers != null ? ` · ${formatFollowers(c.followers)} followers` : ""}
          </div>
        </div>
      </div>
      {c.descriptor ? <div className={s.catalystCardRole}>{c.descriptor}</div> : null}
      {c.reason ? <p className={s.catalystCardReason}>{c.reason}</p> : null}
      {c.bio ? <p className={s.catalystCardBio}>{c.bio}</p> : null}
    </>
  );
}

/**
 * One catalyst as a tag button, dressed by the caller: a face pill in the nominate
 * flow, or one more chip in a Spin or Swipe sheet's Tag row. Hovering (or a long
 * press on touch) opens who they are; a tap tags them.
 */
export function CatalystChip({
  catalyst: c,
  on,
  onToggle,
  className,
  children,
  cardTokens = false,
  ...attrs
}: {
  catalyst: TagCatalyst;
  on: boolean;
  onToggle: () => void;
  className: string;
  children: ReactNode;
  /** Outside the flow's .root (a share sheet): the card brings its own colours. */
  cardTokens?: boolean;
  "aria-label"?: string;
  [data: `data-${string}`]: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const clear = (t: typeof hoverTimer) => {
    if (t.current) clearTimeout(t.current);
    t.current = null;
  };
  useEffect(() => () => {
    clear(hoverTimer);
    clear(pressTimer);
  }, []);

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Anchor asChild>
        <button
          {...attrs}
          type="button"
          className={className}
          aria-pressed={on}
          onClick={() => {
            if (longPressed.current) {
              longPressed.current = false;
              return;
            }
            onToggle();
          }}
          onPointerEnter={(e) => {
            if (e.pointerType !== "mouse") return;
            clear(hoverTimer);
            hoverTimer.current = setTimeout(() => setOpen(true), HOVER_OPEN_MS);
          }}
          onPointerLeave={(e) => {
            if (e.pointerType !== "mouse") return;
            clear(hoverTimer);
            setOpen(false);
          }}
          onPointerDown={(e) => {
            if (e.pointerType === "mouse") return;
            longPressed.current = false;
            clear(pressTimer);
            pressTimer.current = setTimeout(() => {
              longPressed.current = true;
              setOpen(true);
            }, LONG_PRESS_MS);
          }}
          onPointerUp={() => clear(pressTimer)}
          onPointerCancel={() => clear(pressTimer)}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
        >
          {children}
        </button>
      </PopoverPrimitive.Anchor>
      {/* No Portal: the card must stay inside the flow's .root to inherit its tokens
          (CSS-module tokens do not reach document.body, g106); a sheet's card carries
          its own (cardTokens). */}
      <PopoverPrimitive.Content
        side="top"
        align="start"
        sideOffset={8}
        className={cardTokens ? `${s.catalystCard} ${s.catalystCardTokens}` : s.catalystCard}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <CatalystCard catalyst={c} />
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Root>
  );
}

/**
 * The tag row under the share message. Pills default off: tagging real people from
 * a fan's own account is the fan's call, pill by pill. While research runs with
 * nothing found yet, placeholder pills hold the row's space so the share buttons
 * below do not jump when the real ones arrive.
 */
export function CatalystTagRow({
  catalysts,
  taggedIds,
  onToggle,
  researching,
}: {
  catalysts: TagCatalyst[];
  taggedIds: ReadonlySet<string>;
  onToggle: (id: string) => void;
  researching: boolean;
}) {
  if (catalysts.length === 0 && !researching) return null;
  const hint = <p className={s.catalystTagHint}>{CATALYST_TAG_HINT}</p>;
  if (catalysts.length === 0) {
    return (
      <div className={s.catalystTagGroup} aria-live="polite">
        <div className={s.catalystTagHead}>
          <span className={s.catalystTagLabel}>Finding people you could tag</span>
          {hint}
        </div>
        <div className={s.catalystTagPills} aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span key={i} className={`${s.catalystPill} ${s.catalystPillGhost}`} />
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className={s.catalystTagGroup} role="group" aria-label="Tag key catalysts">
      {/* The hint reads as the label's subtitle (Ankit, 2026-09-29). */}
      <div className={s.catalystTagHead}>
        <span className={s.catalystTagLabel}>Tag key catalysts</span>
        {hint}
      </div>
      <div className={s.catalystTagPills}>
        {catalysts.slice(0, CATALYST_TAGS_SHOWN).map((c) => {
          const on = taggedIds.has(c.id);
          return (
            <CatalystChip
              key={c.id}
              catalyst={c}
              on={on}
              onToggle={() => onToggle(c.id)}
              className={on ? `${s.catalystPill} ${s.catalystPillOn}` : s.catalystPill}
            >
              <CatalystFace name={c.name} imageUrl={c.imageUrl} className={s.catalystPillFace} />@{c.handle}
            </CatalystChip>
          );
        })}
      </div>
    </div>
  );
}

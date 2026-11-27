// The social feed's draft panel: AI post copy on the left, the share card on
// the right. Cards are drawn by the same candidate families as the admin hub
// and /admin/share-cards (lib/canvas-share/candidates), picked from the list the
// draft route builds for the moment (lib/social-feed/momentCards.ts).

"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/use-toast";
import { Copy, Share2, Loader2 } from "lucide-react";
import { CandidateCanvas, UnavailableFrame } from "@/components/admin/hub/CandidateCanvas";
import { candidateAvailability } from "@/lib/share-templates/shared/availability";
import { CANDIDATE_LABEL, type CandidateData, type CandidateKind, type CandidateTheme } from "@/lib/share-templates/shared/types";
import type { SocialMoment, DraftResponse, SavedMomentCard } from "@/interfaces/campaignSocialFeed";

const THEMES: CandidateTheme[] = ["light", "dark"];

interface Props {
  /** A detected/manual moment, or null in freeform "Create card" mode. */
  moment: SocialMoment | null;
  /** Freeform: no moment, the campaign's own cards only. */
  freeform?: boolean;
  podcastSlug: string;
  xHandle: string;
  token: string | null;
  onSave?: (data: { draftText: string; cardTemplateId: null; cardProps: SavedMomentCard | null }) => void;
  onShared?: () => void;
}

/** A saved draft's card choice, when the row was saved with a candidate card. */
function savedCard(moment: SocialMoment | null): SavedMomentCard | null {
  const props = moment?.cardProps;
  if (!props || typeof props.candidateKind !== "string") return null;
  return {
    candidateKind: props.candidateKind as CandidateKind,
    theme: props.theme === "dark" ? "dark" : "light",
  };
}

export function MomentDraftPanel({ moment, freeform = false, podcastSlug, xHandle, token, onSave, onShared }: Props) {
  const saved = useMemo(() => savedCard(moment), [moment]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState(moment?.draftText ?? "");
  const [cards, setCards] = useState<CandidateData[]>([]);
  const [kind, setKind] = useState<CandidateKind | null>(saved?.candidateKind ?? null);
  const [theme, setTheme] = useState<CandidateTheme>(saved?.theme ?? "light");
  // A new moment (or page) reads its draft again: loading from the render that sees it change.
  const readKey = JSON.stringify([moment?.momentKey, moment?.momentType, moment?.payload ?? null, podcastSlug, xHandle, token, freeform]);
  const [readFor, setReadFor] = useState(readKey);
  if (readFor !== readKey) {
    setReadFor(readKey);
    setLoading(true);
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v2/admin/social-feed/draft", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({
        podcastSlug,
        xHandle,
        ...(moment ? { moment: { momentType: moment.momentType, momentKey: moment.momentKey, payload: moment.payload } } : {}),
      }),
    })
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        if (!json?.success) {
          toast({ title: "Error", description: json?.message || "Could not prepare this card.", variant: "destructive" });
          return;
        }
        const d = json.data as DraftResponse;
        const body = d.hashtags.length ? `${d.text}\n\n${d.hashtags.join(" ")}` : d.text;
        setText((prev) => prev || body);
        setCards(d.cards);
        // Keep a saved choice when the route still offers it; otherwise the
        // moment's own card (the route puts it first).
        setKind((prev) => (prev && d.cards.some((c) => c.kind === prev) ? prev : d.cards[0]?.kind ?? null));
      })
      .catch(() => toast({ title: "Error", description: "Could not prepare this card.", variant: "destructive" }))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [moment?.momentKey, moment?.momentType, moment?.payload, podcastSlug, xHandle, token, freeform]);

  const card = cards.find((c) => c.kind === kind) ?? null;
  const offer = card ? candidateAvailability(card) : null;
  const fileStem = `${podcastSlug}-${xHandle}-${moment ? moment.momentKey.replace(/[:]/g, "-") : card?.kind ?? "card"}`;

  function persist() {
    onSave?.({ draftText: text, cardTemplateId: null, cardProps: card ? { candidateKind: card.kind, theme } : null });
  }

  async function handleCopy() {
    await navigator.clipboard.writeText(text);
    persist();
    toast({ title: "Copied", description: "Post copy copied to clipboard" });
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="space-y-2">
        <Label htmlFor="post-copy">Post copy</Label>
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> {freeform ? "Loading…" : "Generating…"}
          </div>
        ) : (
          <Textarea
            id="post-copy"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            placeholder={freeform ? "Write your post copy…" : undefined}
          />
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={handleCopy} disabled={loading || !text}>
            <Copy className="h-3.5 w-3.5 mr-1.5" /> Copy text
          </Button>
          {!freeform && onSave && (
            <Button size="sm" variant="ghost" onClick={persist} disabled={loading}>
              Save draft
            </Button>
          )}
          {!freeform && onShared && (
            <Button size="sm" variant="outline" onClick={onShared}>
              <Share2 className="h-3.5 w-3.5 mr-1.5" /> Mark shared
            </Button>
          )}
        </div>
      </div>
      <div className="space-y-2">
        {cards.length > 0 && (
          <div className="flex items-center gap-2">
            <Select value={kind ?? undefined} onValueChange={(v) => setKind(v as CandidateKind)}>
              <SelectTrigger className="h-8 text-xs" aria-label="Card">
                <SelectValue placeholder="Card" />
              </SelectTrigger>
              <SelectContent>
                {cards.map((c) => (
                  <SelectItem key={c.kind} value={c.kind} className="text-xs">
                    {CANDIDATE_LABEL[c.kind]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex shrink-0 rounded-md border p-0.5" role="group" aria-label="Card theme">
              {THEMES.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={theme === t}
                  onClick={() => setTheme(t)}
                  className={`rounded px-2 py-1 text-xs capitalize ${theme === t ? "bg-muted font-medium" : "text-muted-foreground"}`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        )}
        {card && offer?.available ? (
          <CandidateCanvas item={card} theme={theme} fileStem={fileStem} />
        ) : card ? (
          <UnavailableFrame kind={card.kind} theme={theme} reason={offer?.reason ?? "Not offered for this data"} />
        ) : (
          <div className="aspect-[1200/630] rounded-md border bg-muted flex items-center justify-center text-xs text-muted-foreground">
            {loading ? "Preparing card…" : "No card"}
          </div>
        )}
      </div>
    </div>
  );
}

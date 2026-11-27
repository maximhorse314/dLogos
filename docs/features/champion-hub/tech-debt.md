# Tech debt: champion-hub

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

## [S2][bug] Welcome modal: seen state is per browser; the airy prototype copies a parser (2026-09-28)

See `docs/features/champion-hub/architecture.md`.

- The landing welcome's "seen" flags live in localStorage (first visit) and sessionStorage (one
  showing per tab session for a shared link). A fan on a second device, or a shared link opened
  in a new tab, sees it again. A per-profile flag would need a table and is not worth it yet.
- The gate waits 900ms after auth resolves for the viewer's own signature (SSR, localStorage or
  the client check). A returning voter on a very slow client check could still see it briefly;
  the page closes it the moment the signature lands. A single server-resolved "has voted" for
  anonymous signers would remove the wait.
- `prototypes/nomination-airy/logic.ts::splitCaseSources` is a copy of
  `components/nomination/NominationContextSection.tsx::parseSourcesFromText`. If the airy page
  graduates, move the parser to one shared module both import.
- The welcome modal's mascot art (`public/images/mascot/dj-zeitgeist.webp`) was cut from the
  DJ the Zeitgeist poster with macOS Vision's subject lift, cropped above the drawn decks. It is a
  480px raster with no master in the repo; when design supplies a transparent source, replace the
  file and measure `WAND_TIP` in `components/nomination/welcome/MascotStage.tsx` again.

## [S3][dx] Page welcomes: the nomination page keeps its own inline gate (2026-09-28)

See `docs/features/champion-hub/architecture.md`.

- The podcast and speaker pages open their welcome through `usePageWelcome`
  (`components/nomination/welcome/usePageWelcome.ts`). The nomination page still runs its own
  copy of the same timing inline in `legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/index.tsx` (landing
  snapshot, interaction guard, 900ms settle, variant draw), because it also waits for the
  viewer's signature and the inviter. Fold it onto the hook (with a "hold" input for those two
  waits) so one timing path serves all three pages. Left for after the vote-card round, which is
  editing the same page file.
- "Seen" for the page welcomes is one localStorage key per kind (`PAGE_WELCOME_SEEN_KEY`), so it
  is per browser, like the nomination welcome.

## [S3][gap] Champion Hub: no per-fan share read, last look is per browser (2026-09-26)

See `docs/features/champion-hub/architecture.md`.

- The Hub and the progress banner check an act off only when the page can prove it. Sharing has
  no per-fan read (`nomination_shares` rows are written by `useShare` but nothing reads them back
  by sharer), so "Share your link" is never marked done. A small read keyed on the viewer's
  profile/invite code would close it.
- "Since you last looked" is per browser (localStorage). A fan on a second device sees the
  first-visit window instead. A per-profile last-seen would fix it if it ever matters.
- The banner counts come from the activity feed page (device-sized limit), not a count query;
  it says "and more" when the whole page is newer than the last look rather than guessing.

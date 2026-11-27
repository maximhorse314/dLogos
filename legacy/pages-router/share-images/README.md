# Retired share-image drawers

The share-image drawers the registry (`lib/share-templates/registry.ts`) no longer uses, kept
unbuilt per the legacy rule (docs/playbooks/page.md §17): the pre-register guest/podcast/speaker
"default" drawers, the sponsor and boosted cards, the browser renderers that drew a card in the tab
for upload (`render-*`), and the preview scripts for them. The voter and backer (boost) cards were
ported into the register first (`lib/share-templates/nomination/draw-voter-card.ts`,
`lib/share-templates/boost/draw-backer-card.ts`). Nothing imports this folder.

`lib/seo/resolveOgImageUrl.ts` (the browser-side existence check, `imageUrlIsReachable`) followed on
2026-10-14 once the Admin Hub stopped calling it: share images are polled on storage with
`waitForShareImage` (`lib/share-templates/probe.ts`) and the og chain checks on the server.

The catalyst card's `next/og` route (`app/c/[identifier]/card/route.tsx`, with its Satori layout
`app/c/_lib/cardImage.tsx`) followed on 2026-10-15: the card is the registry's
`nomination.catalyst-card` (`lib/share-templates/nomination/draw-catalyst-card.ts`), drawn and stored
by the draw route like every other share image. Its model now lives in `lib/catalysts/cardData.ts`.

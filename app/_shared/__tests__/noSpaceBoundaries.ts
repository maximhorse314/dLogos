/**
 * THE `<Suspense>` BOUNDARIES THAT HOLD NOTHING, AND WHY (suspenseFallbacks.test.ts).
 *
 * Every other boundary has a skeleton of its region's final size and shape
 * (docs/playbooks/page.md §5). A boundary belongs here only when what it streams takes no
 * space on the page: JSON-LD, a side effect with no output, the click host, a first-visit
 * modal or dialog, an admin- or owner-only island, or a view swap over cached content that is
 * already on screen. A line that renders nothing on most pages is not one
 * of these: give it a skeleton. One entry per boundary, named by its file and its first child;
 * the boundary carries a one-line comment saying the same.
 */
export type NoSpaceBoundary = { file: string; child: string; reason: string };

export const NO_SPACE_BOUNDARIES: NoSpaceBoundary[] = [
  // The app shell
  { file: "app/(app)/_components/shell/AppShell.tsx", child: "OnboardingLauncher", reason: "opens the onboarding modal after a sign-up" },
  { file: "app/(app)/_components/shell/AppShell.tsx", child: "ReturnScroll", reason: "side effect: restores the scroll on a return; reads the path, so it waits on prerender" },
  { file: "app/(app)/layout.tsx", child: "NavDepthTracker", reason: "side effect: tracks navigation depth; reads the path, so it waits on prerender" },
  { file: "app/(standalone)/nominate/_components/islands/FlowProviders.tsx", child: "CarryOnboarding", reason: "side effect: carries ?auth= across the flow" },
  { file: "app/(standalone)/nominate/_components/StepPage.tsx", child: "RailFacts", reason: "side effect: hands the resolved entry to the layout's rail" },
  { file: "app/(standalone)/nominate/_components/StepPage.tsx", child: "StepFacts", reason: "side effect: sends a URL that belongs on another step there, else hands the step's data to its frame's controls" },
  { file: "app/(standalone)/nominate/_components/StepPage.tsx", child: "PickerRedirect", reason: "side effect: sends a picker URL that belongs on another step there" },
  { file: "app/(standalone)/nominate/_components/islands/PickerStage.tsx", child: "UrlSync", reason: "side effect: hands the flow's query to the picker (useSearchParams)" },
  { file: "app/(standalone)/nominate/_components/PickerHoles.tsx", child: "SocketMarkNamed", reason: "the URL's mark drawn over the built socket's reserved box and name line (its pulse once the URL names the side); nothing for a URL naming no one there" },
  { file: "app/(standalone)/nominate/_components/PickerHoles.tsx", child: "VoterLineNamed", reason: "the URL's voter line in the picker's reserved voter-line slot (its pulse once the URL names a pair); nothing otherwise" },
  { file: "app/(standalone)/nominate/_components/PickerHoles.tsx", child: "VoteNowNamed", reason: "the URL's pair's Vote now in the picker's reserved Vote now row (min-height held); nothing unless the URL names a whole pair" },
  { file: "app/(standalone)/nominate/_components/PickerHoles.tsx", child: "PickerAnswerBody", reason: "side effect: hands the page's answer for its URL's pair to the picker's reads" },
  { file: "app/(standalone)/nominate/_components/StepPage.tsx", child: "TeaserOffers", reason: "side effect: hands the teaser pairs' pledge offers to the picker's Vote now (per request); renders nothing" },
  { file: "app/(app)/(home)/_components/landing/Hero.tsx", child: "TeaserOffers", reason: "side effect: hands the teaser pairs' pledge offers to the hero's Vote now (content tier); renders nothing" },
  { file: "app/(standalone)/nominate/_components/frames/RallyFrame.tsx", child: "RallyFacts", reason: "side effect: hands Rally's data (signed in: the viewer part's) to its frame's controls, or sends a fan with no vote to Shape" },
  { file: "app/(standalone)/nominate/_components/frames/PledgeFrame.tsx", child: "PledgeViewer", reason: "side effect: hands who the signed-in fan is to the pledge form (ViewerSwap); renders nothing" },
  { file: "app/_shared/share/AddCatalystGate.tsx", child: "AddCatalystIfAllowed", reason: "a role-gated + beside the row's label (CLAUDE.md §3 rule 19): streams in or renders nothing, moves nothing" },

  { file: "app/(standalone)/sponsors/_components/sections.tsx", child: "LiveEstimator", reason: "the estimator: a dialog over the page, opened from its links" },

  // Home and the browse indexes
  { file: "app/(app)/(home)/_components/landing/Landing.tsx", child: "CrawlerBlock", reason: "JSON-LD and an sr-only list" },
  { file: "app/(app)/explore/page.tsx", child: "CrawlerBlock", reason: "JSON-LD and an sr-only list" },
  { file: "app/(app)/nominations/page.tsx", child: "CrawlerBlock", reason: "JSON-LD and an sr-only list" },
  { file: "app/(app)/podcasts/(index)/page.tsx", child: "CrawlerBlock", reason: "JSON-LD and an sr-only list" },
  { file: "app/(app)/speakers/page.tsx", child: "CrawlerBlock", reason: "JSON-LD and an sr-only list" },
  { file: "app/(app)/explore/page.tsx", child: "RailsFitRegion", reason: "a <style> fitting the rails' skeleton to this build's rails" },
  { file: "app/(app)/nominations/page.tsx", child: "RailsFitRegion", reason: "a <style> fitting the rails' skeleton to this build's rails" },
  { file: "app/(app)/podcasts/(index)/page.tsx", child: "RailsFitRegion", reason: "a <style> fitting the rails' skeleton to this build's shelves" },
  { file: "app/(app)/speakers/page.tsx", child: "RailsFitRegion", reason: "a <style> fitting the rails' skeleton to this build's shelves" },

  // Nomination page
  { file: "app/(app)/podcasts/[slug]/guests/[xHandle]/_components/NominationBody.tsx", child: "HeadRegion", reason: "JSON-LD and the address swap" },
  { file: "app/(app)/podcasts/[slug]/guests/[xHandle]/_components/NominationBody.tsx", child: "SideEffectsRegion", reason: "side effects with no output" },
  { file: "app/(app)/podcasts/[slug]/guests/[xHandle]/_components/NominationBody.tsx", child: "ActionHostRegion", reason: "the click host: dialogs over the page" },
  { file: "app/(app)/podcasts/[slug]/guests/[xHandle]/_components/NominationBody.tsx", child: "SkeletonFitEntityRegion", reason: "a <style> fitting the skeletons to the nomination's layout and hero" },
  { file: "app/(app)/podcasts/[slug]/guests/[xHandle]/_components/NominationBody.tsx", child: "SkeletonFitContentRegion", reason: "a <style> fitting the skeletons to what the nomination's sections hold (its first half)" },
  { file: "app/(app)/podcasts/[slug]/guests/[xHandle]/_components/NominationBody.tsx", child: "SkeletonFitContentRegion", reason: "the content fit's second <style>, each under 500 B" },
  { file: "app/(app)/podcasts/[slug]/_components/panel/eventRoutes.tsx", child: "EventFit", reason: "a <style> fitting the event pages' skeletons to the address's event" },

  // Podcast page
  { file: "app/(app)/podcasts/[slug]/page.tsx", child: "HeadRegion", reason: "JSON-LD" },
  { file: "app/(app)/podcasts/[slug]/page.tsx", child: "ActionHostRegion", reason: "the click host: dialogs over the page" },
  { file: "app/(app)/podcasts/[slug]/page.tsx", child: "SideEffectsRegion", reason: "side effects (seeding, catalog sync, the share card) with no output" },
  { file: "app/(app)/podcasts/[slug]/page.tsx", child: "WelcomeRegion", reason: "the first-visit welcome modal" },
  { file: "app/(app)/podcasts/[slug]/page.tsx", child: "SkeletonFitEntityRegion", reason: "a <style> fitting the skeletons to the show's layout and hero" },
  { file: "app/(app)/podcasts/[slug]/page.tsx", child: "SkeletonFitContentRegion", reason: "a <style> fitting the skeletons to what the show's sections hold" },

  // Episode page
  { file: "app/(app)/podcasts/[slug]/episodes/[episodeSlug]/page.tsx", child: "HeadRegion", reason: "JSON-LD and a hidden data attribute" },
  { file: "app/(app)/podcasts/[slug]/episodes/[episodeSlug]/page.tsx", child: "ActionHostRegion", reason: "the click host: dialogs over the page" },
  { file: "app/(app)/podcasts/[slug]/episodes/[episodeSlug]/page.tsx", child: "SideEffectsRegion", reason: "a side effect (the stale-catalog refresh) with no output" },
  { file: "app/(app)/podcasts/[slug]/episodes/[episodeSlug]/page.tsx", child: "SkeletonFitEntityRegion", reason: "a <style> fitting the skeletons to the episode's hero and transcript sections" },
  { file: "app/(app)/podcasts/[slug]/episodes/[episodeSlug]/page.tsx", child: "SkeletonFitContentRegion", reason: "a <style> fitting the skeletons to what the episode's sections hold" },
  { file: "app/_shared/sections/episode/EpisodeHero.tsx", child: "PlayerMarks", reason: "ticks and markers positioned absolutely over the waveform" },

  // Profile page
  { file: "app/(app)/profiles/[slug]/page.tsx", child: "HeadRegion", reason: "JSON-LD" },
  { file: "app/(app)/profiles/[slug]/page.tsx", child: "ActionHostRegion", reason: "the click host: dialogs over the page" },
  { file: "app/(app)/profiles/[slug]/page.tsx", child: "SideEffectsRegion", reason: "side effects with no output" },
  { file: "app/(app)/profiles/[slug]/page.tsx", child: "WelcomeRegion", reason: "the first-visit welcome modal" },
  { file: "app/(app)/profiles/[slug]/page.tsx", child: "SkeletonFitEntityRegion", reason: "a <style> fitting the skeletons to the profile's view, section order and hero" },
  { file: "app/(app)/profiles/[slug]/page.tsx", child: "SkeletonFitContentRegion", reason: "a <style> fitting the skeletons to what the profile's sections and lists hold" },
  { file: "app/(app)/profiles/[slug]/page.tsx", child: "ForcedViewRegion", reason: "view swap: only a ?v= naming the other view renders it; the cached default view stays on screen until it does" },
  { file: "app/(app)/profiles/[slug]/page.tsx", child: "OwnerRegion", reason: "owner-only island: renders only on the viewer's own profile, so a skeleton would shift every other visitor's page" },

  // Blog post
  { file: "app/(app)/blog/[slug]/page.tsx", child: "HeadRegion", reason: "JSON-LD" },
  { file: "app/(app)/blog/[slug]/page.tsx", child: "SkeletonFitRegion", reason: "a <style> fitting the skeletons to the post's hero, body and Keep reading" },

  // Polls
  { file: "app/(app)/polls/page.tsx", child: "BoardFit", reason: "a <style> fitting the board's skeleton to this build's polls" },
  { file: "app/(app)/polls/page.tsx", child: "LiveNumbers", reason: "side effect: hands the live counts and the viewer's votes to the cards" },
  { file: "app/(app)/polls/[slug]/page.tsx", child: "HeadRegion", reason: "JSON-LD and the page view" },
  { file: "app/(app)/polls/[slug]/page.tsx", child: "LiveNumbers", reason: "side effect: hands the live counts and the viewer's vote to the cards" },
  { file: "app/(app)/polls/[slug]/page.tsx", child: "CardFitRegion", reason: "a <style> fitting the card's skeleton to the poll" },
  { file: "app/(app)/polls/[slug]/page.tsx", child: "RelatedFitRegion", reason: "a <style> fitting the related polls' skeleton to them" },

  // Shared
  { file: "app/_shared/sections/polls/islands/PollCard.tsx", child: "PollShareDialog", reason: "a dialog over the page" },
];

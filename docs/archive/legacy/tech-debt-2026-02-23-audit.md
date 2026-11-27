# Tech Debt Audit Report

**Date:** 2026-02-23
**Scope:** Full codebase analysis for unused code, dead features, and cleanup opportunities

---

## Table of Contents

1. [Executive Summary](#executive-summary)
2. [Web3 / Blockchain Dead Code](#1-web3--blockchain-dead-code)
3. [Unused npm Dependencies](#2-unused-npm-dependencies)
4. [Dead Hooks & Contexts](#3-dead-hooks--contexts)
5. [Unused Components](#4-unused-components)
6. [Dead API Routes](#5-dead-api-routes)
7. [Unused Services, Utils & Lib Files](#6-unused-services-utils--lib-files)
8. [Dead Pages](#7-dead-pages)
9. [Unused Supabase Tables](#8-unused-supabase-tables)
10. [Junk Files, Prototypes & Misc](#9-junk-files-prototypes--misc)
11. [Duplicate / Redundant Code](#10-duplicate--redundant-code)
12. [Code Quality Issues](#11-code-quality-issues)
13. [Security Concerns](#12-security-concerns)
14. [Cleanup Checklist](#cleanup-checklist)

---

## Executive Summary

The dLogos codebase has evolved from a **Web3 NFT crowdfunding platform** ("Logos") into a **podcast nomination / petition platform**. This pivot left behind significant dead code across every layer of the stack. Key findings:

| Category | Dead Items | Est. Files Removable |
|----------|-----------|---------------------|
| Web3/Blockchain code | 3 unused packages, 1 unused ABI, disabled minting | ~15 files |
| npm dependencies | 12-15 unused packages | package.json cleanup |
| Dead hooks | 5 confirmed dead | 5 files |
| Unused components | 15+ confirmed unused | ~20 files |
| Dead API routes (v1) | 15+ endpoints with no callers | ~20 files |
| Dead services/utils/lib | 8 files with zero imports | 8 files |
| Dead pages | 3 empty pages + 14 prototype pages | 17 files |
| Unused Supabase tables | 2 confirmed + 4 legacy Web3 tables | DB cleanup |
| Junk files & misc | Scripts, debug files, .DS_Store, stale docs | ~15 files |
| Duplicates | 3x ClientOnly, 2x splitAPI, SWR+ReactQuery | consolidation |

**Estimated total removable files: ~120+**

---

## 1. Web3 / Blockchain Dead Code

The original "dLogos" product was a Web3 crowdfunding platform for podcasts using smart contracts on Base chain. The product has since pivoted to a petition/signature-based model. Much of the Web3 infrastructure remains.

### 1a. Completely Unused Web3 Packages

| Package | Status | Action |
|---------|--------|--------|
| `@web3modal/ethereum` | Zero imports in codebase | **DELETE from package.json** |
| `@web3modal/react` | Zero imports in codebase | **DELETE from package.json** |
| `alchemy-sdk` | Zero imports in codebase | **DELETE from package.json** |
| `nft.storage` | Only in commented-out minting code | **DELETE from package.json** |

### 1b. Disabled Minting Feature (~150 lines commented out)

| File | Issue |
|------|-------|
| `pages/api/v1/logos/[logoId]/mint.ts` | Entire minting logic commented with `TODO: MINTING_FEATURE` |
| `utils/mint.ts` | NFT HTML generation; contract interaction commented out |

**Action:** Delete both files if minting is permanently abandoned. If planned for future, move to a feature branch.

### 1c. Unused Contract ABI

| File | Status |
|------|--------|
| `pages/api/v1/_contracts/dLogosOwner.json` (9.1KB) | Not imported anywhere |

**Action:** Delete `dLogosOwner.json`.

### 1d. Duplicate Split ABI Definitions

| File | Status |
|------|--------|
| `hooks/splitAPI.ts` | 484-line ABI definition |
| `components/logo/splitAPI.ts` | Duplicate 484-line ABI definition |

**Action:** Consolidate into single file, delete duplicate.

### 1e. Web3 Pages That Return Empty Components

| Page | Issue |
|------|-------|
| `pages/nft-verify/[logoId].tsx` | Returns `<></>` - completely empty |
| `pages/new.tsx` | Returns empty wrapper - creation flow disabled |

**Action:** Delete both pages.

### 1f. Legacy Web3 Tables (Supabase)

| Table | Purpose | Code Refs | Action |
|-------|---------|-----------|--------|
| `logos` | NFT crowdfunding objects | 19 (mostly v1 APIs) | Review for deprecation |
| `backers` | NFT backers | 6 | Review for deprecation |
| `logo_votes` | Logo upvotes | 4 | Review for deprecation |
| `logonft_owners` | NFT holder records | 2 | Review for deprecation |

---

## 2. Unused npm Dependencies

### 2a. Confirmed Unused (Zero Imports)

| Package | Size Impact | Action |
|---------|------------|--------|
| `@web3modal/ethereum` | ~50KB | **DELETE** |
| `@web3modal/react` | ~100KB | **DELETE** |
| `alchemy-sdk` | ~500KB | **DELETE** |
| `nft.storage` | ~200KB | **DELETE** |
| `micro` | ~10KB | **DELETE** - no imports found |

### 2b. Duplicate Functionality

| Pair | Issue | Action |
|------|-------|--------|
| `formik` + `react-hook-form` | Two form libraries | **DELETE `formik`** - `react-hook-form` is the primary |
| `swr` + `@tanstack/react-query` | Two data-fetching libs | **DELETE `@tanstack/react-query`** - 72 hooks use SWR, zero use React Query |
| `twitter-api-sdk` + `twitter-api-v2` | Two Twitter clients | Audit which is used, remove other |
| `cheerio` + `node-html-parser` | Two HTML parsers | Audit which is used, remove other |
| `telegram` + `node-telegram-bot-api` | Two Telegram libs | Audit which is used, remove other |

### 2c. Likely Unused (Verify Before Removing)

| Package | Usage | Action |
|---------|-------|--------|
| `globe.gl` + `three` | 3D globe - only in prototype pages | **DELETE if prototypes removed** |
| `react-social-icons` | Minimal usage | Verify, consider removing |
| `react-social-media-embed` | Minimal usage | Verify, consider removing |
| `react-confetti` | Celebration animation | Verify still used |
| `next-pwa` | PWA support | Verify if PWA is still desired |
| `apify-client` | Twitter scraping | Verify still active |

### 2d. Heavy Dependencies Worth Auditing

| Package | Est. Bundle Size | Usage |
|---------|-----------------|-------|
| `moralis` | ~1MB | Only used for ETH/USD price in 1 API route |
| `@0xsplits/splits-sdk` + `splits-sdk-react` | ~500KB | Revenue distribution - verify if active |
| `puppeteer-core` + `@sparticuz/chromium` | ~50MB (node) | Infographic generation |
| `@elastic/elasticsearch` | ~200KB | Search functionality |
| `openai` | ~100KB | AI features |
| `stripe` | ~300KB | Payment processing |

---

## 3. Dead Hooks & Contexts

### 3a. Confirmed Dead Hooks (Zero Imports)

| Hook | File | Description | Action |
|------|------|-------------|--------|
| `useStats` | `hooks/useStats.ts` | Dashboard stats (depends on useUSDPrice) | **DELETE** |
| `useUSDPrice` | `hooks/useUSDPRice.ts` | USD price conversion (only used by useStats) | **DELETE** |
| `useTopicShare` | `hooks/useTopicShare.ts` | Topic sharing tracking | **DELETE** |
| `useMediaQuery` | `hooks/useMediaQuery.ts` | Responsive design detection | **DELETE** |
| `useUtmCampaign` | `hooks/useUtmCampaign.ts` | UTM campaign tracking | **DELETE** |
| `useNominationMedia` | `hooks/useNominationMedia.ts` | Nomination media management | **DELETE** |

### 3b. Minimally Used Hooks (1-2 imports - review)

| Hook | Imports | Used By |
|------|---------|---------|
| `useGoogle` | 2 | AuthenticationDialog (may not actually use it) |
| `useWalletSignPetition` | 2 | SignPetitionCard only |
| `useKOLMoments` | 2 | Minimal usage |
| `useKolsCount` | 2 | Minimal usage |
| `usePodcastsCount` | 2 | Minimal usage |

### 3c. Library Mismatch

| Issue | Detail | Action |
|-------|--------|--------|
| SWR vs React Query | 72 hooks use SWR; React Query installed but ZERO hooks use it | **Remove `@tanstack/react-query`** from deps |

---

## 4. Unused Components

### 4a. Confirmed Unused (Zero Production Imports)

| Component | Path | Description | Action |
|-----------|------|-------------|--------|
| `ENSAvatar` | `components/ENSAvatar.tsx` | Ethereum Name Service avatar | **DELETE** |
| `ProposalBanner` | `components/ProposalBanner.tsx` | Returns empty fragment, all code commented | **DELETE** |
| `MainnetBanner` | `components/MainnetBanner.tsx` | Beta warning banner | **DELETE** |
| `PrototypeBanner` | `components/PrototypeBanner.tsx` | Prototype indicator banner | **DELETE** |
| `BeneficiariesCarousel` | `components/BeneficiariesCarousel.tsx` | Unimplemented beneficiary feature | **DELETE** |
| `BeneficiaryLookup` | `components/BeneficiaryLookup.tsx` | Companion to above | **DELETE** |
| `FeaturedPodcasts` | `components/FeaturedPodcasts.tsx` | Never integrated | **DELETE** |
| `LogoModal` | `components/LogoModal.tsx` | Logo/NFT video modal | **DELETE** |
| `NFTPreview` | `components/logo/NFTPreview.tsx` | NFT preview | **DELETE** |
| `MintOnlyButton` | `components/logo/MintOnlyButton.tsx` | NFT minting button | **DELETE** |
| `CollapsibleSection` | `components/ui/atoms/CollapsibleSection.tsx` | Superseded by Accordion | **DELETE** |
| `StyledText` | `components/StyledText.tsx` | Superseded by design system | **DELETE** |
| `PerfectMatchBadge` | `components/ui/organisms/perfect-match-badge/` | Storybook-only, never in production | **DELETE** |
| `ShowcaseCover` | `components/ui/organisms/showcase-cover/` | Never connected to any page | **DELETE** |

### 4b. Prototype-Only Components (Delete if prototypes removed)

| Component | Path |
|-----------|------|
| `ShareTopicModal` | `components/prototypes/ShareTopicModal.tsx` |
| `TopicGlobe` | `components/prototypes/TopicGlobe.tsx` |
| `TopicSummaryCard` | `components/prototypes/TopicSummaryCard.tsx` |

### 4c. Duplicate Implementations

| Component | Locations | Action |
|-----------|-----------|--------|
| `ClientOnly` | `components/client-only.tsx` (dynamic wrapper) | **Consolidate** to single |
| `ClientOnly` | `components/ClientOnly.tsx` (HOC version) | implementation |
| `ClientOnly` | `components/common/ClientOnly.tsx` (hooks-based) | Keep hooks-based version |

---

## 5. Dead API Routes

### 5a. V1 Routes - Largely Deprecated

The entire `pages/api/v1/` tree is legacy from the Web3 era. Most endpoints have been superseded by v2.

#### Confirmed Dead V1 Routes (No Frontend Callers)

| Endpoint | File | Reason |
|----------|------|--------|
| `GET /api/v1/test` | `pages/api/v1/test.ts` | Test endpoint |
| `GET /api/v1/token/getUSDPrice` | `pages/api/v1/token/getUSDPrice.ts` | No callers |
| `GET /api/v1/notifications` | `pages/api/v1/notifications/index.ts` | All refs commented out |
| `POST /api/v1/auth/unlink` | `pages/api/v1/auth/unlink.ts` | All refs commented out |
| `GET /api/v1/votes/[logoId]` | `pages/api/v1/votes/[logoId].ts` | No callers |
| `POST /api/v1/pledge/comment` | `pages/api/v1/pledge/comment.ts` | All refs commented |
| `GET /api/v1/profile/logos/invitations` | `pages/api/v1/profile/logos/invitations.ts` | All refs commented |
| `GET /api/v1/profile/xHandle/[xHandle]` | `pages/api/v1/profile/xHandle/[xHandle].ts` | All refs commented |
| `GET /api/v1/profile/details` | `pages/api/v1/profile/details.ts` | No callers |
| `POST /api/v1/speakers/invite` | `pages/api/v1/speakers/invite.ts` | No callers |
| `POST /api/v1/logos/[logoId]/ai` | `pages/api/v1/logos/[logoId]/ai/index.ts` | OpenAI chat commented |
| `POST /api/v1/logos/[logoId]/mint` | `pages/api/v1/logos/[logoId]/mint.ts` | Minting disabled |
| `GET /api/v1/logos/[logoId]/similarity` | `pages/api/v1/logos/[logoId]/similarity.ts` | No callers |
| `GET /api/v1/logos/byLogoId/[logoID]` | `pages/api/v1/logos/byLogoId/[logoID].ts` | Duplicate endpoint |
| `POST /api/v1/logonft-owners/[logoId]` | `pages/api/v1/logonft-owners/[logoId].ts` | Telegram NFT reg |
| `GET /api/v1/misc/accounts/primary-addresses` | `pages/api/v1/misc/accounts/primary-addresses.ts` | No callers |

**Action:** Consider deleting the entire `pages/api/v1/` directory. If any v1 routes are still needed, migrate them to v2 first.

### 5b. Possibly Unused V2 Routes

These V2 endpoints had no frontend callers found, but may be used by admin tools or external integrations:

| Endpoint | File | Notes |
|----------|------|-------|
| `POST /api/v2/profiles/claim` | `pages/api/v2/profiles/claim.ts` | No callers found |
| `POST /api/v2/profiles/add-fans` | `pages/api/v2/profiles/add-fans.ts` | No callers found |
| `GET /api/v2/profiles/recent-dialogues` | `pages/api/v2/profiles/recent-dialogues.ts` | No callers found |
| `GET /api/v2/profiles/research/[profileId]` | `pages/api/v2/profiles/research/[profileId].ts` | No callers found |
| `POST /api/v2/feedbacks` | `pages/api/v2/feedbacks.ts` | No callers found |
| `POST /api/v2/feedbacks/with-attachments` | `pages/api/v2/feedbacks/with-attachments.ts` | No callers found |
| `POST /api/v2/submit-petition` | `pages/api/v2/submit-petition.ts` | No callers found |
| `GET /api/v2/oembed/reddit` | `pages/api/v2/oembed/reddit.ts` | No callers found |
| `GET /api/v2/podcast-suggestions` | `pages/api/v2/podcast-suggestions.ts` | No callers found |
| `GET /api/v2/speaker-suggestions` | `pages/api/v2/speaker-suggestions.ts` | No callers found |
| `POST /api/v2/crowdsource-media` | `pages/api/v2/crowdsource-media.ts` | No callers found |

**Action:** Verify each against admin panel usage and n8n automations before deleting.

---

## 6. Unused Services, Utils & Lib Files

### 6a. Dead Services

| File | Description | Imports | Action |
|------|-------------|---------|--------|
| `services/ai.ts` | AIService class (OpenAI) | 0 | **DELETE** |

### 6b. Dead Utilities

| File | Description | Imports | Action |
|------|-------------|---------|--------|
| `utils/inviteCodeUtils.ts` | Invite code generation/validation | 0 | **DELETE** |
| `utils/showcaseMappers.ts` | Podcast/speaker showcase mapping | 0 | **DELETE** |
| `utils/stripHtml.ts` | HTML tag stripping | 0 | **DELETE** |
| `utils/recentlyVisited.ts` | Recently visited tracking | 0 | **DELETE** |

### 6c. Dead Lib Files

| File | Description | Imports | Action |
|------|-------------|---------|--------|
| `lib/load-petitions.ts` | Petition data loader | 0 | **DELETE** |
| `lib/load-podcasts.ts` | Podcast data loader | 0 | **DELETE** |

### 6d. Dead Data Files

| File | Description | Imports | Action |
|------|-------------|---------|--------|
| `data/mockHowItWorksData.ts` | Mock data | 0 | **DELETE** |
| `data/mockPodcastStages.ts` | Mock data | 0 | **DELETE** |
| `data/mockPodcastData.ts` | Mock data | 0 | **DELETE** |
| `data/mockBannerData.ts` | Mock data | 0 | **DELETE** |

### 6e. Dead Types

| File | Description | Imports | Action |
|------|-------------|---------|--------|
| `types/faq.ts` | FAQ type definitions | 0 | **DELETE** |

---

## 7. Dead Pages

### 7a. Empty/Broken Pages

| Page | Issue | Action |
|------|-------|--------|
| `pages/nft-verify/[logoId].tsx` | Returns `<></>` | **DELETE** |
| `pages/new.tsx` | Returns empty wrapper | **DELETE** |
| `pages/home.tsx` | Redundant - same as index.tsx | **DELETE** |

### 7b. Prototype Pages (14 files)

All under `pages/prototypes/` - accessible but not linked in navigation:

| Page | Feature |
|------|---------|
| `dialogue-shaper.tsx` | Dialogue system prototype |
| `ds-simple.tsx` | Design system prototype |
| `fan-home-dashboard.tsx` | Fan dashboard |
| `pledge-builder.tsx` | Pledge mechanism |
| `podcast-detail.tsx` | Podcast detail |
| `speaker-profile.tsx` | Speaker profile |
| `signal.tsx` | Signal/voting |
| `topics.tsx` | Topics system |
| `organizations.tsx` | Organizations |
| `zeitgeist-topics.tsx` | Zeitgeist integration |
| `zeitgeist-topics/[topicId].tsx` | Zeitgeist detail |
| `explore-nominations.tsx` | Explore nominations |
| `landing.tsx` | Alternative landing page |
| `organization-detail.tsx` | Organization detail |

**Action:** These are documented prototypes (see `docs/archive/legacy/features/PROTOTYPES.md`). Review whether they still provide value. If not, delete entire `pages/prototypes/` and `prototypes/` directories.

---

## 8. Unused Supabase Tables

### 8a. Confirmed Unused Tables

| Table | Purpose | Code Refs | Action |
|-------|---------|-----------|--------|
| `x_pod_conversations` | Twitter Spaces tracking | 0 | **DELETE** |
| `zeitgeist_automation` | Prediction market data | 0 | **DELETE** |

### 8b. Legacy Web3 Tables (Candidates for Deprecation)

| Table | Purpose | Code Refs | Notes |
|-------|---------|-----------|-------|
| `logos` | NFT crowdfunding campaigns | 19 | Mostly in v1 APIs |
| `backers` | NFT campaign backers | 6 | Web3 crowdfunding |
| `logo_votes` | Logo upvotes | 4 | Legacy voting |
| `logonft_owners` | NFT holder records | 2 | NFT tracking |
| `proposers` | Proposal authors | 2 | Minimal usage |

**Action:** If the Web3/Logos feature is permanently abandoned, plan a migration to drop these tables (after data backup).

### 8c. Transitional Tables (Migration In Progress)

| Table | Status | Notes |
|-------|--------|-------|
| `podcast_nomination_votes` | Being replaced by `nomination_signatures` | Keep until migration is complete |

---

## 9. Junk Files, Prototypes & Misc

### 9a. Files to Delete Immediately

| File/Pattern | Type | Action |
|--------------|------|--------|
| `.DS_Store` (10 occurrences) | macOS system files | **DELETE** + add to .gitignore |
| `.next/cache/webpack/*/*.pack.gz.old` | Stale webpack cache | **DELETE** |
| `public/generated/debug-figma.html` | Debug artifact | **DELETE** |
| `figma-plugin.zip` | Archived plugin | **DELETE** |
| `schemas.txt` (38KB) | Stale schema dump | **DELETE** (migrations are authoritative) |

### 9b. Files to Review

| File/Directory | Type | Notes |
|----------------|------|-------|
| `figma-plugin/` | Figma plugin source | Appears abandoned; not in package.json |
| `worker/index.ts` | Service worker | Not registered anywhere |
| `scripts/infographic-templates/index.js` | Template code | Unused |
| `scripts/generate-nomination-infographic.js` | One-off script | Manual tool |
| `scripts/generate-avatar-collage.js` | One-off script | Manual tool |
| `ICE_Shooting.md` | Root-level doc | Unclear if relevant |
| `public/prototypes/assets/test_video_topic.MP4` | Test video | 520KB test asset |
| `public/images/test_update.png` | Test image | Test asset |
| `public/images/test_2.png` | Test image | Test asset |

### 9c. Mocks Directory

| File | Status | Notes |
|------|--------|-------|
| `mocks/handlers.ts` | Minimal | Only 1 handler defined |
| `mocks/server.ts` | Boilerplate | MSW setup but no tests using it |

**Action:** If MSW is not being used for tests, delete the mocks directory.

---

## 10. Duplicate / Redundant Code

| Duplication | Files | Action |
|-------------|-------|--------|
| 3x `ClientOnly` component | `components/client-only.tsx`, `components/ClientOnly.tsx`, `components/common/ClientOnly.tsx` | Keep one, delete others |
| 2x `splitAPI.ts` | `hooks/splitAPI.ts`, `components/logo/splitAPI.ts` | Consolidate into one |
| 2x global styles | `styles/global.css`, `styles/globals.css` | Merge into one |
| `formik` + `react-hook-form` | Both in package.json | Remove `formik` |
| `swr` + `@tanstack/react-query` | Both in package.json | Remove `@tanstack/react-query` |
| `twitter-api-sdk` + `twitter-api-v2` | Both in package.json | Audit and remove one |
| `cheerio` + `node-html-parser` | Both in package.json | Audit and remove one |
| `telegram` + `node-telegram-bot-api` | Both in package.json | Audit and remove one |
| `pages/home.tsx` + `pages/index.tsx` | Both render same content | Delete `home.tsx` |

---

## 11. Code Quality Issues

### 11a. Console.log Statements

**198 `console.log` statements found in production code** (pages/ and components/).

**Action:** Audit and remove unnecessary console.logs. Keep only essential error logging. Consider adding ESLint rule `no-console` with `warn` level.

### 11b. TODO/FIXME Comments

**32 TODO/FIXME comments found** across the codebase.

Notable files:
- `pages/podcasts/[slug]/guests/[xHandle]/comment.tsx` - 4 TODOs
- `components/podcast/HostDashboard.tsx` - Multiple TODOs
- `components/logo/Timeline.tsx` - 3 TODOs
- `utils/mint.ts` - `TODO: MINTING_FEATURE`
- `pages/api/v1/logos/[logoId]/mint.ts` - `TODO: MINTING_FEATURE`

**Action:** Triage TODOs - resolve, create tickets, or delete stale ones.

### 11c. Commented-Out Code Blocks

Significant blocks of commented-out code in:
- `pages/api/v1/logos/[logoId]/mint.ts` (~150 lines)
- `utils/mint.ts` (~100 lines)
- `pages/api/v1/notifications/` (entire references)
- Various v1 API routes with commented callers

**Action:** Delete commented-out code. Use git history if needed later.

---

## 12. Security Concerns

### 12a. Hardcoded Password

| File | Issue | Severity |
|------|-------|----------|
| `pages/api/verify-password.ts` | Password `"WeNeedMoreDialogue"` hardcoded | **HIGH** |

**Action:** Move to environment variable only. Hash server-side.

### 12b. Admin Access via Email Pattern

| Pattern | Issue |
|---------|-------|
| `email LIKE '%@dlogos.xyz'` | Used in RLS policies and API routes for admin checks |

**Action:** Implement proper RBAC with admin roles table instead of email domain matching.

### 12c. External API Key Auth

| File | Issue |
|------|-------|
| `pages/api/v2/external/upload-votes.ts` | Simple `X-API-Key` header auth without IP whitelisting |

**Action:** Add IP allowlisting. Consider OAuth2 for partner integrations.

---

## Cleanup Checklist

### Phase 1: Quick Wins (Low Risk)

- [ ] Delete `.DS_Store` files and add to `.gitignore`
- [ ] Delete `public/generated/debug-figma.html`
- [ ] Delete `figma-plugin.zip`
- [ ] Delete `schemas.txt`
- [ ] Delete `.next/cache/webpack/*/*.pack.gz.old`
- [ ] Delete test images from `public/images/`
- [ ] Delete dead hooks: `useStats`, `useUSDPRice`, `useTopicShare`, `useMediaQuery`, `useUtmCampaign`, `useNominationMedia`
- [ ] Delete dead utils: `inviteCodeUtils.ts`, `showcaseMappers.ts`, `stripHtml.ts`, `recentlyVisited.ts`
- [ ] Delete dead service: `services/ai.ts`
- [ ] Delete dead lib: `lib/load-petitions.ts`, `lib/load-podcasts.ts`
- [ ] Delete dead data: `mockHowItWorksData.ts`, `mockPodcastStages.ts`, `mockPodcastData.ts`, `mockBannerData.ts`
- [ ] Delete dead type: `types/faq.ts`
- [ ] Delete empty pages: `nft-verify/[logoId].tsx`, `new.tsx`, `home.tsx`
- [ ] Delete unused components: `ENSAvatar`, `ProposalBanner`, `MainnetBanner`, `PrototypeBanner`, `BeneficiariesCarousel`, `BeneficiaryLookup`, `FeaturedPodcasts`, `LogoModal`, `NFTPreview`, `MintOnlyButton`, `CollapsibleSection`, `StyledText`
- [ ] Delete unused contract ABI: `dLogosOwner.json`

### Phase 2: Dependency Cleanup (Medium Risk)

- [ ] Remove from package.json: `@web3modal/ethereum`, `@web3modal/react`, `alchemy-sdk`, `nft.storage`, `micro`
- [ ] Remove `@tanstack/react-query` (zero hooks use it; all 72 hooks use SWR)
- [ ] Remove `formik` (replaced by `react-hook-form`)
- [ ] Audit and remove one of: `twitter-api-sdk` / `twitter-api-v2`
- [ ] Audit and remove one of: `cheerio` / `node-html-parser`
- [ ] Audit and remove one of: `telegram` / `node-telegram-bot-api`
- [ ] Run `npm install` and verify build succeeds after each removal
- [ ] Consolidate 3x `ClientOnly` into single implementation
- [ ] Consolidate 2x `splitAPI.ts` into single file
- [ ] Merge `styles/global.css` and `styles/globals.css`

### Phase 3: V1 API Deprecation (Higher Risk)

- [ ] Audit remaining v1 API callers (check admin panel, n8n workflows, external integrations)
- [ ] Migrate any still-needed v1 routes to v2
- [ ] Delete confirmed dead v1 routes (15+ endpoints listed above)
- [ ] Consider deleting entire `pages/api/v1/` directory

### Phase 4: Web3 Feature Sunset (Requires Product Decision)

- [ ] Decide: Is the Web3/Logos feature permanently abandoned?
- [ ] If yes: Remove `wagmi`, `viem`, `@dynamic-labs/*`, `@0xsplits/*`, `moralis` from deps
- [ ] If yes: Delete `components/logo/` directory, `components/Web3SignIn.tsx`, `components/DynamicWalletProvider.tsx`
- [ ] If yes: Delete Web3 API routes, hooks, and utils
- [ ] If yes: Plan Supabase migration to drop `logos`, `backers`, `logo_votes`, `logonft_owners` tables
- [ ] If partially: Document what's still active vs deprecated

### Phase 5: Prototype Cleanup (Requires Product Decision)

- [ ] Review prototype pages with product team
- [ ] Delete abandoned prototypes and their components
- [ ] If keeping some: Move from `pages/prototypes/` to proper routes
- [ ] Delete `globe.gl` and `three` if prototype globe feature removed
- [ ] Review `figma-plugin/` directory - delete if abandoned

### Phase 6: Code Quality (Ongoing)

- [ ] Remove 198 console.log statements from production code
- [ ] Add ESLint `no-console` rule
- [ ] Triage 32 TODO/FIXME comments
- [ ] Delete all commented-out code blocks
- [ ] Fix hardcoded password in verify-password.ts
- [ ] Implement proper admin RBAC (replace email pattern matching)
- [ ] Delete unused Supabase tables: `x_pod_conversations`, `zeitgeist_automation`
- [ ] Clean up stale git branches

---

*Report generated by automated codebase analysis. All findings should be verified before deletion.*

---

## 13. Validation Addendum (2026-02-24)

This addendum re-validates the report against the current `develop` working tree. Several "confirmed dead" items are still active, and a few high-confidence dead files were missed.

### 13a. Corrections (Current Report Has False Positives)

| Current Claim | Reality in Codebase | Evidence |
|---------------|---------------------|----------|
| `hooks/useUSDPRice.ts` is dead and only used by `useStats` | Actively used across pages/components | `pages/search.tsx`, `components/logo/*`, `components/profile/Logos.tsx` import `useUSDPRice` |
| `micro` dependency is unused | Used by live webhooks | `pages/api/v2/stripe/webhook.ts`, `pages/api/v2/mux/webhook.ts` import `buffer` from `micro` |
| Several v1 routes are "confirmed dead" | Multiple listed routes still have callers | e.g. `/api/v1/token/getUSDPrice`, `/api/v1/notifications`, `/api/v1/votes/[logoId]`, `/api/v1/pledge/comment`, `/api/v1/speakers/invite`, `/api/v1/profile/xHandle/[xHandle]` are referenced in hooks/components |
| Listed v2 routes have "no callers" | Many are actively called from UI/admin | `components/FeedbackModal.tsx`, `components/feedback/FeedbackWidget.tsx`, `pages/start-petition.tsx`, `components/common/MediaCards.tsx`, `components/admin/AddFansFromCSVDialog.tsx`, `components/petition/CrowdsourceMedia.tsx`, `components/podcast/SuggestPodcastModal.tsx`, `components/profile/SuggestSpeakerModal.tsx` |
| `services/ai.ts`, `utils/stripHtml.ts`, `utils/recentlyVisited.ts`, `lib/load-petitions.ts`, `lib/load-podcasts.ts`, `data/mockPodcastStages.ts`, `data/mockBannerData.ts`, `types/faq.ts` are dead | These are currently imported/used | See imports in `pages/api/v1/logos/*`, `pages/podcasts/index.tsx`, `components/SearchOverlay.tsx`, `pages/profiles/[username].tsx`, `pages/explore.tsx`, `pages/petitions/[slug]/index.tsx`, `components/ui/pages/*`, `data/faqData.ts` |
| `pages/new.tsx` is empty wrapper | Not empty; contains full form flow posting to `/api/v1/logos/create` | `pages/new.tsx` |
| `pages/home.tsx` is same as `index.tsx` | Different behavior | `index.tsx` conditionally renders fan dashboard via `useAuthState`; `home.tsx` always renders landing page |

### 13b. Missed High-Confidence Dead Code Candidates

These appear unused by import/reference scan and were not called out in the report:

| Type | File | Status | Action |
|------|------|--------|--------|
| Hook | `hooks/useConfig.ts` | Zero imports | **DELETE** |
| Component | `components/ModeToggle.tsx` | Zero imports | **DELETE** |
| Component | `components/LandingPage.tsx` | No imports (`ui/pages/LandingPage.tsx` is used instead) | **DELETE** |
| Component | `components/logo/PublicTimeline.tsx` | Zero imports | **DELETE** |
| Component | `components/logo/LogoKeepPlaying.tsx` | Zero imports | **DELETE** |
| Component | `components/logo/distribution/Mint.tsx` | Zero imports | **DELETE** |
| Component | `components/admin/SpeakerHandlesTool.tsx` | Zero imports | **DELETE** |
| Component | `components/auth/ProfileCompletion.tsx` | Zero imports | **DELETE** |
| Junk file | `pages/podcasts/.index.tsx.swp` | Editor swap file committed in tree | **DELETE** + ignore swap patterns |

### 13c. Dependency Follow-up Missed in Report

| Dependency | Current Status | Action |
|------------|----------------|--------|
| `twitter-api-sdk` | No imports found | **REMOVE** |
| `twitter-api-v2` | No imports found | **REMOVE** |
| `node-telegram-bot-api` | No imports found (`telegram` package is used) | **REMOVE** |
| `@tanstack/react-query` | Not used by hooks, but wired in `_app.tsx` (`QueryClientProvider`) | Do **not** mark as zero-use without first removing provider wiring |

### 13d. Cleanup Checklist Delta

Add these items to Phase 1/2:

- [ ] Replace `useUSDPRice` deletion task with `useConfig` deletion task
- [ ] Remove `pages/podcasts/.index.tsx.swp` and add swap patterns to `.gitignore`
- [ ] Delete newly identified dead components (`ModeToggle`, old `components/LandingPage`, `PublicTimeline`, `LogoKeepPlaying`, `Mint`, `SpeakerHandlesTool`, `ProfileCompletion`)
- [ ] Remove truly unused deps: `twitter-api-sdk`, `twitter-api-v2`, `node-telegram-bot-api`
- [ ] Re-audit v1/v2 route usage using path-string search before deleting endpoints

---

## 14. Legacy Seeding UI Retirement

**Added:** 2026-06-16
**Context:** The admin seeding experience was redesigned on the `improvements` branch into a single, reusable full-screen flow under `components/admin/manage/` (`SeedingModal` — configure → generate → review/save — with a registry-driven section list, paste-from-Claude drawer, and per-section review/preview components). The new client-side trees (`components/admin/manage/**`, `components/admin/seeding/**`) plus their client utils (`utils/ai/{assembleFullPrompt,templates,parsers}`, `utils/admin/saveTargets/opsQueue`, `services/aiPrompts/defaults`) were ported onto this branch.

The old seeding UI was **left in place for now** (call sites/pages still reference it) but is superseded and slated for deletion. Each old file carries a top-of-file `⚠️ DEPRECATED` banner pointing here.

### Files to retire (after confirming no remaining imports/call sites)

| Tree | Files | Replacement |
|------|-------|-------------|
| `components/admin/SeedNominationModal/` | `SeedNominationModal.tsx` | `components/admin/manage/SeedingModal/SeedingModal.tsx` |
| `components/admin/SeedPageModal/` | `SeedPageModal.tsx` | `components/admin/manage/SeedingModal/SeedingModal.tsx` (`surface="podcast"`) |
| `components/admin/seedNomination/reviews/` | `CatalystsReview`, `EmbeddedMediaReview`, `SeedCommentsReview`, `TopicsQuestionsReview`, `UpdatesReview`, `WTMReview` | `components/admin/manage/reviews/**` |
| `components/admin/shareCards/` | 10 files (BindingEditor, NominationPicker, ShareCard*, TemplateFieldsEditor, UploadTemplateModal, useShareCardTemplates) | Removed on `improvements` (no direct replacement) |
| `components/admin/socialFeed/` | 8 files + `__tests__/` (AddMomentDialog, CreateContentModal, MilestoneSettingsPopover, MomentCard, MomentDraftPanel, OptionPicker, SocialFeedList, SocialFeedModal) | Removed on `improvements` (no direct replacement) |

> The `improvements` branch deletes all of the above. Likely also retired alongside: `SectionSeedDialog.tsx`, `SeedModalShell.tsx`, `NominationSeedingSection.tsx`, and the standalone `components/admin/RowListEditor.tsx` (superseded by `components/admin/manage/reviews/RowListEditor.tsx`) — verify before deleting.

### Retirement checklist

- [ ] Migrate remaining call sites/pages from `SeedNominationModal` / `SeedPageModal` to `manage/SeedingModal` (mount via `AdminManageTrigger` or directly).
- [ ] Grep for imports of each deprecated tree; confirm zero references.
- [ ] Delete the five deprecated trees above (and the "likely also retired" set after verification).
- [ ] Wire the new server endpoints the modal expects (`/api/v2/admin/ai/generate`, `/api/v2/admin/ai/prompts`, `/api/v2/admin/save`) — only the client was ported on this branch; these are served by the new seeding service backend.


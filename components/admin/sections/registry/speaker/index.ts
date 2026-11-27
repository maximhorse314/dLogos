// Speaker section registry. One file per section under this directory; this
// barrel assembles them into the ordered list the modal renders. Mirrors the
// podcast registry's structure (components/admin/sections/registry/podcast/) —
// every section here runs on the unified seeding/manage pipeline (SeedingModal /
// ManageModal → /api/v2/admin/seed|manage → ops-runner, via SEED_SECTIONS +
// sectionAdapters).

import type { ManageSection } from '@/components/admin/manage/types';
import { pageLayout } from './pageLayoutSection';
import { bio } from './bio';
import { categoriesSection } from './categoriesSection';
import { socials } from './socials';
import { whatPeopleSaying } from './whatPeopleSaying';

export const SPEAKER_SECTIONS: ManageSection[] = [
  // Manage-only layout card first (the seed flow filters it out — no `ai`).
  pageLayout,
  bio,
  // After bio: its prompt takes the bio as grounding context, so seeding in listed
  // order means the classifier sees a real bio rather than an empty one.
  categoriesSection,
  socials,
  whatPeopleSaying,
];

// Nomination section registry. One file per section under this directory;
// this barrel assembles them into the ordered list the modal renders.

import type { ManageSection } from '@/components/admin/manage/types';
import { whyThisMatters } from './whyThisMatters';
import { tagsSection } from './tagsSection';
import { topicsQuestions } from './topicsQuestions';
import { embeddedMedia } from './embeddedMedia';
import { updates } from './updates';
import { catalysts } from './catalysts';
import { seedComments } from './seedComments';

export const NOMINATION_SECTIONS: ManageSection[] = [
  whyThisMatters,
  tagsSection,
  topicsQuestions,
  embeddedMedia,
  updates,
  catalysts,
  seedComments,
];

import { addOne, defineSection } from '@/components/admin/manage/types';
import { CommentsReview, type CommentRow } from '@/components/admin/ui/shared/CommentsReview';
import { nominationVars } from './_shared';

export const seedComments = defineSection<CommentRow>({
  id: 'seed_comments',
  label: 'Supporter Comments',
  surface: 'nomination',
  // Hidden until the supporter-comments seeding flow is finalised.
  disabled: true,
  ai: {
    promptKey: 'nomination.seed_comments',
    variables: nominationVars,
  },
  save: {
    attributable: true,
  },
  review: {
    Component: CommentsReview,
    props: { title: 'Supporter Comments', addRowLabel: 'Add comment' },
    addActions: addOne(() => ({ role: 'case_maker', content: '' }), 'Add comment'),
  },
});

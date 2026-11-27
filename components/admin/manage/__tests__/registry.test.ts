// EpisodeSearchPicker pulls in useAccessToken → Supabase client init at
// module load. Stub it out so this pure-data test can import the registries
// without bootstrapping the auth stack.
jest.mock('@/components/admin/manage/setups/EpisodeSearchPicker', () => ({
  EpisodeSearchPicker: () => null,
}));

import { NOMINATION_SECTIONS } from '@/components/admin/sections/registry/nomination';
import { PODCAST_SECTIONS } from '@/components/admin/sections/registry/podcast';

describe('section registries', () => {
  it('have unique ids per registry', () => {
    const nIds = NOMINATION_SECTIONS.map((s) => s.id);
    expect(new Set(nIds).size).toBe(nIds.length);
    const pIds = PODCAST_SECTIONS.map((s) => s.id);
    expect(new Set(pIds).size).toBe(pIds.length);
  });

  it('reference valid prompt keys', () => {
    const all = [...NOMINATION_SECTIONS, ...PODCAST_SECTIONS];
    for (const s of all) {
      if (!s.ai) continue;
      expect(s.ai.promptKey).toMatch(/^(podcast|nomination)\.[a-z_]+$/);
    }
  });

  it('every section with an ai slot has a non-empty promptKey', () => {
    const all = [...NOMINATION_SECTIONS, ...PODCAST_SECTIONS];
    for (const s of all) {
      if (s.ai) expect(s.ai.promptKey.length).toBeGreaterThan(0);
    }
  });

  it('attributable=true only on sections that link rows to a profile', () => {
    const expected = ['topics_questions', 'updates', 'seed_comments'];
    const actual = NOMINATION_SECTIONS.filter((s) => s.save.attributable).map((s) => s.id).sort();
    expect(actual).toEqual(expected.sort());
  });
});

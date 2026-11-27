import { findMissingDeclaredVars } from '@/components/admin/seeding/promptVars';

describe('findMissingDeclaredVars', () => {
  it('returns [] when every declared var appears (across system + user)', () => {
    const missing = findMissingDeclaredVars(
      ['podcast_name', 'nominee_name'],
      'system mentions {{podcast_name}}',
      'user mentions {{nominee_name}}',
    );
    expect(missing).toEqual([]);
  });

  it('reports vars absent from all texts, in declared order', () => {
    const missing = findMissingDeclaredVars(
      ['podcast_name', 'nominee_name', 'x_handle'],
      'only {{nominee_name}} here',
    );
    expect(missing).toEqual(['podcast_name', 'x_handle']);
  });

  it('tolerates inner whitespace in tokens ({{ var }})', () => {
    expect(findMissingDeclaredVars(['podcast_name'], 'hi {{ podcast_name }}')).toEqual([]);
  });

  it('returns [] for an empty declared list', () => {
    expect(findMissingDeclaredVars([], '')).toEqual([]);
  });
});

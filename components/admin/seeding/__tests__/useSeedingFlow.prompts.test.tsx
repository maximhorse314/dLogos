import { act, renderHook, waitFor } from '@testing-library/react';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  function Wrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(QueryClientProvider, { client: qc }, children);
  }
  return Wrapper;
}

jest.mock('@/hooks/useAccessToken', () => ({ useAccessToken: () => ({ accessToken: 'tok', isLoading: false, error: null }) }));

const mutateAsync = jest.fn().mockResolvedValue(undefined);
jest.mock('@/hooks/queries/useAdminPrompts', () => ({
  useAdminPromptsQuery: jest.fn(),
  useSavePromptMutation: () => ({ mutateAsync, isPending: false }),
}));

const toast = { success: jest.fn(), error: jest.fn() };
jest.mock('sonner', () => ({ toast: Object.assign(() => toast, { success: (m: string) => toast.success(m), error: (m: string) => toast.error(m) }) }));

import { useSeedingFlow } from '@/components/admin/seeding/useSeedingFlow';
import { useAdminPromptsQuery } from '@/hooks/queries/useAdminPrompts';

const ROW = {
  id: 'p1', key: 'nomination.why_this_matters', version: 1, is_active: true,
  system_prompt: 'sys {{podcast_name}}', user_prompt: 'why {{nominee_name}} {{podcast_name}}',
  provider: 'claude', model: null, tools: [], model_params: {}, description: null,
  output_schema: { type: 'object' }, declared_vars: ['podcast_name', 'nominee_name'],
};

const props = {
  surface: 'nomination' as const,
  context: { podcast_id: 'pod1', podcast_name: 'Test Show', x_handle: '@ada' },
  onOpenChange: jest.fn(),
};

// 'why_this_matters' is the section id whose ai.promptKey is 'nomination.why_this_matters'.
const SECTION_ID = 'why_this_matters';

beforeEach(() => {
  jest.clearAllMocks();
  (useAdminPromptsQuery as jest.Mock).mockReturnValue({
    byKey: { 'nomination.why_this_matters': ROW },
    isLoading: false,
    error: null,
  });
});

it('does not expose the removed inert controls', () => {
  const { result } = renderHook(() => useSeedingFlow(props), { wrapper: makeWrapper() });
  expect('forceRegenerate' in result.current).toBe(false);
  expect('overrides' in result.current).toBe(false);
  expect('ensureEditState' in result.current).toBe(false);
});

it('seeds the editor draft when the section accordion opens', async () => {
  const { result } = renderHook(() => useSeedingFlow(props), { wrapper: makeWrapper() });
  act(() => { result.current.setOpenAccordionId(SECTION_ID); });
  await waitFor(() => expect(result.current.edits[SECTION_ID]?.draftUser).toContain('why {{nominee_name}}'));
});

it('blocks save and toasts when a declared variable is missing', async () => {
  const { result } = renderHook(() => useSeedingFlow(props), { wrapper: makeWrapper() });
  act(() => { result.current.setOpenAccordionId(SECTION_ID); });
  await waitFor(() => expect(result.current.edits[SECTION_ID]).toBeTruthy());
  act(() => { result.current.updateEdit(SECTION_ID, { draftUser: 'only {{nominee_name}}', draftSystem: '' }); });
  await act(async () => { await result.current.handleSavePromptEdits(SECTION_ID); });
  expect(mutateAsync).not.toHaveBeenCalled();
  expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('{{podcast_name}}'));
});

it('saves via the mutation when all declared variables are present', async () => {
  const { result } = renderHook(() => useSeedingFlow(props), { wrapper: makeWrapper() });
  act(() => { result.current.setOpenAccordionId(SECTION_ID); });
  await waitFor(() => expect(result.current.edits[SECTION_ID]).toBeTruthy());
  act(() => { result.current.updateEdit(SECTION_ID, { draftUser: 'edited {{nominee_name}} {{podcast_name}}', draftSystem: 'sys {{podcast_name}}' }); });
  await act(async () => { await result.current.handleSavePromptEdits(SECTION_ID); });
  expect(mutateAsync).toHaveBeenCalledWith({
    key: 'nomination.why_this_matters',
    patch: expect.objectContaining({ user_prompt: expect.stringContaining('edited') }),
  });
  await waitFor(() => expect(result.current.edits[SECTION_ID]?.savedAt).toBeTruthy());
});

// components/admin/seeding/__tests__/configureModel.test.tsx
//
// TDD guard for Task 10: per-provider model selector in the Configure step.
//
// Covers:
//   - draftModel defaults to stored prompt model when present
//   - draftModel defaults to defaultModelFor(provider) when stored model is null
//   - model select shows the provider's model options
//   - changing provider resets draftModel to that provider's default
//   - handleSavePromptEdits sends the selected model in the patch
//   - changing draftModel marks the section dirty (isDirty)
//   - the model selector renders in ConfigureStep

import { act, renderHook, waitFor } from '@testing-library/react';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, fireEvent } from '@testing-library/react';

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  function Wrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(QueryClientProvider, { client: qc }, children);
  }
  return Wrapper;
}

jest.mock('@/hooks/useAccessToken', () => ({
  useAccessToken: () => ({ accessToken: 'tok', isLoading: false, error: null }),
}));

const mutateAsync = jest.fn().mockResolvedValue({
  id: 'p1',
  key: 'nomination.why_this_matters',
  version: 1,
  is_active: true,
  system_prompt: 'sys',
  user_prompt: 'why {{nominee_name}} {{podcast_name}}',
  provider: 'claude',
  model: 'claude-opus-4-8',
  tools: [],
  model_params: {},
  description: null,
  output_schema: null,
  declared_vars: ['nominee_name', 'podcast_name'],
});

const mockUseAdminPromptsQuery = jest.fn();
jest.mock('@/hooks/queries/useAdminPrompts', () => ({
  useAdminPromptsQuery: () => mockUseAdminPromptsQuery(),
  useSavePromptMutation: () => ({ mutateAsync, isPending: false }),
}));

const toast = { success: jest.fn(), error: jest.fn() };
jest.mock('sonner', () => ({
  toast: Object.assign(() => toast, {
    success: (m: string) => toast.success(m),
    error: (m: string) => toast.error(m),
  }),
}));

import { useSeedingFlow } from '@/components/admin/seeding/useSeedingFlow';
import { defaultModelFor, modelsForProvider } from '@/constants/aiModels';
import { ConfigureStep } from '@/components/admin/seeding/steps/ConfigureStep';

const SECTION_ID = 'why_this_matters';
const PROMPT_KEY = 'nomination.why_this_matters';

const BASE_ROW = {
  id: 'p1',
  key: PROMPT_KEY,
  version: 1,
  is_active: true,
  system_prompt: 'sys {{podcast_name}}',
  user_prompt: 'why {{nominee_name}} {{podcast_name}}',
  provider: 'claude' as const,
  model: null as string | null,
  tools: [],
  model_params: {},
  description: null,
  output_schema: { type: 'object' },
  declared_vars: ['podcast_name', 'nominee_name'],
};

const flowProps = {
  surface: 'nomination' as const,
  context: { podcast_id: 'pod1', podcast_name: 'Test Show', x_handle: '@ada', nominee_name: 'Ada' },
  onOpenChange: jest.fn(),
};

beforeEach(() => {
  jest.clearAllMocks();
  mockUseAdminPromptsQuery.mockReturnValue({
    byKey: { [PROMPT_KEY]: { ...BASE_ROW, model: null } },
    isLoading: false,
    error: null,
  });
});

// ── hook unit tests ────────────────────────────────────────────────────────────

describe('useSeedingFlow draftModel', () => {
  it('defaults draftModel to defaultModelFor(provider) when stored model is null', async () => {
    const { result } = renderHook(() => useSeedingFlow(flowProps), { wrapper: makeWrapper() });
    act(() => { result.current.setOpenAccordionId(SECTION_ID); });
    await waitFor(() => expect(result.current.edits[SECTION_ID]).toBeTruthy());
    expect(result.current.edits[SECTION_ID]!.draftModel).toBe(defaultModelFor('claude'));
  });

  it('defaults draftModel to the stored model when it is non-null', async () => {
    const storedModel = 'claude-haiku-4-5';
    mockUseAdminPromptsQuery.mockReturnValue({
      byKey: { [PROMPT_KEY]: { ...BASE_ROW, model: storedModel } },
      isLoading: false,
      error: null,
    });
    const { result } = renderHook(() => useSeedingFlow(flowProps), { wrapper: makeWrapper() });
    act(() => { result.current.setOpenAccordionId(SECTION_ID); });
    await waitFor(() => expect(result.current.edits[SECTION_ID]).toBeTruthy());
    expect(result.current.edits[SECTION_ID]!.draftModel).toBe(storedModel);
  });

  it('resets draftModel to the new provider default when provider changes', async () => {
    const { result } = renderHook(() => useSeedingFlow(flowProps), { wrapper: makeWrapper() });
    act(() => { result.current.setOpenAccordionId(SECTION_ID); });
    await waitFor(() => expect(result.current.edits[SECTION_ID]).toBeTruthy());

    // Switch to openai
    act(() => { result.current.updateEdit(SECTION_ID, { draftProvider: 'openai' }); });
    await waitFor(() =>
      expect(result.current.edits[SECTION_ID]!.draftProvider).toBe('openai'),
    );
    expect(result.current.edits[SECTION_ID]!.draftModel).toBe(defaultModelFor('openai'));
  });

  it('resets draftModel to the new provider default when switching to grok', async () => {
    const { result } = renderHook(() => useSeedingFlow(flowProps), { wrapper: makeWrapper() });
    act(() => { result.current.setOpenAccordionId(SECTION_ID); });
    await waitFor(() => expect(result.current.edits[SECTION_ID]).toBeTruthy());

    act(() => { result.current.updateEdit(SECTION_ID, { draftProvider: 'grok' }); });
    await waitFor(() =>
      expect(result.current.edits[SECTION_ID]!.draftProvider).toBe('grok'),
    );
    expect(result.current.edits[SECTION_ID]!.draftModel).toBe(defaultModelFor('grok'));
  });

  it('marks section dirty when draftModel differs from stored model', async () => {
    const storedModel = 'claude-opus-4-8';
    mockUseAdminPromptsQuery.mockReturnValue({
      byKey: { [PROMPT_KEY]: { ...BASE_ROW, model: storedModel } },
      isLoading: false,
      error: null,
    });
    const { result } = renderHook(() => useSeedingFlow(flowProps), { wrapper: makeWrapper() });
    act(() => { result.current.setOpenAccordionId(SECTION_ID); });
    await waitFor(() => expect(result.current.edits[SECTION_ID]?.draftModel).toBe(storedModel));

    // Still same model → not dirty (only from model change)
    const eInitial = result.current.edits[SECTION_ID]!;
    const stored = result.current.storedPrompts[PROMPT_KEY]!;
    const dirtyInitial = eInitial.draftModel !== (stored.model ?? null);
    expect(dirtyInitial).toBe(false);

    // Switch model
    act(() => { result.current.updateEdit(SECTION_ID, { draftModel: 'claude-haiku-4-5' }); });
    await waitFor(() => expect(result.current.edits[SECTION_ID]!.draftModel).toBe('claude-haiku-4-5'));
    const eFinal = result.current.edits[SECTION_ID]!;
    const dirtyFinal = eFinal.draftModel !== (stored.model ?? null);
    expect(dirtyFinal).toBe(true);
  });

  it('includes model in the mutation patch on save', async () => {
    const { result } = renderHook(() => useSeedingFlow(flowProps), { wrapper: makeWrapper() });
    act(() => { result.current.setOpenAccordionId(SECTION_ID); });
    await waitFor(() => expect(result.current.edits[SECTION_ID]).toBeTruthy());

    // Change model to make it dirty
    act(() => {
      result.current.updateEdit(SECTION_ID, {
        draftUser: 'why {{nominee_name}} {{podcast_name}}',
        draftSystem: 'sys {{podcast_name}}',
        draftModel: 'claude-sonnet-4-6',
      });
    });
    await waitFor(() => expect(result.current.edits[SECTION_ID]!.draftModel).toBe('claude-sonnet-4-6'));

    await act(async () => { await result.current.handleSavePromptEdits(SECTION_ID); });
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        patch: expect.objectContaining({ model: 'claude-sonnet-4-6' }),
      }),
    );
  });

  it('modelsForProvider returns multiple options for claude', () => {
    const models = modelsForProvider('claude');
    expect(models.length).toBeGreaterThanOrEqual(2);
    expect(models.some((m) => m.id.includes('sonnet'))).toBe(true);
    expect(models.some((m) => m.id.includes('haiku'))).toBe(true);
  });

  it('modelsForProvider returns at least one model for openai', () => {
    const models = modelsForProvider('openai');
    expect(models.length).toBeGreaterThanOrEqual(1);
  });

  it('modelsForProvider returns at least one model for grok', () => {
    const models = modelsForProvider('grok');
    expect(models.length).toBeGreaterThanOrEqual(1);
  });
});

// ── ConfigureStep render test ──────────────────────────────────────────────────

// Minimal mock for Radix Select (jsdom doesn't render portals)
jest.mock('@/components/ui/select', () => {
  const React = require('react');
  return {
    Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: React.ReactNode }) =>
      React.createElement('div', { 'data-testid': 'select-root', 'data-value': value },
        React.createElement('button', {
          'data-testid': 'select-trigger',
          onClick: () => {},
        }, value),
        children,
      ),
    SelectTrigger: ({ children }: { children: React.ReactNode }) =>
      React.createElement('div', { 'data-testid': 'select-trigger-wrapper' }, children),
    SelectValue: ({ placeholder }: { placeholder?: string }) =>
      React.createElement('span', null, placeholder ?? ''),
    SelectContent: ({ children }: { children: React.ReactNode }) =>
      React.createElement('div', { 'data-testid': 'select-content' }, children),
    SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) =>
      React.createElement('div', { 'data-testid': `select-item-${value}`, 'data-value': value }, children),
  };
});

// Minimal Accordion primitives mock
jest.mock('@radix-ui/react-accordion', () => {
  const React = require('react');
  return {
    Root: ({ children, value, onValueChange }: { children: React.ReactNode; value: string; onValueChange: (v: string) => void }) =>
      React.createElement('div', null, children),
    Item: ({ children, value }: { children: React.ReactNode; value: string }) =>
      React.createElement('div', { 'data-accordion-item': value }, children),
    Header: ({ children }: { children: React.ReactNode }) =>
      React.createElement('div', null, children),
    Trigger: ({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) =>
      React.createElement('button', { onClick }, children),
    Content: ({ children }: { children: React.ReactNode }) =>
      React.createElement('div', null, children),
  };
});

// Mock SectionCardPromptEditor to render children
jest.mock('@/components/admin/ui/primitives/SectionCard.PromptEditor', () => {
  const React = require('react');
  return {
    SectionCardPromptEditor: ({ children, value, open }: { children: React.ReactNode; value: string; open: boolean }) =>
      open ? React.createElement('div', { 'data-section': value }, children) : null,
  };
});

jest.mock('@/components/admin/manage/fields/renderField', () => {
  const React = require('react');
  return {
    RenderField: ({ value, onChange }: { value: string; onChange: (v: string) => void }) =>
      React.createElement('textarea', { value, onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value) }),
  };
});

function renderConfigureStep(editState: Record<string, unknown> = {}) {
  const defaultEdit = {
    draftUser: 'why {{nominee_name}} {{podcast_name}}',
    draftSystem: 'sys {{podcast_name}}',
    draftProvider: 'claude',
    draftModel: 'claude-opus-4-8',
    draftTools: [],
    saving: false,
    savedAt: null,
    ...editState,
  };

  const mockFlow = {
    sections: [
      {
        id: SECTION_ID,
        label: 'Why This Matters',
        disabled: false,
        defaultSelected: true,
        ai: { promptKey: PROMPT_KEY },
        save: { attributable: false },
      },
    ],
    selected: new Set([SECTION_ID]),
    setSelected: jest.fn(),
    openAccordionId: SECTION_ID,
    setOpenAccordionId: jest.fn(),
    edits: { [SECTION_ID]: defaultEdit },
    updateEdit: jest.fn(),
    storedPrompts: {
      [PROMPT_KEY]: {
        ...BASE_ROW,
        model: null,
        user_prompt: 'why {{nominee_name}} {{podcast_name}}',
        system_prompt: 'sys {{podcast_name}}',
        declared_vars: ['podcast_name', 'nominee_name'],
      },
    },
    sectionInputs: {},
    updateSectionInput: jest.fn(),
    handleSavePromptEdits: jest.fn(),
    isSaving: false,
    context: flowProps.context,
  } as unknown as import('../useSeedingFlow').SeedingFlow;

  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfigureStep flow={mockFlow} />
    </QueryClientProvider>,
  );
}

describe('ConfigureStep model selector', () => {
  it('renders provider + model selects when the section is open', () => {
    renderConfigureStep();
    // Two selects now: provider (value 'claude') and model (value 'claude-opus-4-8').
    const roots = screen.getAllByTestId('select-root');
    const values = roots.map((r) => r.getAttribute('data-value'));
    expect(values).toContain('claude'); // provider
    expect(values).toContain('claude-opus-4-8'); // model
  });

  it('renders model options for the claude provider', () => {
    renderConfigureStep();
    const claudeModels = modelsForProvider('claude');
    for (const m of claudeModels) {
      expect(screen.getByTestId(`select-item-${m.id}`)).toBeInTheDocument();
    }
  });

  it('renders model options for openai when provider is openai', () => {
    renderConfigureStep({ draftProvider: 'openai', draftModel: 'gpt-5' });
    const openaiModels = modelsForProvider('openai');
    for (const m of openaiModels) {
      expect(screen.getByTestId(`select-item-${m.id}`)).toBeInTheDocument();
    }
    // Should not render claude models
    const claudeModels = modelsForProvider('claude');
    for (const m of claudeModels) {
      expect(screen.queryByTestId(`select-item-${m.id}`)).not.toBeInTheDocument();
    }
  });
});

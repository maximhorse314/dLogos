import {
  normalizeProviderName,
  providerOrDefault,
  PROVIDER_NAMES,
  PROVIDER_LABELS,
  DEFAULT_PROVIDER,
} from '@/constants/providers';

describe('normalizeProviderName', () => {
  it('maps model-family and company names to the canonical ProviderName', () => {
    expect(normalizeProviderName('claude')).toBe('claude');
    expect(normalizeProviderName('anthropic')).toBe('claude');
    expect(normalizeProviderName('grok')).toBe('grok');
    expect(normalizeProviderName('xai')).toBe('grok');
    expect(normalizeProviderName('openai')).toBe('openai');
    expect(normalizeProviderName('gpt')).toBe('openai');
    expect(normalizeProviderName('google')).toBe('google');
    expect(normalizeProviderName('gemini')).toBe('google');
    expect(normalizeProviderName('deepseek')).toBe('deepseek');
    expect(normalizeProviderName('OpenAI')).toBe('openai'); // case-insensitive
    expect(normalizeProviderName('  DeepSeek ')).toBe('deepseek'); // trimmed
  });
  it('returns null for an unknown name', () => {
    expect(normalizeProviderName('mystery')).toBeNull();
  });
  it('returns null for a blank name (no implicit default)', () => {
    expect(normalizeProviderName('')).toBeNull();
  });
  it('exposes the canonical set', () => {
    expect([...PROVIDER_NAMES]).toEqual(['claude', 'grok', 'openai', 'google', 'deepseek']);
  });
  it('labels every canonical provider', () => {
    for (const name of PROVIDER_NAMES) {
      expect(PROVIDER_LABELS[name]).toBeTruthy();
    }
    expect(Object.keys(PROVIDER_LABELS).sort()).toEqual([...PROVIDER_NAMES].sort());
  });
});

describe('providerOrDefault', () => {
  it('defaults to deepseek when the provider is missing or blank', () => {
    expect(DEFAULT_PROVIDER).toBe('deepseek');
    expect(providerOrDefault('')).toBe('deepseek');
    expect(providerOrDefault('   ')).toBe('deepseek');
    expect(providerOrDefault(null)).toBe('deepseek');
    expect(providerOrDefault(undefined)).toBe('deepseek');
  });
  it('resolves a named provider normally', () => {
    expect(providerOrDefault('anthropic')).toBe('claude');
    expect(providerOrDefault('gemini')).toBe('google');
    expect(providerOrDefault('deepseek')).toBe('deepseek');
  });
  it('returns null for a non-blank unknown name so callers can fail loud', () => {
    expect(providerOrDefault('bogus')).toBeNull();
  });
});

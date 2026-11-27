// Mock PostHog for Storybook
export const capture = () => {};
export const identify = () => {};
export const reset = () => {};
export const isFeatureEnabled = () => false;
export const getFeatureFlag = () => null;
export const onFeatureFlags = () => {};
export const reloadFeatureFlags = () => {};
export const register = () => {};
export const unregister = () => {};
export const alias = () => {};
export const group = () => {};
export const groupIdentify = () => {};
export const setPersonProperties = () => {};
export const setPersonPropertiesForFlags = () => {};
export const setGroupProperties = () => {};
export const setGroupPropertiesForFlags = () => {};
export const flush = () => {};
export const debug = () => {};
export const getDistinctId = () => 'storybook-user';
export const getSessionId = () => 'storybook-session';
export const getSessionReplayUrl = () => null;
export const startSessionReplay = () => {};
export const stopSessionReplay = () => {};
export const getFeatureFlagPayload = () => null;
export const getFeatureFlagPayloads = () => {};
export const getSurveys = () => [];
export const getActiveMatchingSurveys = () => [];
export const getNextActiveMatchingSurvey = () => null;
export const renderSurvey = () => {};
export const renderSurveys = () => {};
export const getEarlyAccessFeatures = () => [];
export const getEarlyAccessFeature = () => null;
export const getEarlyAccessFeaturesMatching = () => [];
export const getNextActiveMatchingEarlyAccessFeature = () => null;
export const renderEarlyAccessFeature = () => {};
export const renderEarlyAccessFeatures = () => {};
export const getBootstrap = () => {};
export const loadBootstrap = () => {};
export const getLibraryFromCDN = () => {};
export const getLibraryFromWindow = () => {};
export const getDecide = () => {};

export default {
  capture,
  identify,
  reset,
  isFeatureEnabled,
  getFeatureFlag,
  onFeatureFlags,
  reloadFeatureFlags,
  register,
  unregister,
  alias,
  group,
  groupIdentify,
  setPersonProperties,
  setPersonPropertiesForFlags,
  setGroupProperties,
  setGroupPropertiesForFlags,
  flush,
  debug,
  getDistinctId,
  getSessionId,
  getSessionReplayUrl,
  startSessionReplay,
  stopSessionReplay,
  getFeatureFlagPayload,
  getFeatureFlagPayloads,
  getSurveys,
  getActiveMatchingSurveys,
  getNextActiveMatchingSurvey,
  renderSurvey,
  renderSurveys,
  getEarlyAccessFeatures,
  getEarlyAccessFeature,
  getEarlyAccessFeaturesMatching,
  getNextActiveMatchingEarlyAccessFeature,
  renderEarlyAccessFeature,
  renderEarlyAccessFeatures,
  getBootstrap,
  loadBootstrap,
  getLibraryFromCDN,
  getLibraryFromWindow,
  getDecide,
};

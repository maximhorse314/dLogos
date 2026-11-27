// Mock PostHog React for Storybook
export const PostHogProvider = ({ children }) => children;
export const useFeatureFlagEnabled = () => false;
export const usePostHog = () => ({
  capture: () => {},
  identify: () => {},
  reset: () => {},
});
export default {};

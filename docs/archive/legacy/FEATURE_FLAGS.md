# Feature Flags Documentation

## Overview

dLogos uses PostHog feature flags to control feature visibility and rollout. Feature flags allow us to enable or disable features without deploying new code, providing flexibility for A/B testing, gradual rollouts, and quick feature toggling.

## Environment-Specific Behavior

Feature flags in dLogos are configured to **only apply in the production environment**. This ensures that development and testing environments always have access to all features, while production can be controlled via PostHog.

### Production Environment (dlogos.xyz)
- Feature flags are fully active and respected
- Features can be toggled on/off via PostHog dashboard
- Users may be redirected or see different UI based on flag status

### Non-Production Environments
- **Local Development** (localhost)
- **Staging** (staging.dlogos.xyz)  
- **Testnet** (testnet.dlogos.xyz)
- **Any other environment**

In these environments:
- Feature flags are ignored
- All features are always visible and accessible
- No redirects occur based on flag status
- Developers and testers have full access to all functionality

## Implementation Pattern

### Basic Implementation

```typescript
import { useFeatureFlagEnabled } from "posthog-js/react";
import { useState, useEffect } from "react";

// Get the raw flag value from PostHog
const flagValue = useFeatureFlagEnabled("feature-name");

// Only apply feature flag in production
const [isProduction, setIsProduction] = useState(false);
useEffect(() => {
  if (typeof window !== "undefined") {
    setIsProduction(window.location.hostname === "dlogos.xyz");
  }
}, []);

// Determine if feature should be enabled
const featureEnabled = isProduction ? flagValue : true;
```

## Current Feature Flags

### prototype-features

Controls the visibility of the prototypes system across the application.

**Status**: Active  
**Type**: Boolean  
**Default**: true (in non-production environments)

#### Affected Components

| Component | Location | Behavior when Disabled |
|-----------|----------|----------------------|
| Navbar | `components/Navbar.tsx` | Hides "Prototypes" dropdown menu |
| MobileMenu | `components/MobileMenu.tsx` | Hides "View Prototypes" button |
| Prototypes Index | `pages/prototypes/index.tsx` | Shows loading spinner then returns null |
| Individual Prototypes | `pages/prototypes/[prototype].tsx` | Shows loading spinner then returns null |

#### Implementation Example

```typescript
// In components/Navbar.tsx
const prototypeFlagValue = useFeatureFlagEnabled("prototype-features");

// Only apply feature flag in production
const [isProduction, setIsProduction] = useState(false);
useEffect(() => {
  if (typeof window !== "undefined") {
    setIsProduction(window.location.hostname === "dlogos.xyz");
  }
}, []);
const prototypeFeaturesEnabled = isProduction ? prototypeFlagValue : true;

// Conditional rendering
{prototypeFeaturesEnabled && (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant="ghost">
        <span className="flex items-center gap-2">
          Prototypes
          <span className="bg-amber-500 text-white text-xs px-2 py-0.5 rounded-full font-normal">
            Internal
          </span>
        </span>
      </Button>
    </DropdownMenuTrigger>
    {/* ... */}
  </DropdownMenu>
)}
```

#### Page Protection Pattern

For prototype pages that should be hidden when features are disabled:

```typescript
// Show loading state while checking feature flag (only in production)
if (isProduction && flagValue === undefined) {
  return (
    <div className="flex justify-center items-center h-screen">
      <Loader2 className="w-8 h-8 animate-spin text-purple-600" />
    </div>
  );
}

// If features are disabled in production, show nothing
if (isProduction && flagValue === false) {
  return null;
}
```

### podcast-features

**Status**: Deprecated/Removed  
**Type**: Boolean  
**Removed**: January 2025

Podcast features are now permanently enabled across the application and no longer require feature flag gating. All podcast-related functionality is available to all users.

#### Previously Affected Components (now permanently enabled)

- Navbar: "Podcasts" link always visible
- MobileMenu: "Nominate a Podcast Guest" button always visible  
- Petitions Page: "Nominate a Podcast Guest" button and "Top Podcasts" carousel always visible
- Footer: "Podcasts" link always visible
- Podcasts Pages: No longer redirect, fully accessible

#### Page Protection Pattern

For pages that should redirect when features are disabled:

```typescript
// Redirect if podcast features are disabled (only in production)
useEffect(() => {
  if (isProduction && flagValue === false) {
    router.push("/petitions");
  }
}, [isProduction, flagValue, router]);

// Show loading state while checking feature flag (only in production)
if (isProduction && flagValue === undefined) {
  return <LoadingSpinner />;
}

// If features are disabled in production, show nothing (redirect will happen)
if (isProduction && flagValue === false) {
  return null;
}
```

## Adding New Feature Flags

### 1. Create the Flag in PostHog

1. Log into PostHog dashboard
2. Navigate to Feature Flags
3. Create a new flag with a descriptive key (e.g., `new-feature-name`)
4. Configure rollout percentage or conditions

### 2. Implement in Code

Follow the environment-specific pattern:

```typescript
import { useFeatureFlagEnabled } from "posthog-js/react";

export function MyComponent() {
  const flagValue = useFeatureFlagEnabled("new-feature-name");
  
  // Only apply feature flag in production
  const [isProduction, setIsProduction] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsProduction(window.location.hostname === "dlogos.xyz");
    }
  }, []);
  const newFeatureEnabled = isProduction ? flagValue : true;
  
  // Use the flag
  if (!newFeatureEnabled) {
    return null; // or alternative UI
  }
  
  return <NewFeature />;
}
```

### 3. Document the Flag

Add the new flag to this documentation with:
- Flag name and purpose
- Affected components/pages
- Behavior when enabled/disabled
- Any special considerations

## Best Practices

1. **Naming Convention**: Use kebab-case for flag names (e.g., `petition-features`, `new-signup-flow`)

2. **Granularity**: Create flags at the right level - not too broad, not too specific

3. **Cleanup**: Remove flag code once a feature is permanently enabled

4. **Testing**: Always test both enabled and disabled states in production

5. **Documentation**: Keep this document updated with all active flags

6. **Analytics**: Consider adding analytics events when features are shown/hidden:
   ```typescript
   if (podcastFeaturesEnabled) {
     captureEvent("Podcast Feature Viewed", { 
       source: "navigation" 
     });
   }
   ```

## Testing Feature Flags

### Local Testing

To test how flags behave in production while developing locally:

1. Temporarily modify the production check:
   ```typescript
   // For testing only - revert before committing!
   setIsProduction(true); // Force production behavior
   ```

2. Use PostHog's test environment or local overrides

3. Remember to revert changes before committing

### Production Testing

1. Use PostHog's percentage rollout to test with specific users
2. Create user segments for internal testing
3. Monitor analytics for feature adoption

## Troubleshooting

### Flag Not Working

1. **Check Environment**: Ensure you're testing in production (dlogos.xyz)
2. **Clear Cache**: PostHog flags are cached - try hard refresh
3. **Check Console**: Look for PostHog initialization errors
4. **Verify Flag Name**: Ensure the flag key matches exactly

### Flag Undefined

- PostHog may still be loading
- Check network tab for PostHog requests
- Ensure PostHog is properly initialized in `_app.tsx`

## Future Considerations

- Consider implementing a feature flag service abstraction for easier provider switching
- Add TypeScript types for known feature flags
- Create a centralized configuration for environment detection
- Implement feature flag dependencies (flags that depend on other flags) 

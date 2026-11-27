# PostHog Analytics Implementation for dLogos

> ⚠️ **Superseded.** The `entity.action` dot-convention described below (e.g. `petition.viewed`)
> was never adopted — the codebase uses `<feature>_v<major>:<event>` (e.g. `share_v1:guest_share`).
> For the live event index, the naming convention, and the MUST-FOLLOW tracking rule, see
> **[`docs/analytics-events.md`](../../../analytics-events.md)** and CLAUDE.md → *Analytics & Event
> Tracking*. The implementation notes below (session recording, server-side capture, identify)
> are still broadly accurate; the event names/convention are not.

This document outlines our approach to tracking user interactions and behaviors within the dLogos platform using PostHog. It provides a comprehensive guide for both frontend and backend tracking implementation.

## Table of Contents

1. [Introduction](#introduction)
2. [Event Naming Conventions](#event-naming-conventions)
3. [Properties Structure](#properties-structure)
4. [Core User Actions to Track](#core-user-actions-to-track)
5. [Frontend Implementation](#frontend-implementation)
6. [Backend Implementation](#backend-implementation)
7. [Session Management](#session-management)
8. [User Identification](#user-identification)
9. [Debugging and Testing](#debugging-and-testing)
10. [Dashboard and Funnel Setup](#dashboard-and-funnel-setup)

## Introduction

PostHog helps us understand user behavior, identify improvement opportunities, and measure feature adoption in dLogos. This implementation follows PostHog's best practices to ensure clean, consistent, and useful analytics data.

## Event Naming Conventions

We follow a hierarchical convention to maintain clarity and consistency:

```
[Entity].[Action]
```

- **Entity**: The object or section being acted upon (petition, comment, profile, etc.)
- **Action**: The action being performed (view, create, sign, share, etc.)

Examples:
- `petition.viewed`
- `petition.created`
- `petition.signed`
- `comment.posted`
- `profile.updated`
- `share.twitter_initiated`

Additionally:
- Use lowercase with underscores for multi-word actions/entities
- Use past tense for actions (viewed, created, signed)
- Be consistent in naming similar actions across different entities

## Properties Structure

Every tracked event should include appropriate properties:

### Common Properties (Added Automatically)
- `distinct_id` - PostHog's user identifier
- `time` - When the event occurred
- `$current_url` - Current page URL
- `$browser` - User's browser
- `$device_type` - Device type

### Custom Properties
Include relevant context with each event:

**For all events:**
- `source` - Where the action was triggered from
- `user_type` - Logged in, anonymous, etc.
- `feature_version` - Version of the feature being used

**For petition events:**
- `petition_id` - Unique petition identifier
- `petition_title` - Title of the petition
- `petition_category` - Category of the petition
- `petition_status` - Current status of the petition

**For user interaction events:**
- `interaction_method` - How the user interacted (button, link, auto)
- `time_spent` - Time spent on the page/feature (for view events)

## Core User Actions to Track

### Petition Management
- `petition.viewed` - User views a petition
- `petition.created` - User creates a petition
- `petition.signed` - User signs a petition
- `petition.shared` - User shares a petition
- `petition.search_initiated` - User searches for petitions
- `petition.filter_applied` - User applies filters to petition list

### User Engagement
- `comment.posted` - User posts a comment
- `comment.liked` - User likes a comment
- `profile.viewed` - User views a profile (own or others)
- `profile.updated` - User updates their profile
- `notification.clicked` - User clicks a notification

### Platform Navigation
- `page.viewed` - User views a page (with page_name property)
- `page.scrolled` - User scrolls significantly on a page
- `search.executed` - User performs a search
- `menu.clicked` - User interacts with navigation menu

### Social Interactions
- `share.facebook_initiated` - User initiates Facebook share
- `share.twitter_initiated` - User initiates Twitter share
- `share.link_copied` - User copies petition link
- `share.whatsapp_initiated` - User initiates WhatsApp share
- `share.email_initiated` - User initiates email share

### Conversion Events
- `petition.signed_complete` - User completes petition signing process
- `user.registered` - User completes registration
- `user.logged_in` - User logs in

## Frontend Implementation

### Setup

Ensure PostHog is properly initialized in your app's entry point (`_app.tsx`):

```javascript
import posthog from 'posthog-js'
import { PostHogProvider } from 'posthog-js/react'

// Initialize PostHog in client-side code
if (typeof window !== 'undefined') {
  posthog.init(process.env.NEXT_PUBLIC_POSTHOG_KEY, {
    api_host: "https://us.i.posthog.com",
    autocapture: true, // Automatically capture clicks, form submissions
    session_recording: {
      enabled: true,
      maskAllInputs: true,
    },
  })
}

function MyApp({ Component, pageProps }) {
  return (
    <PostHogProvider client={posthog}>
      <Component {...pageProps} />
    </PostHogProvider>
  )
}
```

### Tracking Page Views

Create a custom hook for consistent page tracking:

```javascript
// hooks/usePageTracking.js
import { useEffect } from 'react'
import { useRouter } from 'next/router'
import posthog from 'posthog-js'

export const usePageTracking = () => {
  const router = useRouter()

  useEffect(() => {
    // Track page views when the route changes
    const handleRouteChange = (url) => {
      if (typeof posthog !== 'undefined') {
        posthog.capture('page.viewed', {
          page_name: url.split('?')[0],
          referrer: document.referrer,
        })
      }
    }

    router.events.on('routeChangeComplete', handleRouteChange)
    
    // Track the initial page load
    handleRouteChange(router.asPath)
    
    return () => {
      router.events.off('routeChangeComplete', handleRouteChange)
    }
  }, [router])
}
```

### Tracking User Interactions

Create a utility for tracking events:

```javascript
// utils/analytics.js
import { captureEvent, identifyUser as identifyPostHogUser } from './analytics';
import { getUserInfo } from './userStorage';

export const trackEvent = (eventName, properties = {}) => {
  // Identify user if they're logged in
  const userInfo = getUserInfo();
  if (userInfo?.id) {
    identifyPostHogUser(userInfo.id, {
      email: userInfo.email,
      first_name: userInfo.first_name,
      last_name: userInfo.last_name,
      created_at: new Date(userInfo.created_at).toISOString(),
    });
  }

  // Add timestamp to properties
  const enhancedProperties = {
    ...properties,
    timestamp: new Date().toISOString(),
  };

  // Use the existing captureEvent function with error handling
  captureEvent(eventName, enhancedProperties);
}
```

### Example Usage in Components

```javascript
// components/PetitionCard.jsx
import { trackEvent } from '../utils/analytics'

export default function PetitionCard({ petition }) {
  const handlePetitionClick = () => {
    trackEvent('petition.viewed', {
      petition_id: petition.id,
      petition_title: petition.title,
      petition_category: petition.category,
      petition_status: petition.status,
      source: 'petition_card',
    })
    // Navigate to petition page
  }

  const handleShareClick = (platform) => {
    trackEvent(`share.${platform}_initiated`, {
      petition_id: petition.id,
      petition_title: petition.title,
      source: 'petition_card',
    })
    // Share logic
  }

  return (
    <div>
      {/* Component content */}
    </div>
  )
}
```

## Backend Implementation

### API Route Tracking

Create a utility for server-side event tracking:

```javascript
// utils/serverAnalytics.js
import { PostHog } from 'posthog-node'

let posthogClient

const getPostHogClient = () => {
  if (!posthogClient) {
    posthogClient = new PostHog(
      process.env.POSTHOG_SERVER_KEY,
      { host: process.env.POSTHOG_HOST || 'https://app.posthog.com' }
    )
  }
  return posthogClient
}

export const trackServerEvent = async (userId, eventName, properties = {}) => {
  const client = getPostHogClient()
  
  await client.capture({
    distinctId: userId,
    event: eventName,
    properties: {
      ...properties,
      source: 'server',
      timestamp: new Date().toISOString(),
    },
  })
}
```

### Example API Endpoint Implementation

```javascript
// pages/api/petitions/sign.js
import { trackServerEvent } from '../../../utils/serverAnalytics'

export default async function handler(req, res) {
  try {
    if (req.method === 'POST') {
      const { petitionId, userId, userEmail } = req.body
      
      // Process petition signature logic...
      
      // Track the event server-side for reliability
      await trackServerEvent(userId || userEmail, 'petition.signed', {
        petition_id: petitionId,
        petition_status: 'active', // Example status
        user_type: userId ? 'registered' : 'anonymous',
      })
      
      return res.status(200).json({
        success: true,
        error: null,
        data: { message: 'Petition signed successfully' }
      })
    }
    
    return res.status(405).json({
      success: false,
      error: 'Method not allowed',
      data: null
    })
  } catch (error) {
    console.error('Error signing petition:', error)
    return res.status(500).json({
      success: false,
      error: 'Failed to sign petition',
      data: null
    })
  }
}
```

## Session Management

Track user sessions to understand engagement patterns:

```javascript
// hooks/useSessionTracking.js
import { useEffect } from 'react'
import posthog from 'posthog-js'

export const useSessionTracking = () => {
  useEffect(() => {
    let timeOnSite = 0
    let timeInterval
    
    const startTimeTracking = () => {
      timeInterval = setInterval(() => {
        timeOnSite += 10
        // Update every 10 seconds
        if (timeOnSite % 10 === 0) {
          posthog.capture('session.active', { 
            time_on_site_seconds: timeOnSite 
          })
        }
      }, 10000)
    }
    
    const stopTimeTracking = () => {
      clearInterval(timeInterval)
      posthog.capture('session.ended', { 
        time_on_site_seconds: timeOnSite 
      })
    }
    
    // Start tracking when the component mounts
    startTimeTracking()
    
    // Handle visibility change (e.g., tab switching)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        stopTimeTracking()
      } else {
        startTimeTracking()
      }
    }
    
    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('beforeunload', stopTimeTracking)
    
    return () => {
      stopTimeTracking()
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('beforeunload', stopTimeTracking)
    }
  }, [])
}
```

## User Identification

Match analytics data with user accounts:

```javascript
// utils/identifyUser.js
import posthog from 'posthog-js'

export const identifyUser = (user) => {
  if (!user || typeof posthog === 'undefined') return

  // Update user identity
  posthog.identify(user.id, {
    email: user.email,
    name: user.name,
    signup_date: user.createdAt,
    user_type: user.type || 'standard',
    verified: user.isVerified || false,
  })
  
  // Reset user if they log out
  if (!user.id && posthog.get_distinct_id()) {
    posthog.reset()
  }
}
```

## Debugging and Testing

### Debug Mode

Create a debug utility:

```javascript
// utils/debugAnalytics.js
export const enableAnalyticsDebug = () => {
  if (process.env.NODE_ENV === 'development' && typeof posthog !== 'undefined') {
    posthog.debug()
    console.log('PostHog debugging enabled')
  }
}
```

### Testing Events

Create a validation utility:

```javascript
// utils/validateAnalytics.js
export const validateEvent = (eventName, properties) => {
  // Validate event naming convention
  if (!/^[a-z_]+\.[a-z_]+$/.test(eventName)) {
    console.warn(`Invalid event name format: ${eventName}`)
    return false
  }
  
  // Check for required properties based on event type
  const [entity, action] = eventName.split('.')
  
  if (entity === 'petition' && !properties.petition_id) {
    console.warn(`Missing petition_id for event: ${eventName}`)
    return false
  }
  
  return true
}
```

## Dashboard and Funnel Setup

Configure PostHog dashboards for key metrics:

### Key Funnels to Set Up

1. **Petition Creation Funnel**
   - `page.viewed` (page_name: '/petitions/new')
   - `petition.draft_saved`
   - `petition.created`

2. **Petition Signature Funnel**
   - `petition.viewed`
   - `petition.sign_initiated`
   - `petition.signed`

3. **User Registration Funnel**
   - `auth.signup_initiated`
   - `auth.verification_sent`
   - `auth.verification_completed`
   - `user.registered`

4. **Share Conversion Funnel**
   - `petition.viewed`
   - `share.[platform]_initiated`
   - `share.completed`

### Retention Analysis

Track user retention by monitoring:
- First visit to return visit time
- Frequency of petition signatures
- Time between creating petitions

### Feature Adoption

Monitor the rate at which users adopt new features, such as:
- Comment engagement rate
- Social sharing rate
- Profile completion rate

## Implementation Examples for Core User Actions

Below are implementation examples for the core user actions using our `trackEvent` function and server-side tracking where appropriate.

### Frontend Implementation Examples

#### Petition Management

```javascript
// components/PetitionView.jsx
import { trackEvent } from '../utils/analytics';
import { useEffect } from 'react';

export default function PetitionView({ petition }) {
  // Track petition view when component mounts
  useEffect(() => {
    trackEvent('petition.viewed', {
      petition_id: petition.id,
      petition_title: petition.title,
      petition_category: petition.category,
      petition_status: petition.status,
      source: 'petition_page',
    });
  }, [petition.id]);

  const handleSignClick = () => {
    trackEvent('petition.sign_initiated', {
      petition_id: petition.id,
      petition_title: petition.title,
      source: 'petition_page',
    });
    // Navigate to signing flow
  };

  return (
    <div>
      <h1>{petition.title}</h1>
      <button onClick={handleSignClick}>Sign this petition</button>
    </div>
  );
}

// components/PetitionSearch.jsx
export function PetitionSearch() {
  const handleSearch = (searchTerm) => {
    trackEvent('petition.search_initiated', {
      search_term: searchTerm,
      source: 'search_page',
    });
    // Execute search...
  };

  const handleFilterChange = (filters) => {
    trackEvent('petition.filter_applied', {
      filter_values: filters,
      source: 'search_page',
    });
    // Apply filters...
  };

  return (
    // Search UI
  );
}
```

#### User Engagement

```javascript
// components/CommentSection.jsx
import { trackEvent } from '../utils/analytics';

export function CommentSection({ petitionId, petitionTitle }) {
  const handlePostComment = (commentText) => {
    trackEvent('comment.posted', {
      petition_id: petitionId,
      petition_title: petitionTitle,
      comment_length: commentText.length,
      source: 'petition_comments',
    });
    // Post comment logic
  };

  const handleLikeComment = (commentId) => {
    trackEvent('comment.liked', {
      petition_id: petitionId,
      comment_id: commentId,
      source: 'petition_comments',
    });
    // Like comment logic
  };

  return (
    // Comment UI
  );
}

// components/UserProfile.jsx
import { trackEvent } from '../utils/analytics';
import { useEffect } from 'react';

export function UserProfile({ profileUserId, isOwnProfile }) {
  useEffect(() => {
    trackEvent('profile.viewed', {
      profile_user_id: profileUserId,
      is_own_profile: isOwnProfile,
      source: 'profile_page',
    });
  }, [profileUserId, isOwnProfile]);

  const handleProfileUpdate = (updatedFields) => {
    trackEvent('profile.updated', {
      updated_fields: Object.keys(updatedFields),
      source: 'profile_page',
    });
    // Update profile logic
  };

  return (
    // Profile UI
  );
}

// components/NotificationCenter.jsx
import { trackEvent } from '../utils/analytics';

export function NotificationItem({ notification }) {
  const handleNotificationClick = () => {
    trackEvent('notification.clicked', {
      notification_id: notification.id,
      notification_type: notification.type,
      source: 'notification_center',
    });
    // Navigate to notification target
  };

  return (
    <div onClick={handleNotificationClick}>
      {notification.content}
    </div>
  );
}
```

#### Platform Navigation

```javascript
// hooks/useNavigation.js
import { trackEvent } from '../utils/analytics';
import { useEffect, useRef } from 'react';

export function useScrollTracking() {
  const lastScrollPercentage = useRef(0);
  
  useEffect(() => {
    const handleScroll = () => {
      const scrollHeight = document.documentElement.scrollHeight - window.innerHeight;
      const scrollPercentage = Math.round((window.scrollY / scrollHeight) * 100);
      
      // Track significant scroll events at 25%, 50%, 75%, 90%
      const milestones = [25, 50, 75, 90];
      for (const milestone of milestones) {
        if (scrollPercentage >= milestone && lastScrollPercentage.current < milestone) {
          trackEvent('page.scrolled', {
            scroll_percentage: milestone,
            page_path: window.location.pathname,
          });
        }
      }
      
      lastScrollPercentage.current = scrollPercentage;
    };
    
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);
}

// components/NavMenu.jsx
import { trackEvent } from '../utils/analytics';

export function NavMenu() {
  const handleMenuItemClick = (menuItem) => {
    trackEvent('menu.clicked', {
      menu_item: menuItem,
      source: 'main_navigation',
    });
    // Navigation logic
  };

  return (
    // Navigation menu UI
  );
}

// components/Search.jsx
import { trackEvent } from '../utils/analytics';

export function GlobalSearch() {
  const handleSearch = (searchTerm) => {
    trackEvent('search.executed', {
      search_term: searchTerm,
      source: 'global_search',
    });
    // Execute search logic
  };

  return (
    // Search UI
  );
}
```

#### Social Interactions

```javascript
// components/ShareButtons.jsx
import { trackEvent } from '../utils/analytics';

export function ShareButtons({ petitionId, petitionTitle }) {
  const handleShare = (platform) => {
    trackEvent(`share.${platform}_initiated`, {
      petition_id: petitionId,
      petition_title: petitionTitle,
      source: 'share_buttons',
    });
    
    // Handle platform-specific sharing
    switch (platform) {
      case 'facebook':
        // Facebook share logic
        break;
      case 'twitter':
        // Twitter share logic
        break;
      case 'whatsapp':
        // WhatsApp share logic
        break;
      case 'email':
        // Email share logic
        break;
      default:
        // Default sharing logic
    }
  };

  const handleCopyLink = () => {
    // Copy link logic
    trackEvent('share.link_copied', {
      petition_id: petitionId,
      petition_title: petitionTitle,
      source: 'share_buttons',
    });
  };

  return (
    <div>
      <button onClick={() => handleShare('facebook')}>Share on Facebook</button>
      <button onClick={() => handleShare('twitter')}>Share on Twitter</button>
      <button onClick={() => handleShare('whatsapp')}>Share on WhatsApp</button>
      <button onClick={() => handleShare('email')}>Share via Email</button>
      <button onClick={handleCopyLink}>Copy Link</button>
    </div>
  );
}
```

#### Conversion Events

```javascript
// components/SignupForm.jsx
import { trackEvent } from '../utils/analytics';

export function SignupForm() {
  const handleSignupStart = () => {
    trackEvent('auth.signup_initiated', {
      source: 'signup_page',
    });
    // Begin signup process
  };
  
  const handleSignupSuccess = (userData) => {
    trackEvent('user.registered', {
      user_source: userData.source,
      registration_method: userData.method,
      source: 'signup_page',
    });
    // Complete registration
  };

  return (
    // Signup form UI
  );
}

// components/LoginForm.jsx
import { trackEvent } from '../utils/analytics';

export function LoginForm() {
  const handleLoginSuccess = (userData) => {
    trackEvent('user.logged_in', {
      login_method: userData.method,
      source: 'login_page',
    });
    // Post-login actions
  };

  return (
    // Login form UI
  );
}
```

### Backend Implementation Examples

```javascript
// pages/api/petitions/new.js
import { trackServerEvent } from '../../../utils/serverAnalytics';

export default async function handler(req, res) {
  try {
    if (req.method === 'POST') {
      const { title, content, category, userId } = req.body;
      
      // Create petition logic...
      const petitionId = 'newly-created-petition-id';
      
      // Track petition creation server-side
      await trackServerEvent(userId, 'petition.created', {
        petition_id: petitionId,
        petition_title: title,
        petition_category: category,
        source: 'server',
      });
      
      return res.status(200).json({
        success: true,
        error: null,
        data: { 
          id: petitionId,
          message: 'Petition created successfully'
        }
      });
    }
    
    return res.status(405).json({
      success: false,
      error: 'Method not allowed',
      data: null
    });
  } catch (error) {
    console.error('Error creating petition:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to create petition',
      data: null
    });
  }
}

// pages/api/petitions/[id]/sign.js
import { trackServerEvent } from '../../../../utils/serverAnalytics';

export default async function handler(req, res) {
  try {
    if (req.method === 'POST') {
      const { id: petitionId } = req.query;
      const { userId, userEmail, name } = req.body;
      
      // Sign petition logic...
      
      // Track complete signature server-side
      await trackServerEvent(userId || userEmail, 'petition.signed_complete', {
        petition_id: petitionId,
        user_type: userId ? 'registered' : 'anonymous',
        source: 'server',
      });
      
      return res.status(200).json({
        success: true,
        error: null,
        data: { message: 'Petition signed successfully' }
      });
    }
    
    return res.status(405).json({
      success: false,
      error: 'Method not allowed',
      data: null
    });
  } catch (error) {
    console.error('Error signing petition:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to sign petition',
      data: null
    });
  }
}

// pages/api/comments/new.js
import { trackServerEvent } from '../../../utils/serverAnalytics';

export default async function handler(req, res) {
  try {
    if (req.method === 'POST') {
      const { petitionId, userId, content } = req.body;
      
      // Create comment logic...
      const commentId = 'newly-created-comment-id';
      
      // Track comment creation server-side
      await trackServerEvent(userId, 'comment.posted', {
        petition_id: petitionId,
        comment_id: commentId,
        comment_length: content.length,
        source: 'server',
      });
      
      return res.status(200).json({
        success: true,
        error: null,
        data: { 
          id: commentId,
          message: 'Comment posted successfully'
        }
      });
    }
    
    return res.status(405).json({
      success: false,
      error: 'Method not allowed',
      data: null
    });
  } catch (error) {
    console.error('Error posting comment:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to post comment',
      data: null
    });
  }
}
```

### Combining Frontend and Backend Tracking

For critical tracking flows, implement both frontend and backend tracking to ensure data reliability:

```javascript
// components/PetitionSignature.jsx
import { trackEvent } from '../utils/analytics';
import axios from 'axios';

export function PetitionSignatureForm({ petitionId, petitionTitle }) {
  const handleSubmit = async (formData) => {
    // Frontend tracking
    trackEvent('petition.signed', {
      petition_id: petitionId,
      petition_title: petitionTitle,
      source: 'signature_form',
    });
    
    try {
      // Submit to API (which includes server-side tracking)
      await axios.post(`/api/petitions/${petitionId}/sign`, {
        ...formData,
      });
      
      // Additional frontend tracking for success
      trackEvent('petition.signed_success', {
        petition_id: petitionId,
        petition_title: petitionTitle,
        source: 'signature_form',
      });
    } catch (error) {
      // Track errors
      trackEvent('petition.signed_error', {
        petition_id: petitionId,
        petition_title: petitionTitle,
        error_type: error.message,
        source: 'signature_form',
      });
    }
  };

  return (
    // Signature form UI
  );
}
```

This dual tracking approach ensures that you capture events even if a user closes their browser or loses connection before the API call completes, while the server-side tracking provides a definitive record of completed actions. 
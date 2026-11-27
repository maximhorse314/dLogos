import posthog from "posthog-js";
import { getUserInfo } from "@/utils/userStorage";

import { isTestUser } from "@/utils/testUsers";

export { isTestUser };

/**
 * Configure PostHog session recording based on user type
 * @param email User's email address
 */
export function configureSessionRecording(email?: string): void {
  try {
    // Skip if PostHog is blocked
    if ((window as any).__POSTHOG_BLOCKED) {
      if (process.env.NODE_ENV === "development") {
        console.log("PostHog blocked: Skipping session recording configuration");
      }
      return;
    }

    if (isTestUser(email)) {
      // Stop session recording for test users
      posthog.stopSessionRecording();
      if (process.env.NODE_ENV === "development") {
        console.log(`Test user detected (${email}): Session recording stopped`);
      }
    } else {
      // Start session recording for regular users
      posthog.startSessionRecording();
      if (process.env.NODE_ENV === "development") {
        console.log(`Regular user (${email}): Session recording started`);
      }
    }
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.error("Error configuring session recording:", error);
    }
    // Mark PostHog as blocked if there's an error
    (window as any).__POSTHOG_BLOCKED = true;
  }
}

// Events fired before PostHog finished init (a page view on mount, on a cold load). Bounded so a
// page where init never completes cannot grow it without end.
const HOLD_LIMIT = 50;
let posthogReady = false;
const heldUntilReady: Array<[string, Record<string, any> | undefined]> = [];

/**
 * Called from PostHog's `loaded` callback in _app: from here on events go straight out, and the
 * ones fired before init are sent now, in order.
 */
export function releaseEventsHeldUntilReady(): void {
  posthogReady = true;
  for (const [eventName, properties] of heldUntilReady.splice(0)) {
    try {
      posthog.capture(eventName, properties);
    } catch {
      // Same as captureEvent: a failing capture never takes the page down.
    }
  }
}

/**
 * Safely capture an event with PostHog, with fallback behavior when blocked
 * 
 * @param eventName Name of the event to capture
 * @param properties Optional properties to include with the event
 * @param callback Optional callback function to run if PostHog is blocked
 */
export function captureEvent(
  eventName: string,
  properties?: Record<string, any>,
  callback?: () => void
): void {
  try {
    // Check if PostHog appears to be blocked
    if ((window as any).__POSTHOG_BLOCKED) {
      if (process.env.NODE_ENV === "development") {
        console.log(`PostHog blocked: Skipping "${eventName}" event`);
      }
      // Execute callback if PostHog is blocked
      if (callback) callback();
      return;
    }

    // Enrich properties with user info (id, email, x_handle, username) if available and not already provided
    try {
      const info = getUserInfo();
      if (info) {
        properties = {
          user_id: properties?.user_id ?? info.id,
          user_email: properties?.user_email ?? info.email,
          user_x_handle: properties?.user_x_handle ?? info.x_handle,
          user_username: properties?.user_username ?? info.username,
          ...properties,
        };
      }
    } catch {
      // ignore enrichment errors
    }

    // Check if current user is a test user (if email is available in properties)
    const userEmail = properties?.user_email;
    if (userEmail && isTestUser(userEmail)) {
      if (process.env.NODE_ENV === "development") {
        console.log(`Test user detected: Skipping "${eventName}" event for ${userEmail}`);
      }
      // Execute callback but don't capture the event
      if (callback) callback();
      return;
    }

    // posthog-js ignores a capture made before init, and _app only starts init in its own
    // effect, which React runs after every page's mount effects. Hold those until it is up.
    if (!posthogReady) {
      if (heldUntilReady.length < HOLD_LIMIT) heldUntilReady.push([eventName, properties]);
      return;
    }

    // If not blocked and not a test user, attempt to capture the event
    posthog.capture(eventName, properties);
  } catch (error) {
    // Handle any errors during capture
    if (process.env.NODE_ENV === "development") {
      console.error(`Error capturing "${eventName}" event:`, error);
    }
    // Mark PostHog as blocked for future requests
    (window as any).__POSTHOG_BLOCKED = true;

    // Execute callback if PostHog failed
    if (callback) callback();
  }
}

/**
 * Check if PostHog is currently blocked
 */
export function isAnalyticsBlocked(): boolean {
  return !!(typeof window !== "undefined" && (window as any).__POSTHOG_BLOCKED);
}

/**
 * Identify user with PostHog, with fallback when blocked
 * 
 * @param userId User ID to identify
 * @param properties User properties
 */
export function identifyUser(userId: string, properties?: Record<string, any>): void {
  try {
    // Skip if PostHog is blocked
    if ((window as any).__POSTHOG_BLOCKED) {
      if (process.env.NODE_ENV === "development") {
        console.log(`PostHog blocked: Skipping identify for user ${userId}`);
      }
      return;
    }

    // Identify user
    posthog.identify(userId, properties);
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.error(`Error identifying user ${userId}:`, error);
    }
    // Mark PostHog as blocked
    (window as any).__POSTHOG_BLOCKED = true;
  }
}

/**
 * Capture an event via PostHog API (server-side)
 * 
 * @param distinctId User's distinct ID (can be user ID, email, or anonymous ID)
 * @param eventName Name of the event to capture
 * @param properties Optional properties to include with the event
 */
export async function captureServerEvent(
  distinctId: string,
  eventName: string,
  properties?: Record<string, any>
): Promise<void> {
  try {
    // Skip if user is a test user
    if (properties?.user_email && isTestUser(properties.user_email)) {
      if (process.env.NODE_ENV === "development") {
        console.log(`Test user detected: Skipping "${eventName}" event for ${properties.user_email}`);
      }
      return;
    }

    const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST;
    const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;

    if (!posthogHost || !posthogKey) {
      console.error("PostHog configuration missing: NEXT_PUBLIC_POSTHOG_HOST or NEXT_PUBLIC_POSTHOG_KEY");
      return;
    }

    const response = await fetch(`${posthogHost}/capture`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        api_key: posthogKey,
        distinct_id: distinctId,
        event: eventName,
        properties: {
          // Default $host so server-side events (x_bot/admin) are attributable
          // to the prod surface and not stranded under a null host, which the
          // metrics dashboard's host allowlist would otherwise exclude.
          $host: (properties?.$host as string | undefined) ?? "dlogos.xyz",
          ...properties,
          timestamp: new Date().toISOString()
        }
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`PostHog API error (${response.status}): ${errorText}`);
      return;
    }

  } catch (error) {
    console.error(`Error capturing server event "${eventName}":`, error);
  }
} 
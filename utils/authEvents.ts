/**
 * Authentication event management utilities.
 * Handles dispatching and managing auth state change events across the application.
 */

// Custom event name for consistency
export const AUTH_STATE_CHANGED_EVENT = "authStateChanged";

// Throttle control to prevent excessive events
let lastDispatchTime = 0;
const THROTTLE_MS = 200; // Throttle to max 5 events per second

/**
 * Dispatches an authentication state change event.
 * This notifies all listeners that the user's authentication state has changed.
 * Includes throttling to prevent excessive events.
 * 
 * @param forced - If true, bypass throttling (for critical changes)
 * @returns boolean - Whether the event was dispatched
 */
export const dispatchAuthStateChange = (forced = false): boolean => {
  // For SSR support - check if window exists
  if (typeof window === "undefined") return false;
  
  const now = Date.now();
  
  // Throttle events unless forced
  if (!forced && now - lastDispatchTime < THROTTLE_MS) {
    return false;
  }
  
  // Only log in development to reduce console noise in production
  if (process.env.NODE_ENV !== "production") {
    console.log("Auth state change dispatched");
  }
  
  // Create and dispatch the event
  const event = new CustomEvent(AUTH_STATE_CHANGED_EVENT);
  window.dispatchEvent(event);
  
  // Update the last dispatch time
  lastDispatchTime = now;
  return true;
};

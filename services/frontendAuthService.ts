import { createClient } from "@supabase/supabase-js";
import { AUTH_STATE_CHANGED_EVENT } from "@/utils/authEvents";
import { isDemoMode } from "@/mocks/demo/flags";

interface ClientCacheEntry {
  client: any;
  timestamp: number;
  lastUsed: number;
}

/**
 * Frontend authentication service that handles user authentication in the browser
 * This service manages session state, token refresh, email verification, and cached clients
 */
class FrontendAuthService {
  private static instance: FrontendAuthService;
  private supabase;
  private refreshTimerId: NodeJS.Timeout | null = null;
  private tokenExpiryBuffer = 5 * 60 * 1000; // 5 minutes buffer before token expiry
  private isRefreshing = false;
  private refreshPromise: Promise<any> | null = null;
  private lastRefreshTime = 0;
  private minRefreshInterval = 60 * 1000; // Minimum 1 minute between refresh attempts
  
  // Session caching properties
  private sessionCache: { data: any; timestamp: number } | null = null;
  private sessionCacheTTL = 30 * 1000; // 30 seconds cache lifetime
  private pendingSessionPromise: Promise<any> | null = null;
  private emailChangeHandlers: ((newEmail: string) => void)[] = [];
  private pendingEmailUpdates: Map<string, {oldEmail: string, newEmail: string}> = new Map();

  // Client caching for authorization tokens
  private authClientCache: Map<string, ClientCacheEntry> = new Map();
  private serviceRoleClient: any = null;
  private readonly clientCacheTTL = 30 * 60 * 1000; // 30 minutes
  private readonly maxCacheSize = 50; // Maximum number of cached clients
  private cleanupTimer: NodeJS.Timeout | null = null;
  private readonly cleanupInterval = 10 * 60 * 1000; // 10 minutes

  private constructor() {
    // Demo seam: OAuth/OTP run through this browser client's .auth surface, a
    // separate boundary from the server store. In demo mode swap in the fake
    // (canned OAuth + OTP theater). See mocks/demo/boundaries/browserClient.ts.
    if (isDemoMode()) {
      // Lazy require keeps the demo module out of the prod client bundle.
      const { createDemoBrowserClient } = require("@/mocks/demo/boundaries/browserClient");
      this.supabase = createDemoBrowserClient();
    } else {
      this.supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL || "",
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "",
        {
          auth: {
            autoRefreshToken: false, // We'll handle token refresh manually
            persistSession: true,
            detectSessionInUrl: true
          }
        }
      );
    }

    // Listen for auth state changes from Supabase. Params annotated because the
    // demo/real client union widened `this.supabase` and dropped the inferred
    // callback types.
    this.supabase.auth.onAuthStateChange(async (event: string, session: any) => {
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        this.handleNewEmailVerification(session);
        this.setupTokenRefresh(session);
        this.clearSessionCache();
        
        window.dispatchEvent(new Event(AUTH_STATE_CHANGED_EVENT));
      } else if (event === "SIGNED_OUT") {
        this.clearTokenRefresh();
        this.clearSessionCache();
        
        window.dispatchEvent(new Event(AUTH_STATE_CHANGED_EVENT));
      } else if (event === "USER_UPDATED" && session) {
        this.handleUpdateUserRequest(session);
      }
    });
    
    // Setup initial token refresh if user is already logged in
    this.initializeTokenRefresh();

    // Start cache cleanup for auth clients
    this.startCacheCleanup();
  }

  private async initializeTokenRefresh() {
    try {
      const { data: { session } } = await this.supabase.auth.getSession();
      if (session) {
        this.setupTokenRefresh(session);
      }
    } catch (error) {
      console.error("Error initializing token refresh:", error);
    }
  }

  private setupTokenRefresh(session: any) {
    this.clearTokenRefresh();
    
    if (!session?.expires_at) return;
    
    // Calculate when to refresh the token (before it expires)
    const expiresAt = session.expires_at * 1000; // convert to ms
    const timeUntilExpiry = expiresAt - Date.now();
    const refreshTime = timeUntilExpiry - this.tokenExpiryBuffer;
    
    if (refreshTime <= 0) {
      // Token is about to expire, refresh immediately
      this.refreshToken();
    } else {
      // Schedule token refresh
      this.refreshTimerId = setTimeout(() => this.refreshToken(), refreshTime);
    }
  }

  private clearTokenRefresh() {
    if (this.refreshTimerId) {
      clearTimeout(this.refreshTimerId);
      this.refreshTimerId = null;
    }
  }

  private async refreshToken() {
    // If a refresh is already in progress, return the existing promise
    if (this.isRefreshing && this.refreshPromise) {
      return this.refreshPromise;
    }
    
    // Check if we've refreshed too recently
    const now = Date.now();
    if (now - this.lastRefreshTime < this.minRefreshInterval) {
      return;
    }
    
    this.isRefreshing = true;
    this.refreshPromise = (async () => {
      try {
        const { data, error } = await this.supabase.auth.refreshSession();
        
        if (error) {
          console.error("Error refreshing token:", error);
          
          // Check if it's an invalid token error and clear the session
          if (
            error.message?.includes("invalid JWT") || 
            error.message?.includes("invalid signature") ||
            error.message?.includes("jwt expired") ||
            error.status === 401
          ) {
            this.clearInvalidSession();
          }
          
          return null;
        }
        
        this.lastRefreshTime = Date.now();
        
        if (data.session) {
          this.setupTokenRefresh(data.session);
          return data.session;
        }
        return null;
      } catch (error) {
        console.error("Exception during token refresh:", error);
        // Clear session on unhandled errors as well
        this.clearInvalidSession();
        return null;
      } finally {
        this.isRefreshing = false;
        this.refreshPromise = null;
      }
    })();
    
    return this.refreshPromise;
  }

  private clearInvalidSession() {
    // Clear all cached session data
    this.clearSessionCache();
    this.clearTokenRefresh();
    
    // Remove tokens from localStorage
    if (typeof window !== "undefined") {
      const supabaseKey = `sb-${process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/^https?:\/\//, "")}-auth-token`;
      localStorage.removeItem(supabaseKey);
    }
    
    // Don't automatically sign out - just invalidate the session
    // This allows public requests to work without forced redirects
    
    // Dispatch auth state change event to notify the app
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(AUTH_STATE_CHANGED_EVENT));
    }
  }

  /**
   * Gets the current session, refreshing the token if needed
   * This is a smart getter that handles token refresh and includes caching
   */
  public async getSession() {
    const now = Date.now();
    
    // Return cached session if it's still valid
    if (this.sessionCache && (now - this.sessionCache.timestamp < this.sessionCacheTTL)) {
      return { data: this.sessionCache.data, error: null };
    }
    
    // If there's already a session request in progress, return that promise
    if (this.pendingSessionPromise) {
      return this.pendingSessionPromise;
    }
    
    // Otherwise, make a new request and cache it
    this.pendingSessionPromise = (async () => {
      try {
        // Get the session from Supabase
        const { data, error } = await this.supabase.auth.getSession();
        
        // Handle auth errors by clearing invalid session data
        if (error) {
          console.error("Error getting session:", error);
          
          // Check if it's an invalid token error and clear the session
          if (
            error.message?.includes("invalid JWT") || 
            error.message?.includes("invalid signature") ||
            error.message?.includes("jwt expired") ||
            error.status === 401
          ) {
            this.clearInvalidSession();
          }
          
          return { data: { session: null }, error };
        }
        
        // Cache the result
        this.sessionCache = {
          data,
          timestamp: Date.now()
        };
        
        // Check if token needs refresh
        if (data.session && data.session.expires_at) {
          const expiresAt = data.session.expires_at * 1000; // convert to ms
          const timeUntilExpiry = expiresAt - Date.now();
          
          // If token is about to expire, refresh it first
          if (timeUntilExpiry < this.tokenExpiryBuffer * 2) {
            await this.refreshToken();
            // Get the session again with the refreshed token
            const refreshedSession = await this.supabase.auth.getSession();
            
            // Update cache with new session
            this.sessionCache = {
              data: refreshedSession.data,
              timestamp: Date.now()
            };
            
            return refreshedSession;
          }
        }
        
        return { data, error: null };
      } catch (error) {
        console.error("Error in getSession:", error);
        // Clear invalid session on unhandled errors as well
        this.clearInvalidSession();
        return { data: { session: null }, error };
      } finally {
        // Clear the pending promise
        this.pendingSessionPromise = null;
      }
    })();
    
    return this.pendingSessionPromise;
  }

  /**
   * Creates or reuses a Supabase client with authorization token
   */
  public getAuthorizedClient(token: string, forceNew = false) {
    if (!token) {
      return this.supabase;
    }

    const authKey = this.getAuthKey(token);
    const cached = this.authClientCache.get(authKey);
    
    // Check if we should reuse cached client
    if (!forceNew && cached && this.isClientCacheValid(cached)) {
      cached.lastUsed = Date.now();
      return cached.client;
    }

    // Create new client
    const client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        global: {
          headers: {
            Authorization: token.startsWith("Bearer ") ? token : `Bearer ${token}`,
          },
        },
      }
    );

    // Cache the client
    this.cacheClient(authKey, client);
    
    return client;
  }

  /**
   * Gets authenticated user from token
   */
  public async getUserByToken(token: string) {
    const client = this.getAuthorizedClient(token);
    const { data: { user }, error } = await client.auth.getUser();
    
    if (error) {
      console.error("Error getting user with token:", error);
      return null;
    }
    
    return user;
  }

  /**
   * Creates a service role client (server-side only)
   */
  public getServiceRoleClient(forceNew = false) {
    // Ensure this is only used on the server
    if (typeof window !== "undefined") {
      throw new Error("Service role client cannot be used on the client side");
    }
    
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error("SUPABASE_SERVICE_ROLE_KEY is not defined");
    }

    if (!this.serviceRoleClient || forceNew) {
      this.serviceRoleClient = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY
      );
    }
    return this.serviceRoleClient;
  }

  /**
   * Invalidate cache for specific token
   */
  public clearCacheForToken(token: string): void {
    const authKey = this.getAuthKey(token);
    this.authClientCache.delete(authKey);
  }

  /**
   * Invalidate all client caches
   */
  public clearClientCache(): void {
    this.authClientCache.clear();
  }

  /**
   * Get cache statistics
   */
  public getCacheStats() {
    return {
      sessionCache: {
        exists: !!this.sessionCache,
        age: this.sessionCache ? Date.now() - this.sessionCache.timestamp : 0,
        ttl: this.sessionCacheTTL,
      },
      clientCache: {
        size: this.authClientCache.size,
        maxSize: this.maxCacheSize,
      },
      pendingPromises: {
        session: !!this.pendingSessionPromise,
      },
    };
  }

  // Private cache management methods

  private cacheClient(authKey: string, client: any): void {
    // Check cache size limit
    if (this.authClientCache.size >= this.maxCacheSize) {
      this.evictOldestClient();
    }

    this.authClientCache.set(authKey, {
      client,
      timestamp: Date.now(),
      lastUsed: Date.now(),
    });
  }

  private evictOldestClient(): void {
    let oldestKey: string | null = null;
    let oldestTime = Date.now();

    // Use Array.from to handle Map iteration compatibility
    Array.from(this.authClientCache.entries()).forEach(([key, entry]) => {
      if (entry.lastUsed < oldestTime) {
        oldestTime = entry.lastUsed;
        oldestKey = key;
      }
    });

    if (oldestKey) {
      this.authClientCache.delete(oldestKey);
    }
  }

  private isClientCacheValid(cached: ClientCacheEntry): boolean {
    const now = Date.now();
    return (now - cached.timestamp) < this.clientCacheTTL;
  }

  private getAuthKey(token: string): string {
    // Use first and last 10 characters of token for cache key
    // This provides uniqueness while avoiding storing full tokens
    const cleanToken = token.replace("Bearer ", "");
    if (cleanToken.length > 20) {
      return `${cleanToken.substring(0, 10)}...${cleanToken.substring(cleanToken.length - 10)}`;
    }
    return cleanToken;
  }

  private startCacheCleanup(): void {
    this.cleanupTimer = setInterval(() => {
      this.cleanupExpiredClients();
    }, this.cleanupInterval);
  }

  private cleanupExpiredClients(): void {
    // Use Array.from to handle Map iteration compatibility
    Array.from(this.authClientCache.entries()).forEach(([key, entry]) => {
      if (!this.isClientCacheValid(entry)) {
        this.authClientCache.delete(key);
      }
    });
  }

  public static getInstance(): FrontendAuthService {
    if (!FrontendAuthService.instance) {
      FrontendAuthService.instance = new FrontendAuthService();
    }
    return FrontendAuthService.instance;
  }

  public getClient() {
    return this.supabase;
  }

  async signOut() {
    this.clearTokenRefresh();
    this.sessionCache = null; // Clear session cache
    this.clearClientCache(); // Clear client cache
    return this.supabase.auth.signOut();
  }

  async getCurrentUser() {
    // Get session first to ensure token is fresh
    await this.getSession();
    return this.supabase.auth.getUser();
  }

  public clearSessionCache() {
    this.sessionCache = null;
  }

  private handleUpdateUserRequest(session: any) {
    try {
      if (!session?.user?.id) return;
      
      const userId = session.user.id;
      const currentEmail = session.user.email;
      
      if (session.user.new_email) {
        
        this.pendingEmailUpdates.set(userId, {
          oldEmail: currentEmail,
          newEmail: session.user.new_email
        });        
      }
    } catch (error: any) {
      console.error("Error handling user update:", error);
    }
  }

  private handleNewEmailVerification(session: any) {
    try {
      const newEmail = session.user.new_email;
      
      if (newEmail) {
        const userId = session.user.id;
        const email = session.user.email;
        const pendingUpdate = this.pendingEmailUpdates.get(userId);

        if (
          pendingUpdate && 
          email === pendingUpdate.oldEmail && 
          newEmail === pendingUpdate.newEmail
        ) {

          this.emailChangeHandlers.forEach(handler => {
            try {
              handler(newEmail);
            } catch (e) {
              console.error("Error in email change handler:", e);
            }
          });

          this.pendingEmailUpdates.delete(userId);
        }
      }
    } catch (error: any) {
      console.error("Error handling new email verification:", (error as Error).message);
    }      
  }
  
  /**
   * Register a callback to be notified when user email changes
   * @param handler Function to call when email changes
   * @returns Unsubscribe function
   */
  public onEmailChange(handler: (newEmail: string) => void): () => void {

    // Push the handler to the array
    this.emailChangeHandlers.push(handler);
    
    // Return unsubscribe function that removes this specific handler
    return () => {
      const index = this.emailChangeHandlers.indexOf(handler);
      if (index !== -1) {
        this.emailChangeHandlers.splice(index, 1);
      }
    };
  }

  /**
   * Cleanup resources when service is destroyed
   */
  public destroy(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    this.clearTokenRefresh();
    this.clearClientCache();
    this.clearSessionCache();
  }
}

// Export the singleton instance
export const frontendAuthService = FrontendAuthService.getInstance();

// Convenience functions that mirror the backend auth service API
export function createFrontendSupabaseClientWithToken(token?: string, forceNew = false) {
  if (!token) {
    return frontendAuthService.getClient();
  }
  return frontendAuthService.getAuthorizedClient(token, forceNew);
}

export function createFrontendServiceRoleClient(forceNew = false) {
  return frontendAuthService.getServiceRoleClient(forceNew);
}

export async function getFrontendSupabaseUserByToken(token?: string) {
  if (!token) return null;
  return await frontendAuthService.getUserByToken(token);
} 

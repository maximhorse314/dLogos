# Authentication System

## Overview

dLogos implements a robust authentication system with multiple authentication
methods to accommodate different user needs and security requirements.

## Authentication Methods

### 1. Shallow Login

Shallow login provides basic access to the application with minimal
verification:

- **Mechanism**: User authentication through signing process
- **Use Cases**:
  - CRUD operations on petition signatures (comments)
  - Visit and use share pages for petitions they've signed
  - Podcast features (favorite, nominate, vote, submit moments)
  - Pledging features
- **Requirements**:
  - User must complete the signing process
  - No additional verification required

### 2. Deep Login

Deep login provides full access to the application with comprehensive identity
verification:

- **Mechanism**: Authentication through two possible flows:
  1. **Supabase Auth**: Email verification with OTP (One-Time Password), X account verification
  2. **Dynamic Auth**: Wallet connection
- **Use Cases**:
  - All features available to shallow login users
  - C,U,D on petitions (Create, Update, Delete)
  - C,U on profiles (Create, Update)
  - Full access to all application features
- **Requirements**:
  - At least one auth flow must be completed successfully
  - Either Supabase Auth (email verification, x account verification) OR Dynamic Auth (Wallet connection)

## Authentication Flow

### Email Authentication Flow

1. User enters email
2. User submits and verifies OTP
3. Supabase Auth service validates credentials
4. JWT token generated and returned to client
5. Token stored in local storage
6. User session established

### X Account Authentication Flow

1. User initiates logging in with X account
2. OAuth flow redirects to X
3. User authorizes application
4. X redirects back with authorization code
5. Backend exchanges code for access token
6. Backend verifies X identity and creates/links user account
7. Session created for the user

### EOA Wallet Authentication Flow

1. User initiates login with wallet connection
2. Wallet interface prompts user to connect their wallet
3. User approves the connection request in their wallet
4. Wallet returns the dynamic authenticated user id to the application
5. Backend creates or links user account with verified wallet address
6. Session created for the user

## Implementation Details

### Authentication Components

- **AuthenticationDialog.tsx**: Modal component for handling all authentication
  flows
  ```tsx
  // AuthenticationDialog.tsx
  import { useAuthState } from "@/hooks/useAuthState";
  import { useOtpVerification } from "@/hooks/useOtpVerification";
  import { useTwitter } from "@/hooks/useTwitter";

  export function AuthenticationDialog({
    open,
    onComplete,
    email: propEmail,
    onOpenChange,
    allowEditEmail = false,
    title,
    description,
  }) {
  }
  ```

- **AuthenticationFlow.tsx**: Manages the multi-step authentication process
  ```tsx
  // AuthenticationFlow.tsx
  import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
  import { ProfileCompletion } from "@/components/auth/ProfileCompletion";

  export function AuthenticationFlow({
    onNeedProfileComplete,
    onComplete,
    trigger,
    redirectUrl,
    dialogTitle = "Log in or sign up",
    dialogDescription = "Enter your email to receive a verification code",
    open = false,
  }) {
  }
  ```

- **AuthProtectedPage.tsx**: HOC for protecting routes that require
  authentication
  ```tsx
  // AuthProtectedPage.tsx
  import { useAuthState } from "@/hooks/useAuthState";
  import { AuthenticationFlow } from "@/components/auth/AuthenticationFlow";
  import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
  import { authService } from "@/services/authService";

  export function AuthProtectedPage({
    children,
    redirectPath = "/petitions",
    showLoading = true,
  }) {
  }
  ```

- **ProfileCompletion.tsx**: Component for completing user profile after
  authentication
  ```tsx
  // ProfileCompletion.tsx
  import { updateUserInfo } from "@/utils/userStorage";
  import { authService } from "@/services/authService";
  import { useAuthState } from "@/hooks/useAuthState";

  export function ProfileCompletion({
    email,
    onComplete,
    className = "",
  }) {
  }
  ```

### Authentication Hooks

- **useAuthState**:

```tsx
// useAuthState.ts
import {
  getUserInfo,
  isUserSignedIn,
  StoredUserInfo,
} from "@/utils/userStorage";

export function useAuthState() {
  const [userSignedIn, setUserSignedIn] = useState<boolean>(false);
  const [userInfo, setUserInfo] = useState<StoredUserInfo | null>(null);
  const [isLoaded, setIsLoaded] = useState<boolean>(false);

  const updateAuthState = useCallback(() => {
    setUserSignedIn(isUserSignedIn());
    setUserInfo(getUserInfo());
    setIsLoaded(true);
  }, []);

  useEffect(() => {
    // Listen for auth state changes
    window.addEventListener(AUTH_STATE_CHANGED_EVENT, updateAuthState);

    // Listen for localStorage changes (for cross-tab sync)
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === "userInfo") {
        updateAuthState();
      }
    };
    window.addEventListener("storage", handleStorageChange);

    updateAuthState();

    return () => {
      window.removeEventListener(AUTH_STATE_CHANGED_EVENT, updateAuthState);
      window.removeEventListener("storage", handleStorageChange);
    };
  }, [updateAuthState]);

  return { userSignedIn, userInfo, isLoaded };
}

// Usage example
const { userSignedIn, userInfo, isLoaded } = useAuthState();
```

The `useAuthState` persists authentication data in local storage and provides a
simple way to access the current user's auth status throughout the application.
It tracks both shallow and deep authentication states, along with user profile
information.

- **useAuth**

```tsx
// useAuth.ts
import { saveUserInfo } from "@/utils/userStorage";
import { authService } from "@/services/authService";

const useAuth = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { trigger, isMutating } = useSWRMutation(
    "/api/v2/auth",
    authenticateUser,
  );

  /**
   * Authenticates a user with the API
   * If supabase_user_id is provided, it will link the profile to Supabase
   */
  const authenticate = async (userData: Partial<AuthData>) => {
    if (!userData.email) {
      setError("Email is required");
      return null;
    }

    setIsLoading(true);
    setError(null);

    try {
      const result = await trigger(userData as AuthData);

      if (result.success && result.data) {
        saveUserInfo({
          id: result.data.id,
          email: result.data.email,
          x_handle: result.data.x_handle,
          supabase_user_id: result.data.supabase_user_id,
          first_name: result.data.first_name,
          last_name: result.data.last_name,
          image_url:
            `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars//${result.data.image_url}`,
          created_at: new Date(result.data.created_at).getTime(),
        });

        return result.data;
      }
      return null;
    } catch (err) {
      const errorMessage = err instanceof Error
        ? err.message
        : "Authentication failed";
      setError(errorMessage);
      console.error("Authentication error:", err);
      return null;
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Authenticates a user with the API
   */
  const authenticateWeb3 = async (userData: Partial<AuthData>) => {
    if (!userData.dynamic_user_id) {
      setError("Dynamic user id is required");
      return null;
    }

    setIsLoading(true);
    setError(null);

    try {
      const result = await triggerWeb3Auth(userData as AuthData);

      if (result.success && result.data) {
        saveUserInfo({
          id: result.data.id,
          dynamic_user_id: result.data.dynamic_user_id,
          email: result.data.email,
          x_handle: result.data.x_handle,
          supabase_user_id: result.data.supabase_user_id,
          first_name: result.data.first_name,
          last_name: result.data.last_name,
          image_url: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars//${result.data.image_url}`,
          created_at: new Date(result.data.created_at).getTime(),
        });

        return result.data;
      }
      return null;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Authentication failed";
      setError(errorMessage);
      console.error("Authentication error:", err);
      return null;
    } finally {
      setIsLoading(false);
    }
  };

  return {
    authenticate,
    authenticateWeb3,
    isLoading: isLoading || isMutating,
    isLoadingWeb3Auth: isLoading || isMutatingWeb3Auth,
    error,
  };
};

export default useAuth;

// Usage example
const { authenticate, isLoading } = useAuth();
```

The `useAuth` hook calls `/api/v2/auth` API for shallow and deep login, and
saves user info to local storage.

- **useOtpVerification**: Hook for managing OTP verification process

```tsx
// useOtpVerification.ts
import useAuth from "@/hooks/useAuth";
import { authService } from "@/services/authService";

export function useOtpVerification({
  email,
  onSuccess,
  redirectUrl,
}) {
  return {
    isLoading,
    error,
    showOtpInput,
    requestOtp,
    verifyOtp,
    resetOtpState,
    setError,
  };
}

// Usage example
const { requestOtp, verifyOtp, isLoading } = useOtpVerification();
```

The `useOtpVerification` hook manages the OTP (One-Time Password) verification
process. It handles sending and verifying OTP codes and maintains the current
state of the verification process.

### Authentication Helpers

The application includes several utility functions for managing user authentication state and session data in browser storage:

#### User Storage Management

```tsx
// userStorage.ts
import { dispatchAuthStateChange } from "@/utils/authEvents";

export interface StoredUserInfo {
  id: string;
  email?: string;
  supabase_user_id?: string;
  dynamic_user_id?: string;
  created_at: number;
  first_name?: string;
  last_name?: string;
  image_url?: string;
  x_handle?: string;
  wallet_address?: string;
}

export interface CustomSession {
  email?: string; // shallow login
  dynamic_user_id?: string; // deep login
  access_token: string;
  expires_at: number;
}
```

#### Core Storage Functions

- **`saveUserInfo(userInfo: StoredUserInfo): boolean`**
  - Saves user information to localStorage
  - Validates required fields (id, email or dynamic_user_id)
  - Dispatches auth state change events
  - Returns success status

- **`getUserInfo(): StoredUserInfo | null`**
  - Retrieves user information from localStorage
  - Validates data integrity
  - Returns null if no valid user data found

- **`updateUserInfo(updates: Partial<StoredUserInfo>): boolean`**
  - Updates existing user information in localStorage
  - Merges updates with existing data
  - Preserves required fields (id, created_at)

- **`clearUserData(): void`**
  - Clears all user data during logout
  - Removes user info, dynamic user ID, and custom session
  - Dispatches auth state change events

#### Authentication State Helpers

- **`isUserSignedIn(): boolean`**
  - Checks if user is signed in based on stored data
  - Returns true if valid user info exists in storage

- **`getUserEmail(): string | null`**
  - Extracts user email from stored user information
  - Returns null if no email available

#### Custom Session Management

For shallow login (via email) and deep login (via dynamic) users who don't have full Supabase authentication:

- **`createCustomSession(email?: string, dynamicUserId?: string): Promise<string | null>`**
  - Creates a custom JWT session for shallow login (via email) and deep login (via dynamic)
  - Calls `/api/v2/generate-jwt` endpoint
  - Stores session with expiration time
  - Returns access token or null on failure

- **`getCustomSessionToken(email?: string, dynamicUserId?: string): Promise<string | null>`**
  - Gets custom session token with automatic refresh
  - Checks token expiration (5-minute refresh threshold)
  - Automatically creates new session if expired
  - Handles session lifecycle management

- **`hasCustomSession(): boolean`**
  - Checks if user has a valid (non-expired) custom session
  - Returns false if no session or session is expired

- **`clearCustomSession(): void`**
  - Removes custom session from localStorage
  - Used during logout or session invalidation

#### Dynamic User ID Management

For Web3/wallet authentication:

- **`saveDynamicUserId(dynamicUserId: string): boolean`**
  - Stores Dynamic user ID from wallet authentication
  - Returns success status

- **`getDynamicUserId(): string | null`**
  - Retrieves stored Dynamic user ID
  - Returns null if not found

- **`clearDynamicUserId(): void`**
  - Removes Dynamic user ID from storage
  - Used during logout

#### Usage Examples

```tsx
// Check authentication status
const isSignedIn = isUserSignedIn();
const userInfo = getUserInfo();

// Custom session for shallow login
const token = await getCustomSessionToken(email, dynamicUserId);
if (token) {
  // Use token for API requests
}

// Update user profile
const success = updateUserInfo({
  first_name: "John",
  last_name: "Doe",
  image_url: "https://example.com/avatar.jpg"
});

// Logout
clearUserData();
```

#### Error Handling

All storage functions include comprehensive error handling:
- Client-side detection (`isLocalStorageAvailable()`)
- Data validation for required fields
- Graceful fallbacks for SSR environments
- Console logging for debugging

### Backend Authentication Endpoints

#### POST /api/v2/auth/

**Action-Based Authentication API** - Handles multiple authentication flows using explicit action parameters.

**Authentication Actions:**
1. `"shallow_to_deep_x"`: Shallow logged-in users trying to deep login with X
2. `"deep_login_x"`: New users trying to deep login with X  
3. `"shallow_login_email"`: New users trying to shallow login with email
4. `"deep_login_email"`: New users trying to deep login with email

**Request Body:**
```json
{
  "action": "shallow_to_deep_x" | "deep_login_x" | "shallow_login_email" | "deep_login_email",
  "id": "uuid", // required for shallow_to_deep_x
  "email": "string", // required for email-based actions
  "x_handle": "string", // required for X-based actions
  "supabase_user_id": "uuid", // optional for most actions, required for deep_login_email
  "first_name": "string", // optional
  "last_name": "string", // optional
  "image_url": "string" // optional
}
```

**Authentication Requirements by Action:**

- **`shallow_to_deep_x`**: Requires Supabase authentication with X login
  - Verifies authenticated X handle matches provided `x_handle`
  - Verifies user owns the profile with provided `id`
  - Links X account to existing shallow profile

- **`deep_login_x`**: Requires Supabase authentication with X login
  - Verifies authenticated X handle matches provided `x_handle`
  - Verifies authenticated email matches provided `email`
  - Creates or updates profile with X deep login

- **`shallow_login_email`**: No authentication required
  - Creates or updates profile for shallow email login
  - `supabase_user_id` must be null

- **`deep_login_email`**: Requires Supabase authentication with email
  - Verifies authenticated email matches provided `email`
  - Verifies authenticated user ID matches provided `supabase_user_id`
  - Creates or updates profile with email deep login

**Response Format:**
```json
{
  "success": true,
  "error": null,
  "data": {
    "id": "uuid",
    "email": "string",
    "x_handle": "string",
    "supabase_user_id": "uuid",
    "dynamic_user_id": null,
    "first_name": "string",
    "last_name": "string",
    "image_url": "string",
    "created_at": "timestamp",
    "updated_at": "timestamp"
  }
}
```

**Error Responses:**
- `400`: Invalid action or missing required fields
- `401`: Authentication required but not provided
- `403`: X handle/email doesn't match authenticated account
- `404`: Profile not found (for shallow_to_deep_x)
- `500`: Server error during profile creation/update

---

#### POST /api/v2/auth/web3

**Web3 Authentication API** - Handles wallet-based authentication and profile linking.

**Authentication Actions:**
1. `"deep_login_wallet"`: No logged-in users trying to deep login with wallets
2. `"add_email"`: Web3 deep logged-in users trying to verify emails
3. `"add_wallet"`: Web2 deep logged-in users trying to connect wallets

**Request Body:**
```json
{
  "action": "deep_login_wallet" | "add_email" | "add_wallet",
  "id": "uuid", // required for add_email and add_wallet
  "dynamic_user_id": "string", // required for deep_login_wallet and add_email
  "email": "string", // required for add_email
  "wallet_address": "string" // optional
}
```

**Authentication Requirements by Action:**

- **`deep_login_wallet`**: Requires Dynamic wallet authentication
  - Verifies authenticated `dynamic_user_id` matches provided value
  - Creates or returns existing profile with wallet connection

- **`add_email`**: Requires Supabase email authentication
  - Verifies authenticated email matches provided `email`
  - Verifies user owns the web3 profile with provided `id`
  - Adds email to web3 profile or merges with existing email profile

- **`add_wallet`**: Requires Supabase email authentication
  - Verifies user owns the web2 profile with provided `id`
  - Connects wallet to existing profile or merges with web3 profile

**Response Format:**
```json
{
  "success": true,
  "error": null,
  "data": {
    "id": "uuid",
    "email": "string",
    "dynamic_user_id": "string",
    "wallet_address": "string",
    "supabase_user_id": "uuid",
    "first_name": "string",
    "last_name": "string",
    "image_url": "string",
    "created_at": "timestamp",
    "updated_at": "timestamp"
  }
}
```

**Error Responses:**
- `400`: Invalid action or missing required fields
- `401`: Authentication required but not provided
- `403`: Not authorized to modify profile or dynamic_user_id mismatch
- `404`: Profile not found
- `500`: Server error during profile operations

**Security Features:**
- Rate limiting: 20 requests per minute
- Authentication verification for all sensitive operations
- Profile ownership validation
- Automatic profile merging for account linking
- Comprehensive error handling and logging

## Session Management

- JWT tokens used for maintaining sessions
- Token stored in secure HTTP-only cookies
- Automatic token refresh handled by Supabase client
- Session expiration after inactivity period

## Security Considerations

### Token Security

- Short-lived JWT tokens
- Token refresh mechanism
- Secure storage in HTTP-only cookies

# API Security Migration Guide

This guide helps you systematically apply the unified API security system across all your endpoints.

## 🔧 Available Security Functions

### 1. `withApiSecurity()` - Base Security
For custom security configurations:
```typescript
const securityCheck = await withApiSecurity(req, res, {
  allowedMethods: ['GET', 'POST'],
  requireAuth: true,
  rateLimit: { maxRequests: 30, windowMs: 60000 },
  // ... other options
});
```

### 2. `withPublicReadApi()` - Public Endpoints
For public read-only endpoints (like listing petitions):
```typescript
const securityCheck = await withPublicReadApi(req, res, {
  allowedMethods: ['GET', 'OPTIONS'],
  rateLimit: { maxRequests: 100, windowMs: 60000 },
});
```

### 3. `withAuthenticatedApi()` - Protected Endpoints
For endpoints requiring authentication:
```typescript
const securityCheck = await withAuthenticatedApi(req, res, {
  allowedMethods: ['POST', 'PUT', 'DELETE'],
  rateLimit: { maxRequests: 20, windowMs: 60000 },
});
```

### 4. `withHighSecurityApi()` - Sensitive Endpoints
For highly sensitive endpoints (user data, payments, etc.):
```typescript
const securityCheck = await withHighSecurityApi(req, res, {
  allowedMethods: ['GET', 'PUT', 'DELETE'],
  rateLimit: { maxRequests: 10, windowMs: 60000 },
});
```

## 🏗️ Migration Patterns

### Pattern 1: Mixed Public/Protected Endpoint
**Use Case**: Endpoint where GET is public but POST/PUT require auth

```typescript
import { withPublicReadApi, withAuthenticatedApi } from "@/utils/apiSecurity";

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const { method } = req;

  if (method === "GET") {
    const securityCheck = await withPublicReadApi(req, res);
    if (!securityCheck?.success) return;
    
    // GET logic here
  } else if (["POST", "PUT", "DELETE"].includes(method!)) {
    const securityCheck = await withAuthenticatedApi(req, res, {
      allowedMethods: ["POST", "PUT", "DELETE", "OPTIONS"],
    });
    if (!securityCheck?.success) return;
    
    // Protected logic here
  } else {
    return res.status(405).json(errorResponse(`Method ${method} not allowed`));
  }
}
```

### Pattern 2: Fully Protected Endpoint
**Use Case**: All methods require authentication

```typescript
import { withAuthenticatedApi } from "@/utils/apiSecurity";

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const securityCheck = await withAuthenticatedApi(req, res, {
    allowedMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    rateLimit: { maxRequests: 30, windowMs: 60000 },
  });
  
  if (!securityCheck?.success) return;

  // All methods here are authenticated
  const { method } = req;
  
  if (method === "GET") {
    // GET logic
  } else if (method === "POST") {
    // POST logic
  }
  // ... etc
}
```

### Pattern 3: High Security Endpoint
**Use Case**: Sensitive user data, financial operations

```typescript
import { withHighSecurityApi } from "@/utils/apiSecurity";

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const securityCheck = await withHighSecurityApi(req, res, {
    allowedMethods: ["GET", "PUT", "DELETE", "OPTIONS"],
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // Very strict
  });
  
  if (!securityCheck?.success) return;

  // High security logic here
}
```

### Pattern 4: Public Only Endpoint
**Use Case**: Health checks, public information

```typescript
import { withPublicReadApi } from "@/utils/apiSecurity";

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 200, windowMs: 60000 }, // Very lenient
  });
  
  if (!securityCheck?.success) return;

  // Public logic here
}
```

## 📋 Migration Checklist by Endpoint

### Core Petition Endpoints
- ✅ **`/api/v2/petitions` (index)** - Mixed (Public GET, Auth POST)
- ⏳ **`/api/v2/petitions/[slug]` (details)** - Mixed (Public GET, Auth PUT/DELETE)
- ✅ **`/api/v2/petitions/[slug]/signatures/[signerId]`** - High Security
- ⏳ **`/api/v2/petitions/[slug]/signatures` (index)** - Mixed (Public GET, Auth POST)
- ⏳ **`/api/v2/petitions/[slug]/schedule`** - Authenticated
- ⏳ **`/api/v2/petitions/[slug]/pledge`** - Authenticated

### Authentication Endpoints
- ⏳ **`/api/v2/auth`** - Custom security (already has some protection)
- ⏳ **`/api/v2/auth/web3`** - Custom security (already has some protection)
- ✅ **`/api/v2/generate-jwt`** - Custom security (already protected)

### Profile Endpoints
- ⏳ **`/api/v2/profiles`** - Authenticated
- ⏳ **`/api/v2/profiles/claim`** - Authenticated
- ⏳ **`/api/v2/profiles/search`** - Public Read
- ⏳ **`/api/v2/profiles/research/[profileId]`** - Public Read

### Signature & Social Endpoints
- ⏳ **`/api/v2/signatures/[id]/feature`** - Authenticated
- ⏳ **`/api/v2/signatures/[id]/likes`** - Mixed (Public GET, Auth POST/DELETE)

### Podcast Endpoints
- ⏳ **`/api/v2/podcasts`** - Public Read
- ⏳ **`/api/v2/podcasts/[id]/nominations`** - Mixed
- ⏳ **`/api/v2/podcast-nomination`** - Authenticated
- ⏳ **`/api/v2/podcast-favorites/[userId]`** - Authenticated

### Utility Endpoints
- ⏳ **`/api/v2/feedbacks`** - Public (with rate limiting)
- ⏳ **`/api/v2/image-proxy`** - Public Read
- ⏳ **`/api/v2/crowdsource-media`** - Public Read

## 🔄 Step-by-Step Migration Process

### Step 1: Identify Endpoint Type
For each endpoint, determine:
1. **Authentication needs**: Public, authenticated, or mixed?
2. **Sensitivity level**: Regular, high security, or public?
3. **Rate limiting needs**: How strict should limits be?

### Step 2: Replace Existing Security Code
**Remove these patterns:**
```typescript
// ❌ Remove manual CORS
res.setHeader("Access-Control-Allow-Origin", "*");
res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");

// ❌ Remove manual OPTIONS handling
if (method === "OPTIONS") {
  return res.status(200).end();
}

// ❌ Remove manual auth checks (they're now handled by middleware)
const user = await getBackendSupabaseUser(req);
if (!user) {
  return res.status(401).json(errorResponse("Unauthorized"));
}
```

**Add security middleware:**
```typescript
// ✅ Add at the top of handler
const securityCheck = await withAuthenticatedApi(req, res);
if (!securityCheck?.success) return;
```

### Step 3: Update Imports
```typescript
import { 
  withApiSecurity, 
  withPublicReadApi, 
  withAuthenticatedApi, 
  withHighSecurityApi 
} from "@/utils/apiSecurity";
```

### Step 4: Configure Rate Limits
Adjust rate limits based on endpoint usage:
- **Public reads**: 100-200 req/min
- **Authenticated operations**: 20-50 req/min  
- **Sensitive operations**: 5-10 req/min
- **High-frequency operations**: 10-30 req/min

### Step 5: Test Migration
1. **Test authentication flows**: Ensure auth still works
2. **Test rate limiting**: Verify limits are appropriate
3. **Test CORS**: Check frontend can still access APIs
4. **Test public access**: Ensure public endpoints remain accessible

## 🚨 Security Levels Guide

### Level 1: Public Read
```typescript
withPublicReadApi(req, res, {
  rateLimit: { maxRequests: 100, windowMs: 60000 }
})
```
**Use for**: Listing petitions, podcast search, public profiles

### Level 2: Authenticated
```typescript
withAuthenticatedApi(req, res, {
  rateLimit: { maxRequests: 30, windowMs: 60000 }
})
```
**Use for**: Creating content, updating profiles, basic operations

### Level 3: High Security
```typescript
withHighSecurityApi(req, res, {
  rateLimit: { maxRequests: 10, windowMs: 60000 }
})
```
**Use for**: User signatures, financial data, sensitive operations

### Level 4: Custom Security
```typescript
withApiSecurity(req, res, {
  requireAuth: true,
  validateOrigin: true,
  blockBots: true,
  rateLimit: { maxRequests: 5, windowMs: 60000 }
})
```
**Use for**: Special cases requiring custom configuration

## 🛠️ Common Configurations

### E-commerce/Financial Operations
```typescript
const securityCheck = await withHighSecurityApi(req, res, {
  allowedMethods: ["POST", "PUT"],
  rateLimit: { maxRequests: 3, windowMs: 60000 }, // Very strict
});
```

### Content Management
```typescript
const securityCheck = await withAuthenticatedApi(req, res, {
  allowedMethods: ["GET", "POST", "PUT", "DELETE"],
  rateLimit: { maxRequests: 25, windowMs: 60000 },
});
```

### Public APIs
```typescript
const securityCheck = await withPublicReadApi(req, res, {
  allowedMethods: ["GET"],
  rateLimit: { maxRequests: 200, windowMs: 60000 },
});
```

## 🔍 Monitoring & Debugging

The security middleware logs security violations:
```typescript
// Check logs for these patterns:
// - "Origin validation failed"
// - "Bot detected"  
// - "Rate limit exceeded"
// - "Authentication failed"
```

Add monitoring for failed security checks:
```typescript
// In your monitoring system, track:
// - 403 responses (security violations)
// - 429 responses (rate limiting)
// - 401 responses (authentication failures)
```

## 🎯 Next Steps

1. **Start with high-priority endpoints** (auth, signatures, financial)
2. **Migrate in batches** to test thoroughly
3. **Monitor logs** for security violations
4. **Adjust rate limits** based on real usage
5. **Consider adding** endpoint-specific security rules

This unified approach will give you consistent, robust protection across your entire API surface! 

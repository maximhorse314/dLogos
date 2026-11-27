# Podcast Counts Background Loading Feature

## Overview

This feature implements background loading of `nominations_count` and `votes_count` for podcast search results. Initially, search results show counts as 0, then update to the correct values once the data is loaded.

## Implementation Details

### 1. Database Function

**File:** `supabase/migrations/20251003000000_add_get_podcast_counts_function.sql`

Created a new database function `get_podcast_counts` that efficiently retrieves nomination and vote counts for multiple podcasts in a single query.

**Usage:**
```sql
SELECT * FROM get_podcast_counts(ARRAY['podcast-uuid-1', 'podcast-uuid-2']);
```

**Returns:**
```json
[
  {
    "podcast_id": "uuid",
    "nominations_count": 10,
    "votes_count": 45
  }
]
```

### 2. API Endpoint

**File:** `pages/api/v2/podcasts/counts.ts`

Created a new POST endpoint that calls the database function to fetch counts for multiple podcasts.

**Endpoint:** `POST /api/v2/podcasts/counts`

**Request Body:**
```json
{
  "podcast_ids": ["uuid1", "uuid2", ...]
}
```

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "podcast_id": "uuid1",
      "nominations_count": 10,
      "votes_count": 45
    }
  ]
}
```

**Features:**
- Validates up to 100 podcast IDs per request
- Rate limited: 20 requests per minute
- Public API with security checks

### 3. Helper Function

**File:** `lib/load-podcasts.ts`

Added `enrichPodcastsWithCounts` function that:
1. Takes an array of podcasts
2. Calls the counts API
3. Returns enriched podcasts with updated counts

**Usage:**
```typescript
import { enrichPodcastsWithCounts } from "@/lib/load-podcasts";

const enriched = await enrichPodcastsWithCounts(podcasts);
```

### 4. UI Integration

**File:** `components/PodcastSearchModal.tsx`

Updated the search dropdown to:
1. Display search results immediately with counts as 0
2. Call `enrichPodcastsWithCounts` in the background
3. Update the UI when enriched data is available

**User Experience:**
- Search results appear instantly
- Counts animate from 0 to the actual values
- No blocking or loading states for the counts

### 5. Utils Update

**File:** `utils/utils.ts`

Updated `transformDbToPodcast` function to properly handle `nominations_count` and `votes_count` fields when present in the database response.

## Deployment Steps

1. **Apply Database Migration:**
   ```bash
   npx supabase db push
   ```
   Or apply the migration through your Supabase dashboard.

2. **Verify the Function:**
   ```sql
   SELECT * FROM get_podcast_counts(ARRAY['<test-podcast-uuid>']);
   ```

3. **Test the API Endpoint:**
   ```bash
   curl -X POST https://your-domain.com/api/v2/podcasts/counts \
     -H "Content-Type: application/json" \
     -d '{"podcast_ids": ["<test-podcast-uuid>"]}'
   ```

4. **Test the Search UI:**
   - Open the app
   - Click on the search bar in the navbar
   - Type a search term
   - Watch the counts update from 0 to actual values

## Performance Considerations

- The counts API is cached and rate-limited
- Database function uses efficient JOINs with proper indexing
- Maximum 100 podcasts per API request
- Non-blocking background loading ensures fast search UX

## Error Handling

- If the counts API fails, podcasts remain with counts as 0
- Errors are logged to console for debugging
- No user-facing errors for counts loading failures
- Search functionality continues to work even if counts fail

## Future Enhancements

1. Add caching to reduce API calls for the same podcast IDs
2. Implement incremental loading for large result sets
3. Add loading indicators for individual podcast counts
4. Consider WebSocket updates for real-time count changes


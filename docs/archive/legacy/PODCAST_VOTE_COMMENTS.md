# Podcast Vote Comments API

This document describes the API endpoint for adding and updating comments on podcast nomination votes.

## Overview

Users can now add comments when voting for podcast nominations, similar to how they can add comments when signing petitions. This feature enhances user engagement by allowing them to explain why they support a particular guest nomination.

## Database Changes

### Migration: `20251105174621_merge.sql`

- **Schema Change**: Merged `podcast_nomination` and `podcast_nomination_votes` tables
- The `podcast_nomination_votes` table now contains both nomination and vote data
- Removed `nomination_id` column, added `podcast_id`, `x_handle`, and `image_url` columns
- Each row represents a vote for a specific guest (x_handle) to appear on a podcast
- The `comment` field is now a direct column in the merged table

### Previous Migrations

- `20250127000000_add_comment_to_podcast_nomination_votes.sql`: Added comment column
- `20250127000001_update_podcast_functions_with_comments.sql`: Updated functions for comment support

## API Endpoint

### Update Vote Comment

```
PUT /api/v2/podcast-nomination/[nominationId]/votes
```

**Note**: With the schema change merging nominations and votes, the endpoint structure may be updated to reflect the new data model. The endpoint may change to use `podcast_id` and `x_handle` instead of `nominationId`.

**Authentication**: Required (shallow or deep login)

**Request Body**:
```json
{
  "comment": "I think this guest would bring incredible insights about AI and the future of technology. Their experience leading major tech companies would provide valuable perspectives."
}
```

**Response** (200 OK):
```json
{
  "success": true,
  "error": null,
  "data": {
    "id": "vote-uuid-123",
    "nomination_id": "nomination-uuid-456",
    "voter_id": "user-uuid-789",
    "comment": "I think this guest would bring incredible insights about AI and the future of technology. Their experience leading major tech companies would provide valuable perspectives.",
    "created_at": "2024-01-27T10:30:00Z",
    "updated_at": "2024-01-27T10:35:00Z"
  }
}
```

**Validation**:
- User must be authenticated
- User must have already voted for the nomination
- Comment is optional and can be up to 1000 characters
- Comment is trimmed of leading/trailing whitespace

**Error Responses**:
- `401 Unauthorized`: User not authenticated
- `404 Not Found`: Nomination not found or user hasn't voted
- `400 Bad Request`: Invalid comment (too long, etc.)
- `500 Internal Server Error`: Database or server error

## Frontend Integration

The frontend component `PodcastNominationCommentModal` handles the user interface for adding comments after voting. The flow is:

1. User votes for a nomination
2. Comment modal appears (similar to petition comment flow)
3. User can add a comment or skip
4. Comment is saved via PUT request to the votes endpoint
5. Share modal appears for social sharing

## Usage Example

```typescript
// Add comment to existing vote
const response = await fetch(`/api/v2/podcast-nomination/${nominationId}/votes`, {
  method: "PUT",
  headers: {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${accessToken}`
  },
  body: JSON.stringify({
    comment: "This guest would be amazing! Their insights on entrepreneurship are unmatched."
  })
});

const result = await response.json();
if (result.success) {
  console.log("Comment added successfully:", result.data);
}
```

## Related Files

- `pages/api/v2/podcast-nomination/[id]/votes.ts` - API endpoint implementation
- `schemas/podcast.ts` - Validation schema (`UpdateVoteCommentSchema`)
- `interfaces/podcast.ts` - TypeScript interface (`PodcastNominationVote`)
- `components/podcast/PodcastNominationCommentModal.tsx` - Frontend modal component
- `supabase/migrations/` - Database migrations

## Notes

- Comments are optional and can be empty/null
- Users can update their comment multiple times
- Comments are displayed in the nomination details and can be featured
- Similar pattern to petition signature comments for consistency

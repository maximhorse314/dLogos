# Enhanced SWR Architecture for Podcast Interactions

> **Legacy.** These SWR hooks serve only code outside `app/` (CLAUDE.md §3 rule 8); the
> `/api/v2/podcast-nomination-votes/*` routes below are retired (`legacy/pages-router/api/`). Votes
> now go through `services/votes` and its Server Actions.

This document explains the enhanced SWR-based architecture for handling podcast interactions (favorites, votes, nominations) with optimistic updates and centralized cache management.

## Overview

The enhanced architecture provides:
- ✅ **Immediate UI feedback** through optimistic updates
- ✅ **Single source of truth** via SWR cache
- ✅ **Automatic synchronization** across components
- ✅ **Error handling** with automatic rollback
- ✅ **Flexible querying** with comprehensive filter options
- ✅ **Better performance** - smarter caching and data fetching

## Key Components

### 1. Podcast Nomination Hooks

The podcast nomination system consists of three specialized hooks:

#### `usePodcastNominations(options)` - Fetch Grouped Nominations

Retrieves nominations with flexible grouping and filtering options.

**API Endpoint**: `/api/v2/podcast-nomination-votes/nominations`

```typescript
const { nominations, isLoading, error, mutate } = usePodcastNominations({
  // Filters
  podcastId: "podcast-uuid",
  xHandle: "@username",
  voterId: "voter-uuid",
  checkVoter: true, // Filter by current user
  
  // Grouping (default: true in API)
  groupByPodcast: true,
  groupByXHandle: true,
  groupByVoter: false,
  
  // Pagination
  pageNominations: 1,
  limitNominations: 20,
  pageVotes: 1,
  limitVotes: 5,
  
  // Include options
  includePodcast: true,
  includeNominee: true,
  includeVotes: true,
  includeVotesPodcast: false,
  includeVotesNominee: true,
  includeVotesVoter: true,
});
```

**Returns**: 
- `nominations` - Array of nomination objects
- `isLoading` - Loading state
- `error` - Error object if fetch failed
- `mutate` - Function to revalidate data

**Default Values**:
```typescript
{
  podcastId: undefined,
  xHandle: undefined,
  voterId: undefined,
  checkVoter: false,
  groupByPodcast: true,      // API default
  groupByXHandle: true,      // API default
  groupByVoter: true,        // API default
  pageNominations: undefined,
  limitNominations: undefined,
  pageVotes: undefined,
  limitVotes: undefined,
  includePodcast: false,
  includeNominee: false,
  includeVotes: false,
  includeVotesPodcast: false,
  includeVotesNominee: false,
  includeVotesVoter: false,
}
```

**Common Use Cases**:

**Use Case 1: Get Top 5 Nominations for a Specific Podcast**
```typescript
// Show top 5 nominated guests for The Joe Rogan Experience
const { nominations, isLoading } = usePodcastNominations({
  podcastId: "23bc333e-295a-48d9-b873-0e3d5e882f95",
  limitNominations: 5,
  groupByVoter: false,      // Don't group by voter (show aggregated nominations)
  includeNominee: true,     // Get nominee profile details
  includeVotes: false,      // Don't need individual votes, just the count
});

// Returns: Array of 5 nominations, each representing a unique X handle
// [
//   { x_handle: "@sama", vote_count: 150, nominee: { name: "Sam Altman", ... } },
//   { x_handle: "@elonmusk", vote_count: 142, nominee: { ... } },
//   { x_handle: "@naval", vote_count: 98, ... },
//   ...
// ]
```

**Use Case 2: Get Top 5 Podcasts Where a Guest is Nominated**
```typescript
// Show which podcasts Sam Altman is most nominated for
const { nominations, isLoading } = usePodcastNominations({
  xHandle: "@sama",
  limitNominations: 5,
  groupByVoter: false,      // Don't group by voter
  includePodcast: true,     // Get full podcast details
  includeVotes: false,      // Don't need individual votes
});

// Returns: Array of 5 podcasts where @sama is nominated
// [
//   { podcast_id: "uuid-1", vote_count: 75, podcast: { name: "Joe Rogan Experience", ... } },
//   { podcast_id: "uuid-2", vote_count: 68, podcast: { name: "Lex Fridman Podcast", ... } },
//   { podcast_id: "uuid-3", vote_count: 54, podcast: { name: "All-In Podcast", ... } },
//   ...
// ]
```

**Use Case 3: Get Recent Nominations with Voter Details**
```typescript
// Show recent nominations for a podcast with who nominated them
const { nominations, isLoading } = usePodcastNominations({
  podcastId: "23bc333e-295a-48d9-b873-0e3d5e882f95",
  limitVotes: 3,            // Show top 3 voters for each nomination
  groupByVoter: false,      // Don't group by individual voters
  includeNominee: true,     // Get nominee details
  includeVotes: true,       // Include vote details
  includeVotesVoter: true,  // Get voter profiles
});

// Returns: Array of nominations with nested votes
// [
//   { 
//     x_handle: "@sama", 
//     vote_count: 150,
//     nominee: { name: "Sam Altman", ... },
//     votes: [
//       { voter: { name: "John Smith", image_url: "...", ... }, comment: "Great choice!" },
//       { voter: { name: "Jane Doe", ... }, comment: "Would love to hear this" },
//       { voter: { name: "Bob Wilson", ... }, comment: null },
//     ]
//   },
//   ...
// ]
```

**Use Case 4: Get All Nominations by a Specific User**
```typescript
// Show all nominations made by the current user across all podcasts
const { nominations, isLoading } = usePodcastNominations({
  checkVoter: true,         // Filter by current logged-in user
  groupByVoter: false,      // Don't need voter grouping (only one voter)
  includePodcast: true,     // Get podcast details
  includeNominee: true,     // Get nominee details
  includeVotesVoter: false,
});

// Returns: Array of user's nominations grouped by podcast and nominee
// [
//   { 
//     podcast_id: "uuid-1", 
//     x_handle: "@sama",
//     podcast: { name: "Joe Rogan Experience", ... },
//     nominee: { name: "Sam Altman", ... },
//     vote_count: 1,
//     created_at: "2025-01-15T..."
//   },
//   { 
//     podcast_id: "uuid-2", 
//     x_handle: "@naval",
//     podcast: { name: "Lex Fridman Podcast", ... },
//     nominee: { name: "Naval Ravikant", ... },
//     vote_count: 1,
//     created_at: "2025-01-14T..."
//   },
//   ...
// ]
```

**Use Case 5: Get Detailed Vote Feed for a Specific Nomination**
```typescript
// Show all votes for Sam Altman on Joe Rogan Experience with pagination
const { nominations, isLoading } = usePodcastNominations({
  podcastId: "23bc333e-295a-48d9-b873-0e3d5e882f95",
  xHandle: "@sama",
  pageVotes: 1,             // First page of votes
  limitVotes: 20,           // 20 votes per page
  includeVotes: true,       // Must include votes array
  includeVotesVoter: true,  // Get voter profiles
});

// Returns: Single nomination with paginated votes
// [
//   {
//     podcast_id: "23bc333e-295a-48d9-b873-0e3d5e882f95",
//     x_handle: "@sama",
//     vote_count: 150,
//     votes: [
//       { 
//         voter_id: "user-1", 
//         voter: { name: "John Smith", image_url: "...", x_handle: "@johnsmith" },
//         comment: "Would be an amazing conversation!",
//         created_at: "2025-01-15T10:30:00Z"
//       },
//       { 
//         voter_id: "user-2", 
//         voter: { name: "Jane Doe", ... },
//         comment: "Please make this happen 🙏",
//         created_at: "2025-01-15T09:45:00Z"
//       },
//       // ... 18 more votes
//     ]
//   }
// ]
```

**Parameter Combinations Quick Reference**:

| Use Case | podcastId | xHandle | checkVoter | limitNominations | limitVotes | includeVotes | includeNominee | includePodcast | includeVotesVoter |
|----------|-----------|---------|------------|------------------|------------|--------------|----------------|----------------|-------------------|
| 1. Top nominees for podcast | ✓ | ✗ | ✗ | 5 | ✗ | ✗ | ✓ | ✗ | ✗ |
| 2. Top podcasts for guest | ✗ | ✓ | ✗ | 5 | ✗ | ✗ | ✗ | ✓ | ✗ |
| 3. Recent activity feed | ✓ | ✗ | ✗ | ✗ | 3 | ✓ | ✓ | ✗ | ✓ |
| 4. User's nominations | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✓ | ✓ | ✗ |
| 5. Detailed vote thread | ✓ | ✓ | ✗ | ✗ | 20 | ✓ | ✗ | ✗ | ✓ |

**Note**: All use cases set `groupByVoter: false`. Other groupBy parameters (`groupByPodcast`, `groupByXHandle`) use API defaults (true) and are automatically optimized based on filters.

#### `usePodcastNominationVotes(options)` - Manage Individual Votes

Handles voting actions (create, update, delete) with optimistic updates.

**API Endpoints**: 
- Read: `/api/v2/podcast-nomination-votes/votes`
- Mutations: `/api/v2/podcasts/${podcastId}/nomination-votes`

```typescript
const { 
  hasVoted, 
  isLoading, 
  votes, 
  mutate,
  createVote, 
  updateVote, 
  toggleVote 
} = usePodcastNominationVotes({
  // Filters
  podcastId: "podcast-uuid", // Required for mutations
  xHandle: "@username", // Required to identify nominee
  voterId: "voter-uuid",
  checkVoter: true, // Check if current user has voted
  
  // Pagination
  page: 1,
  limit: 20,
  
  // Include options
  includePodcast: true,
  includeNominee: true,
  includeVoter: true,
  
  // Initial data (e.g., from SSR)
  fallbackVotes: [],
  
  // Callbacks
  onVoteSuccess: (vote) => console.log("Vote created:", vote),
  onUnvoteSuccess: () => console.log("Vote removed"),
  onVoteChange: (isVoted, vote) => console.log("Vote state:", isVoted),
});

// Usage
await createVote("Great nomination!"); // Create vote with comment
await updateVote("Updated comment"); // Update existing vote comment
await toggleVote("Optional comment"); // Toggle vote on/off
```

**Returns**: 
- `hasVoted` - Boolean indicating if current user has voted
- `isLoading` - Loading/mutation state
- `votes` - Array of vote objects
- `mutate` - Function to revalidate data
- `createVote(comment?)` - Create new vote
- `updateVote(comment?)` - Update existing vote comment
- `toggleVote(comment?)` - Toggle vote (add or remove)

**Default Values**:
```typescript
{
  podcastId: undefined,      // Required for mutations
  xHandle: undefined,        // Required for mutations
  voterId: undefined,
  checkVoter: false,
  page: undefined,
  limit: undefined,
  includePodcast: false,
  includeNominee: false,
  includeVoter: false,
  fallbackVotes: undefined,
  onVoteSuccess: undefined,
  onUnvoteSuccess: undefined,
  onVoteChange: undefined,
}
```

**Common Use Cases**:

**Use Case 1: Simple Vote Toggle Button**
```typescript
// Basic voting without comments
const { hasVoted, isLoading, toggleVote } = usePodcastNominationVotes({
  podcastId: "23bc333e-295a-48d9-b873-0e3d5e882f95",
  xHandle: "@sama",
  checkVoter: true,  // Check if current user has voted
});

// Usage in component
<Button onClick={() => toggleVote()} disabled={isLoading}>
  {hasVoted ? "✓ Voted" : "Vote"}
</Button>
```

**Use Case 2: Vote with Comment Support**
```typescript
// Allow users to add/update comments with their vote
const { hasVoted, isLoading, createVote, updateVote } = usePodcastNominationVotes({
  podcastId: "23bc333e-295a-48d9-b873-0e3d5e882f95",
  xHandle: "@sama",
  checkVoter: true,
  onVoteSuccess: (vote) => {
    console.log("Vote created:", vote);
    toast({ title: "Thanks for voting!" });
  },
});

// Usage
const handleVoteWithComment = async (comment: string) => {
  if (hasVoted) {
    await updateVote(comment);  // Update existing vote's comment
  } else {
    await createVote(comment);  // Create new vote with comment
  }
};
```

**Use Case 3: Display All Votes for a Nomination**
```typescript
// Show who has voted for a specific nomination
const { votes, isLoading } = usePodcastNominationVotes({
  podcastId: "23bc333e-295a-48d9-b873-0e3d5e882f95",
  xHandle: "@sama",
  page: 1,
  limit: 20,
  includeVoter: true,  // Get voter profile details
});

// Returns votes array with voter details:
// [
//   { 
//     voter_id: "uuid-1", 
//     voter: { name: "John Smith", image_url: "...", x_handle: "@john" },
//     comment: "Great choice!",
//     created_at: "2025-01-15T..."
//   },
//   ...
// ]
```

**Use Case 4: Check Specific User's Vote Status**
```typescript
// Check if a specific user (not current user) has voted
const { hasVoted, votes } = usePodcastNominationVotes({
  podcastId: "23bc333e-295a-48d9-b873-0e3d5e882f95",
  xHandle: "@sama",
  voterId: "specific-user-uuid",
  checkVoter: true,  // Check the specified voterId
});

// Use for displaying "User X has voted for this" indicators
```

**Use Case 5: Vote with Cache Coordination**
```typescript
// Coordinate vote with other data fetching hooks
const { mutate: mutateCount } = usePodcastNominationVotesCount({
  podcast_id: podcastId,
  x_handle: xHandle,
});

const { hasVoted, toggleVote } = usePodcastNominationVotes({
  podcastId,
  xHandle,
  checkVoter: true,
  onVoteChange: (isVoted, vote) => {
    // Refresh count after vote changes
    mutateCount();
    // Update other related caches
    console.log("Vote state changed:", isVoted);
  },
});
```

#### `usePodcastNominationVotesCount(options)` - Get Vote Counts

Efficiently fetches vote counts with distinct counting options.

**API Endpoint**: `/api/v2/podcast-nomination-votes/count`

```typescript
const { count, isLoading, error, mutate } = usePodcastNominationVotesCount({
  // Filters
  podcast_id: "podcast-uuid",
  x_handle: "@username",
  voter_id: "voter-uuid",
  
  // Distinct counting (default: true)
  distinct_podcast: true,
  distinct_x_handle: true,
  distinct_voter: true,
  
  // Fallback for SSR/initial state
  fallbackVotesCount: 0,
});
```

**Returns**:
- `count` - Vote count number
- `isLoading` - Loading state
- `error` - Error object if fetch failed
- `mutate` - Function to revalidate count

**Default Values**:
```typescript
{
  podcast_id: undefined,
  x_handle: undefined,
  voter_id: undefined,
  distinct_podcast: true,    // Count distinct podcasts
  distinct_x_handle: true,   // Count distinct X handles
  distinct_voter: true,      // Count distinct voters
  fallbackVotesCount: 0,     // Initial count while loading
}
```

**Common Use Cases**:

**Use Case 1: Count Total Votes for a Nomination**
```typescript
// Display how many people voted for @sama on Joe Rogan Experience
const { count, isLoading } = usePodcastNominationVotesCount({
  podcast_id: "23bc333e-295a-48d9-b873-0e3d5e882f95",
  x_handle: "@sama",
  distinct_voter: true,      // Count unique voters (default)
  distinct_podcast: false,   // We're filtering by podcast already
  distinct_x_handle: false,  // We're filtering by handle already
});

// Returns: { count: 150 } - 150 unique voters
// Display: "150 votes"
```

**Use Case 2: Count Total Nominations Across All Podcasts**
```typescript
// Display how many podcasts @sama has been nominated for
const { count } = usePodcastNominationVotesCount({
  x_handle: "@sama",
  distinct_podcast: true,    // Count unique podcasts
  distinct_voter: false,     // Don't need unique voters
  distinct_x_handle: false,  // We have one handle
});

// Returns: { count: 12 } - nominated on 12 different podcasts
// Display: "Nominated on 12 podcasts"
```

**Use Case 3: Count User's Total Nominations**
```typescript
// Display how many nominations the current user has made
const { userInfo } = useAuthState();
const { count } = usePodcastNominationVotesCount({
  voter_id: userInfo?.id,
  distinct_podcast: true,    // Count across different podcasts
  distinct_x_handle: true,   // Count different nominees
  distinct_voter: false,     // We have one voter
});

// Returns: { count: 8 } - user nominated 8 different people across podcasts
// Display: "You've made 8 nominations"
```

**Use Case 4: Count Total Unique Nominees for a Podcast**
```typescript
// Display how many different people have been nominated for a podcast
const { count } = usePodcastNominationVotesCount({
  podcast_id: "23bc333e-295a-48d9-b873-0e3d5e882f95",
  distinct_x_handle: true,   // Count unique nominees
  distinct_podcast: false,   // We have one podcast
  distinct_voter: false,     // Don't need voter count
});

// Returns: { count: 47 } - 47 different people nominated
// Display: "47 guests nominated"
```

**Use Case 5: Count Total Votes Across All Nominations**
```typescript
// Display total engagement (all votes ever cast)
const { count } = usePodcastNominationVotesCount({
  distinct_podcast: false,   // Count all votes
  distinct_x_handle: false,  // Don't dedupe by handle
  distinct_voter: false,     // Don't dedupe by voter
});

// Returns: { count: 3542 } - total number of vote records
// Display: "3,542 total votes cast"
```

**Distinct Flags Explanation**:

| Scenario | distinct_podcast | distinct_x_handle | distinct_voter | Result |
|----------|------------------|-------------------|----------------|--------|
| Votes for a nomination | false | false | true | Count unique voters |
| Podcasts a guest is on | true | false | false | Count unique podcasts |
| Different nominees | false | true | false | Count unique guests |
| User's nominations | true | true | false | Count user's unique nominations |
| Total engagement | false | false | false | Count all vote records |

**Performance Note**: The count endpoint is optimized for fast aggregation queries without fetching full data. Use this instead of fetching votes and counting in JavaScript.

### 2. Podcast Favorites Hook

#### `usePodcastFavorite(podcastId: string)`

```typescript
const { isFavorited, isLoading, toggleFavorite } = usePodcastFavorite(podcastId);
// All cache updates happen automatically!
```

## API Architecture

### Nominations System
- **API**: `/api/v2/podcast-nomination-votes/nominations`
- **Strategy**: Flexible grouping (by podcast, x_handle, voter) with nested pagination
- **Benefits**: Single endpoint for various nomination views, efficient data aggregation

### Voting System  
- **Read API**: `/api/v2/podcast-nomination-votes/votes`
- **Write API**: `/api/v2/podcasts/${podcastId}/nomination-votes`
- **Strategy**: Separate read/write endpoints with query parameter identification
- **Benefits**: Fine-grained vote management, support for comments, optimistic updates

### Count System
- **API**: `/api/v2/podcast-nomination-votes/count`
- **Strategy**: Efficient aggregation queries with distinct counting
- **Benefits**: Fast count queries without fetching full data, flexible aggregation

### Favorites System
- **API**: `/api/v2/podcast-favorites/${userId}`
- **Strategy**: Fetch all favorites, check if specific podcast exists
- **Benefits**: Single API call provides data for favorites list and individual checks

## Migration Guide

### Voting System Updates

The voting system now uses a comprehensive options-based API with three specialized hooks.

**Before (Old usePodcastNominationVote):**
```tsx
function VoteButton({ nominationId, updateVoteCount }) {
  const { hasVoted, toggleVote } = usePodcastNominationVote(
    nominationId,
    updateVoteCount // Manual callback
  );
  
  return (
    <Button onClick={toggleVote}>
      {hasVoted ? "✓ Voted" : "Vote"}
    </Button>
  );
}
```

**After (New usePodcastNominationVotes):**
```tsx
function VoteButton({ podcastId, xHandle }) {
  const { 
    hasVoted, 
    isLoading, 
    toggleVote 
  } = usePodcastNominationVotes({
    podcastId,
    xHandle, // Identifies the nominee
    checkVoter: true, // Check current user's vote status
  });
  
  return (
    <Button onClick={() => toggleVote("Great choice!")} disabled={isLoading}>
      {hasVoted ? "✓ Voted" : "Vote"}
    </Button>
  );
}
```

### Fetching Nominations with Vote Data

**Before (Manual fetching and state management):**
```tsx
function PodcastNominations({ podcastId }) {
  const [nominations, setNominations] = useState([]);
  const [loading, setLoading] = useState(true);
  
  useEffect(() => {
    fetch(`/api/v2/podcasts/${podcastId}/nominations`)
      .then(res => res.json())
      .then(data => {
        setNominations(data.nominations);
        setLoading(false);
      });
  }, [podcastId]);
  
  return nominations.map(nom => (
    <NominationCard key={nom.id} nomination={nom} />
  ));
}
```

**After (Using usePodcastNominations):**
```tsx
function PodcastNominations({ podcastId }) {
  const { 
    nominations, 
    isLoading 
  } = usePodcastNominations({
    podcastId,
    groupByXHandle: true,
    limitVotes: 5, // Get top 5 votes per nomination
    includeVotes: true,
    includeNominee: true,
  });
  
  if (isLoading) return <Spinner />;
  
  return nominations.map(nom => (
    <NominationCard key={nom.x_handle} nomination={nom} />
  ));
}
```

### Displaying Vote Counts

**Before (Manual counting or prop drilling):**
```tsx
function NominationCard({ nomination, voteCount }) {
  return (
    <div>
      <h3>{nomination.name}</h3>
      <span>{voteCount} votes</span>
    </div>
  );
}
```

**After (Using usePodcastNominationVotesCount):**
```tsx
function NominationCard({ podcastId, xHandle, nomination }) {
  const { count } = usePodcastNominationVotesCount({
    podcast_id: podcastId,
    x_handle: xHandle,
    distinct_voter: true, // Count unique voters
  });
  
  return (
    <div>
      <h3>{nomination.name}</h3>
      <span>{count} votes</span>
    </div>
  );
}
```

### Complete Example: Interactive Nomination Card

```tsx
function InteractiveNominationCard({ podcastId, xHandle, nominee }) {
  // Get vote count
  const { count, mutate: mutateCount } = usePodcastNominationVotesCount({
    podcast_id: podcastId,
    x_handle: xHandle,
    distinct_voter: true,
  });
  
  // Handle voting
  const { hasVoted, toggleVote, isLoading } = usePodcastNominationVotes({
    podcastId,
    xHandle,
    checkVoter: true,
    onVoteChange: () => {
      // Refresh count after vote changes
      mutateCount();
    },
  });
  
  return (
    <Card>
      <CardHeader>
        <CardTitle>{nominee.name}</CardTitle>
        <CardDescription>@{xHandle}</CardDescription>
      </CardHeader>
      <CardContent>
        <p>{count} votes</p>
      </CardContent>
      <CardFooter>
        <Button 
          onClick={() => toggleVote()} 
          disabled={isLoading}
          variant={hasVoted ? "default" : "outline"}
        >
          {hasVoted ? "✓ Voted" : "Vote"}
        </Button>
      </CardFooter>
    </Card>
  );
}
```

## Architecture Benefits

### Before: Manual State Management
- 🔴 Props drilling for callbacks
- 🔴 Manual cache synchronization
- 🔴 Race conditions possible
- 🔴 Complex error handling
- 🔴 State drift between components
- 🔴 Duplicate vote count tracking
- 🔴 Multiple fetch endpoints for related data

### After: Enhanced SWR Architecture
- ✅ Options-based API with comprehensive filters
- ✅ Automatic cache management with SWR
- ✅ Optimistic updates with automatic rollback
- ✅ Built-in error handling and retry logic
- ✅ Single source of truth per data concern
- ✅ Real-time updates via SWR revalidation
- ✅ Flexible data fetching with include options
- ✅ Efficient pagination for large datasets
- ✅ Callback support for custom integration

## Data Flow

### Nominations Fetching Flow
1. Component calls `usePodcastNominations()` with filter/grouping options
2. SWR checks cache for matching key
3. If cached and fresh, returns immediately
4. Otherwise, fetches from `/api/v2/podcast-nomination-votes/nominations`
5. Data includes aggregated nominations with optional nested votes
6. Cache is updated with dedupe interval (60s)
7. Components consuming same key automatically sync

### Voting Flow
1. User clicks vote button in component
2. `usePodcastNominationVotes.toggleVote()` is called
3. Hook optimistically updates local state (`hasVoted = true`)
4. API mutation is sent to `/api/v2/podcasts/${podcastId}/nomination-votes`
5. On success:
   - Toast notification shown
   - SWR cache mutated to reflect new vote
   - `onVoteSuccess` callback fires
   - Related caches (counts, nominations) can be invalidated
6. On error:
   - Specific error toast shown
   - State reverts to previous value
   - PostHog event captured for debugging

### Vote Count Flow
1. Component calls `usePodcastNominationVotesCount()` with filters
2. SWR checks cache for matching key
3. If cached and fresh (30s), returns immediately
4. Otherwise, fetches count from `/api/v2/podcast-nomination-votes/count`
5. Supports distinct counting (podcasts, x_handles, voters)
6. Cache automatically updates on mutations via `mutate()`

### Favorites Flow
1. User clicks favorite button
2. `usePodcastFavorite` updates favorites list cache optimistically
3. API call is made in background
4. All related caches (podcasts list, follower counts) update automatically
5. On error, all changes are reverted

## Key Design Decisions

### Unified Query Parameters
All hooks use consistent naming and query parameter structures:
- Filter parameters: `podcast_id`, `x_handle`, `voter_id`, `checkVoter`
- Pagination: `page`, `limit` (or `pageNominations`/`limitNominations`)
- Include flags: `includePodcast`, `includeNominee`, `includeVoter`
- Grouping: `groupByPodcast`, `groupByXHandle`, `groupByVoter`

### Separate Read/Write Endpoints
- **Read**: `/api/v2/podcast-nomination-votes/votes` - Filtered vote queries
- **Write**: `/api/v2/podcasts/${podcastId}/nomination-votes` - Mutations
- **Benefit**: Clear separation, query params for reads, body params for writes

### Vote Identification via X Handle
- Votes are identified by `(podcast_id, x_handle, voter_id)` tuple
- `x_handle` is passed as query parameter for PUT/DELETE operations
- Enables voting on any X handle without pre-existing nomination records

### Flexible Include System
Each hook supports granular data fetching:
- `includeVotes` - Nest vote arrays in nominations
- `includeVotesPodcast` - Include podcast in each vote
- `includeVotesNominee` - Include nominee profile in each vote
- `includeVotesVoter` - Include voter profile in each vote
- Reduces over-fetching while maintaining flexibility

### Callback Integration Points
Hooks expose callbacks for custom logic:
- `onVoteSuccess(vote)` - After successful vote creation
- `onUnvoteSuccess()` - After successful vote removal
- `onVoteChange(isVoted, vote)` - After any vote state change
- Enables UI updates, analytics tracking, cache coordination

This architecture provides a flexible, performant, and maintainable system for podcast nomination interactions. 

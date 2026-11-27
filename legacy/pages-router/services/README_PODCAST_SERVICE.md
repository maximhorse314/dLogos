# Podcast Service Architecture

This document explains the new podcast service architecture that abstracts multiple podcast data sources and provides a unified interface for podcast operations.

## Overview

The podcast service is designed to work with multiple data providers (Taddy, Podchaser, Apple Podcasts, etc.) and automatically handle fallbacks, caching, and data persistence. It follows a provider pattern where each data source implements a common interface.

## Architecture

```
┌─────────────────────┐
│   API Endpoints     │
│ /api/v2/podcasts    │
└─────────┬───────────┘
          │
┌─────────▼───────────┐
│  PodcastService     │
│   (Singleton)       │
└─────────┬───────────┘
          │
┌─────────▼───────────┐
│    Providers        │
├─────────────────────┤
│ • TaddyProvider     │
│ • PodchaserProvider │
│ • AppleProvider     │
│ • DatabaseProvider  │
└─────────┬───────────┘
          │
┌─────────▼───────────┐
│     Database        │
│   (Supabase)        │
└─────────────────────┘
```

## Usage

### Basic Usage

```typescript
import { podcastService } from "@/services/podcastService";

// Search podcasts
const searchResults = await podcastService.searchPodcasts({
  search: "joe rogan",
  page: 1,
  limit: 20,
  sortBy: "popularity"
});

// Get top podcasts
const topPodcasts = await podcastService.getTopPodcasts({
  page: 1,
  limit: 20,
  sortBy: "popularity"
});

// Get podcast by ID
const podcast = await podcastService.getPodcastById("podcast-uuid");

// Get podcast by slug
const podcast = await podcastService.getPodcastBySlug("the-joe-rogan-experience");

// Get featured podcasts
const featured = await podcastService.getFeaturedPodcasts(10);

// Get episodes
const episodes = await podcastService.getEpisodes({
  podcastId: "podcast-uuid",
  page: 1,
  limit: 20
});
```

### Provider Status

```typescript
// Check which providers are available
const status = podcastService.getProviderStatus();
console.log(status);
// {
//   "taddy": true,
//   "podchaser": false,
//   "apple": true,
//   "database": true
// }
```

## Providers

### 1. Taddy API Provider

**Status**: ✅ Fully Implemented

**Features**:
- Search podcasts
- Get top charts
- Fetch episodes
- High-quality metadata

**Configuration**:
```env
TADDY_USER_ID=your_user_id
TADDY_API_KEY=your_api_key
```

### 2. Podchaser API Provider

**Status**: 🚧 Template Implemented (needs API key and testing)

**Features**:
- Search podcasts
- Get top podcasts by category
- Fetch detailed podcast information
- Episode listings

**Configuration**:
```env
PODCHASER_API_KEY=your_api_key
```

### 3. Apple Podcasts Provider

**Status**: 🚧 Basic Implementation (read-only, no API key required)

**Features**:
- Search podcasts via iTunes Search API
- Get podcast details
- Fetch episodes

**Configuration**:
No configuration required (uses public iTunes Search API)

### 4. Database Provider

**Status**: ✅ Fully Implemented

**Features**:
- Local search using trigram similarity
- Featured podcasts
- Cached data retrieval
- Engagement metrics

## Data Flow

### Hybrid Search Strategy

1. **Database First**: Always check local database for existing data
2. **External Fallback**: If insufficient results, query external providers
3. **Data Persistence**: Save external results to database for future use
4. **Enrichment**: Add local engagement data (nominations, votes, followers)

### Search Flow

```mermaid
graph TD
    A[Search Request] --> B[Database Search]
    B --> C{Sufficient Results?}
    C -->|Yes| D[Return Database Results]
    C -->|No| E[Try External Providers]
    E --> F[Taddy API]
    F --> G{Success?}
    G -->|Yes| H[Save to Database]
    G -->|No| I[Try Next Provider]
    I --> J[Podchaser API]
    H --> K[Return Enriched Results]
    J --> L{Success?}
    L -->|Yes| H
    L -->|No| M[Return Limited Results]
```

## Adding New Providers

### Step 1: Create Provider Class

```typescript
// services/providers/newProvider.ts
import { PodcastProvider } from "./podcastProviders";

export class NewPodcastProvider implements PodcastProvider {
  name = "newprovider";
  
  isAvailable(): boolean {
    return !!process.env.NEW_PROVIDER_API_KEY;
  }

  async searchPodcasts(params: PodcastSearchParams): Promise<PodcastSearchResult> {
    // Implement search logic
  }

  async getTopPodcasts(params: Omit<PodcastSearchParams, "search">): Promise<PodcastSearchResult> {
    // Implement top podcasts logic
  }

  async getPodcastById(id: string): Promise<Podcast | null> {
    // Implement podcast details logic
  }

  async getEpisodes(params: EpisodeSearchParams): Promise<PodcastEpisode[]> {
    // Implement episodes logic
  }
}
```

### Step 2: Register Provider

```typescript
// services/podcastService.ts
import { NewPodcastProvider } from "./providers/newProvider";

private constructor() {
  this.databaseProvider = new DatabasePodcastProvider();
  
  // Register providers
  this.providers.set("taddy", new TaddyPodcastProvider());
  this.providers.set("podchaser", new PodchaserPodcastProvider());
  this.providers.set("newprovider", new NewPodcastProvider()); // Add here
  this.providers.set("database", this.databaseProvider);
}
```

### Step 3: Add Environment Variables

```env
NEW_PROVIDER_API_KEY=your_api_key
```

## Data Transformation

Each provider transforms its native data format to our common `Podcast` interface:

```typescript
// Provider-specific data
const taddyPodcast = {
  uuid: "123",
  name: "Podcast Name",
  imageUrl: "https://...",
  // ... other Taddy fields
};

// Transform to common format
const podcast: Podcast = {
  id: taddyPodcast.uuid,
  name: taddyPodcast.name,
  image_url: taddyPodcast.imageUrl,
  // ... other common fields
};
```

## Error Handling

The service implements graceful error handling:

1. **Provider Failures**: If one provider fails, try the next available provider
2. **Partial Results**: Return whatever data is available, even if incomplete
3. **Logging**: Log errors for debugging while continuing operation
4. **Fallback**: Always fall back to database results if external providers fail

## Performance Optimization

### Caching Strategy

1. **Database Caching**: All external results are cached in the database
2. **Episode Caching**: Episodes are fetched on-demand and cached
3. **Enrichment Caching**: Local engagement data is computed efficiently

### Rate Limiting

Each provider can implement its own rate limiting:

```typescript
interface PodcastProviderConfig {
  rate_limit?: {
    requests_per_minute?: number;
    requests_per_hour?: number;
    requests_per_day?: number;
  };
}
```

## Environment Configuration

```env
# Taddy API (Primary provider)
TADDY_USER_ID=your_user_id
TADDY_API_KEY=your_api_key

# Podchaser API (Secondary provider)
PODCHASER_API_KEY=your_api_key

# Database (Supabase)
SUPABASE_URL=your_supabase_url
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
```

## Migration from Direct API Calls

The old API endpoint has been refactored to use the new service:

**Before**:
```typescript
// Direct Taddy API calls
const data = await queryTaddy(searchQuery, variables);
const podcasts = data.search.podcastSeries.map(transformTaddyToDatabase);
```

**After**:
```typescript
// Service abstraction
const result = await podcastService.searchPodcasts({
  search: "joe rogan",
  page: 1,
  limit: 20
});
```

## Benefits

1. **Abstraction**: Clean separation between data sources and business logic
2. **Flexibility**: Easy to add, remove, or modify providers
3. **Reliability**: Automatic fallbacks if providers fail
4. **Performance**: Intelligent caching and data persistence
5. **Maintainability**: Centralized podcast operations
6. **Testing**: Easy to mock providers for testing

## Future Enhancements

1. **Provider Priority**: Configure provider preference order
2. **Load Balancing**: Distribute requests across multiple providers
3. **Real-time Sync**: Keep local data in sync with external sources
4. **Analytics**: Track provider performance and usage
5. **Caching TTL**: Configurable cache expiration per provider 

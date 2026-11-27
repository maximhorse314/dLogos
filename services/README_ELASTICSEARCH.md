# Elasticsearch Service

This document explains the Elasticsearch integration for podcast and profile search functionality.

## Overview

The Elasticsearch service provides advanced search capabilities for:
- **Podcasts**: Fast, relevance-based podcast discovery
- **Speakers**: Intelligent speaker search by name or X handle

Both features offer better performance and more sophisticated search capabilities compared to database-only searching.

## Architecture

```
┌─────────────────────┐
│   API Endpoints     │
│ /api/v2/podcasts    │
└─────────┬───────────┘
          │
┌─────────▼───────────┐
│ Podcast Search Flow │
│    (Hybrid)         │
└─────────┬───────────┘
          │
┌─────────▼───────────┐
│ 1. Elasticsearch    │
│    (Primary)        │
└─────────┬───────────┘
          │ fallback
┌─────────▼───────────┐
│ 2. Database         │
│    (Secondary)      │
└─────────┬───────────┘
          │ fallback
┌─────────▼───────────┐
│ 3. External APIs    │
│    (Tertiary)       │
└─────────────────────┘
```

## Features

### Search Capabilities

- **Multi-field search**: Searches across podcast name, description, author, and categories
- **Relevance scoring**: Advanced scoring with boosted fields
- **Fuzzy matching**: Handles typos and similar spellings
- **Category filtering**: Filter results by podcast categories
- **Multiple sort options**: Popular, recent, alphabetical sorting

### Performance Features

- **Fast search**: Elasticsearch provides sub-second search responses
- **Scalability**: Can handle large podcast catalogs efficiently
- **Caching**: Results are enriched with database engagement data
- **Fallback system**: Graceful degradation when Elasticsearch is unavailable

## Configuration

### Environment Variables

Add these environment variables to your `.env.local` file:

```env
# Elasticsearch Configuration
ELASTICSEARCH_NODE=http://localhost:9200
ELASTICSEARCH_PODCASTS_ALIAS=podcasts_active
ELASTICSEARCH_API_KEY=your_api_key_here
# OR use username/password authentication
ELASTICSEARCH_USERNAME=your_username
ELASTICSEARCH_PASSWORD=your_password
```

#### Variable Descriptions

- `ELASTICSEARCH_NODE`: The URL of your Elasticsearch cluster (required)
- `ELASTICSEARCH_PODCASTS_ALIAS`: The index name to use for podcast data (default: `podcasts_active`)
- `ELASTICSEARCH_API_KEY`: API key for authentication (recommended for production)
- `ELASTICSEARCH_USERNAME` / `ELASTICSEARCH_PASSWORD`: Alternative authentication method

### Authentication Options

The service supports multiple authentication methods:

1. **API Key Authentication** (Recommended)
   ```env
   ELASTICSEARCH_API_KEY=your_api_key
   ```

2. **Username/Password Authentication**
   ```env
   ELASTICSEARCH_USERNAME=elastic
   ELASTICSEARCH_PASSWORD=your_password
   ```

3. **No Authentication** (Development only)
   ```env
   ELASTICSEARCH_NODE=http://localhost:9200
   ELASTICSEARCH_PODCASTS_ALIAS=podcasts_active
   ```

## Index Structure

### Podcasts Index

The service uses a configurable index (default: `podcasts_active`) with the following mapping:

```json
{
  "mappings": {
    "properties": {
      "id": { "type": "keyword" },
      "name": { 
        "type": "text",
        "fields": {
          "keyword": { "type": "keyword" }
        }
      },
      "description": { "type": "text" },
      "author": {
        "properties": {
          "name": { "type": "text" },
          "email": { "type": "keyword" }
        }
      },
      "categories": { 
        "type": "text",
        "fields": {
          "keyword": { "type": "keyword" }
        }
      },
      "spotify_rank": { "type": "integer" },
      "created_at": { "type": "date" },
      "updated_at": { "type": "date" }
    }
  }
}
```

## Usage

### Basic Search

Every function takes its clients as arguments (no module singleton): `es` from
`getElasticsearchClient()` (`services/elasticsearchClient.ts`; null in demo mode or when
construction failed) and, for the podcast search's signature rerank, the service-role
Supabase client.

```typescript
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getElasticsearchClient } from "@/services/elasticsearchClient";
import { searchPodcasts } from "@/services/elasticsearchService";

const results = await searchPodcasts(getElasticsearchClient(), createBackendServiceRoleClient(), "joe rogan", {
  page: 0,
  size: 20,
  sort: "popularity",
});
```

### Search with Filters

```typescript
const results = await searchPodcasts(es, supabase, "technology", {
  filters: { categories: ["Tech"] },
});
```

## API Integration

### Search Flow

1. **Elasticsearch Search**: Primary search method
   - Fast, relevance-based results
   - Advanced query capabilities
   - Category filtering

2. **Database Enrichment**: 
   - Adds engagement metrics (nominations, votes, followers)
   - Merges with Elasticsearch results

3. **Fallback Handling**:
   - Database search if Elasticsearch fails
   - External API search as last resort

### Error Handling

The service implements graceful error handling:

```typescript
const es = getElasticsearchClient();
try {
  // Try Elasticsearch first
  if (isElasticsearchAvailable(es)) {
    const results = await searchPodcasts(es, supabase, query, options);
    // Process results...
  }
} catch (elasticError) {
  console.warn("Elasticsearch failed, falling back to database");
  // Fall back to database search...
}
```

## Data Synchronization

### Automatic Indexing

New podcasts are automatically indexed when:
- External APIs return new podcasts
- Podcasts are manually created via admin API
- Bulk operations complete successfully

### Manual Indexing

```typescript
// Index a single podcast (bulk indexing and index creation live in scripts/search-sync/)
await indexPodcast(getElasticsearchClient(), podcastData);
```

## Deployment

### Development Setup

1. **Install Elasticsearch** (using Docker):
   ```bash
   docker run -d \
     --name elasticsearch \
     -p 9200:9200 \
     -e "discovery.type=single-node" \
     -e "xpack.security.enabled=false" \
     docker.elastic.co/elasticsearch/elasticsearch:8.15.0
   ```

2. **Configure Environment**:
   ```env
   ELASTICSEARCH_NODE=http://localhost:9200
   ELASTICSEARCH_POCASTS_ALIAS=podcasts_active
   ```

3. **Install Dependencies**:
   ```bash
   npm install @elastic/elasticsearch@^8.15.0
   ```

### Production Setup

1. **Elasticsearch Cloud**: Use Elastic Cloud (recommended)
2. **Self-hosted**: Deploy Elasticsearch cluster with security
3. **Authentication**: Use API keys for secure access

### Security Considerations

- **API Keys**: Use API keys instead of username/password in production
- **Network Security**: Restrict access to Elasticsearch cluster
- **Index Access**: Configure proper index permissions
- **SSL/TLS**: Enable encryption for production deployments

## Monitoring

### Health Checks

The service includes availability checking:

```typescript
const isHealthy = isElasticsearchAvailable(getElasticsearchClient());
```

### Logging

All operations are logged for monitoring:
- Search queries and performance
- Indexing operations
- Error conditions and fallbacks
- Availability status

## Performance Optimization

### Search Performance

- **Field Boosting**: Name field has 3x boost for relevance
- **Query Optimization**: Uses multi-match with best_fields
- **Result Limiting**: Configurable page sizes
- **Source Filtering**: Only returns necessary fields

### Indexing Performance

- **Bulk Operations**: Uses bulk API for multiple documents
- **Async Indexing**: Non-blocking indexing operations
- **Error Recovery**: Continues operation even if indexing fails

## Troubleshooting

### Common Issues

1. **Connection Failed**
   - Check Elasticsearch is running
   - Verify connection URL and credentials
   - Check network connectivity

2. **Index Not Found**
   - Run `createIndex()` method
   - Check index permissions
   - Verify cluster status

3. **Search Errors**
   - Check query syntax
   - Verify field mappings
   - Review error logs

### Debug Mode

Enable detailed logging by setting:
```env
NODE_ENV=development
```

This will provide verbose logging for all Elasticsearch operations.

## Migration Guide

### From Database-Only Search

1. **Install Elasticsearch**: Set up Elasticsearch cluster
2. **Update Environment**: Add Elasticsearch configuration
3. **Install Package**: Add `@elastic/elasticsearch` dependency
4. **Create Index**: Run index creation
5. **Bulk Import**: Import existing podcasts to Elasticsearch
6. **Deploy**: The API will automatically use Elasticsearch when available

### Rollback Plan

If Elasticsearch issues occur:
1. The system automatically falls back to database search
2. Remove Elasticsearch environment variables to disable
3. No code changes required for rollback

## Speaker Search

### Overview

Speaker search is now powered by Elasticsearch, providing fast and intelligent speaker discovery.

### Features

- Search by first name, last name, or X handle
- Fuzzy matching for typo tolerance
- KOL (Key Opinion Leader) filtering
- Follower count-based ranking
- Auto-completion suggestions

### Documentation

For detailed speaker search documentation, see:
- [Speaker Elasticsearch Setup Guide](../docs/archive/legacy/PROFILES_ELASTICSEARCH_SETUP.md)

### Quick Start

```typescript
import { getElasticsearchClient } from "@/services/elasticsearchClient";
import { indexSpeaker, searchSpeakers } from "@/services/elasticsearchService";

const es = getElasticsearchClient();

// Search speakers
const results = await searchSpeakers(es, "john doe", {
  size: 10,
  is_kol: false
});

// Index a speaker
await indexSpeaker(es, {
  id: "uuid",
  first_name: "John",
  last_name: "Doe",
  x_handle: "@johndoe",
  bio: "Software engineer",
  image_url: "https://example.com/avatar.jpg",
  x_follower_count: 15000,
});
```

## Future Enhancements

### Planned Features

1. **Episode Search**: Index and search podcast episodes
2. **Advanced Speaker Filters**: Bio keywords, verification status
3. **Auto-completion**: Real-time search suggestions
4. **Analytics**: Track search patterns and performance
5. **Personalization**: User-specific search ranking
6. **Multi-language**: Support for international content

### Scalability

- **Sharding**: Configure shards for large datasets
- **Replicas**: Set up replicas for high availability
- **Clustering**: Scale to multiple Elasticsearch nodes
- **Caching**: Implement result caching for popular queries 

# Speaker Search with Elasticsearch

This document explains how to set up and use Elasticsearch for speaker search functionality.

## Overview

The speaker search now uses Elasticsearch as the primary search engine, with automatic fallback to database search if Elasticsearch is unavailable.

## Architecture

```
┌─────────────────────────────────┐
│  SpeakerLookup Component        │
│  (Frontend)                     │
└─────────────┬───────────────────┘
              │
              ▼
┌─────────────────────────────────┐
│  /api/v2/profiles/search        │
│  (API Endpoint)                 │
└─────────────┬───────────────────┘
              │
              ▼
      ┌───────────────┐
      │ Search Flow   │
      └───────┬───────┘
              │
    ┌─────────▼─────────┐
    │ 1. Elasticsearch  │ ◄── Primary
    │    Search         │
    └─────────┬─────────┘
              │
              ▼ (fallback if no results)
    ┌─────────────────────┐
    │ 2. Database Search  │ ◄── Fallback
    │    (profiles +      │
    │     reserved_       │
    │     profiles)       │
    └─────────┬───────────┘
              │
              ▼ (fallback for X handles)
    ┌─────────────────────┐
    │ 3. Apify API        │ ◄── Last resort
    │    (Twitter/X data) │
    └─────────────────────┘
```

## Features

### Search Capabilities

- **Multi-field search**: Searches across first name, last name, X handle, and bio
- **Relevance scoring**: Advanced scoring with boosted fields:
  - X handle exact match: 1000x boost
  - X handle prefix match: 500x boost
  - Full name exact match: 800x boost
  - First/last name match: 300x boost
  - Fuzzy matching: 100x boost
  - Bio match: 10x boost
- **KOL filtering**: Filter results by KOL (Key Opinion Leader) status
- **Auto-completion**: Prefix-based suggestions for fast typing
- **Typo tolerance**: Handles typos and similar spellings

### Performance Features

- **Fast search**: Sub-second response times
- **Graceful degradation**: Falls back to database if Elasticsearch is unavailable
- **Follower count sorting**: Results prioritized by relevance and follower count
- **Highlighting**: Search term highlighting in results

## Configuration

### Environment Variables

Add these to your `.env.local` file:

```env
# Elasticsearch Configuration
ELASTICSEARCH_NODE=http://localhost:9200
ELASTICSEARCH_SPEAKERS_ALIAS=speakers_active
ELASTICSEARCH_API_KEY=your_api_key_here

# OR use username/password authentication
# ELASTICSEARCH_USERNAME=elastic
# ELASTICSEARCH_PASSWORD=your_password
```

#### Variable Descriptions

- `ELASTICSEARCH_NODE`: URL of your Elasticsearch cluster (required)
- `ELASTICSEARCH_SPEAKERS_ALIAS`: Index name for speaker data (default: `speakers_active`)
- `ELASTICSEARCH_API_KEY`: API key for authentication (recommended for production)

### Authentication Options

The service supports multiple authentication methods (same as podcast search):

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
   ```

## Elasticsearch Index Setup

### Index Mapping

Create the speaker index with the following mapping:

```json
{
  "settings": {
    "analysis": {
      "analyzer": {
        "autocomplete": {
          "tokenizer": "autocomplete",
          "filter": ["lowercase"]
        },
        "autocomplete_search": {
          "tokenizer": "lowercase"
        }
      },
      "tokenizer": {
        "autocomplete": {
          "type": "edge_ngram",
          "min_gram": 2,
          "max_gram": 10,
          "token_chars": ["letter", "digit"]
        }
      }
    }
  },
  "mappings": {
    "properties": {
      "id": { "type": "keyword" },
      "first_name": {
        "type": "text",
        "fields": {
          "keyword": { "type": "keyword" }
        }
      },
      "last_name": {
        "type": "text",
        "fields": {
          "keyword": { "type": "keyword" }
        }
      },
      "full_name": {
        "type": "text",
        "analyzer": "standard",
        "fields": {
          "keyword": { "type": "keyword" }
        }
      },
      "x_handle": {
        "type": "text",
        "fields": {
          "keyword": {
            "type": "keyword",
            "normalizer": "lowercase"
          }
        }
      },
      "bio": { "type": "text" },
      "image_url": { "type": "keyword" },
      "x_follower_count": { "type": "integer" },
      "node_type": { "type": "keyword" },
      "is_public": { "type": "boolean" },
      "search_text": { "type": "text" },
      "name_suggest": {
        "type": "completion",
        "analyzer": "simple",
        "preserve_separators": true,
        "preserve_position_increments": true,
        "max_input_length": 50
      }
    }
  }
}
```

### Create the Index

Run this command to create the index:

```bash
curl -X PUT "http://localhost:9200/speakers_active" \
  -H "Content-Type: application/json" \
  -d @speaker_index_mapping.json
```

Or use the Elasticsearch DevTools Console in Kibana.

## Data Indexing

### Automatic Indexing

Speakers are automatically indexed when:
- New profiles are created via API
- Profiles are updated via API
- Reserved profiles are created from Twitter/X data

### Manual Indexing

#### Index a Single Speaker

```typescript
import { elasticsearchService } from "@/services/elasticsearchService";

await elasticsearchService.indexSpeaker({
  id: "uuid",
  first_name: "John",
  last_name: "Doe",
  x_handle: "@johndoe",
  bio: "Software engineer and tech enthusiast",
  image_url: "https://example.com/avatar.jpg",
  x_follower_count: 15000,
  node_type: "kol",
  is_public: true
});
```

#### Bulk Indexing from Database

```typescript
// Example script to index all existing speakers
import { createClient } from "@supabase/supabase-js";
import { elasticsearchService } from "@/services/elasticsearchService";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

async function indexAllProfiles() {
  // Get all profiles
  const { data: profiles } = await supabase
    .from("profiles")
    .select("*")
    .not("x_handle", "is", null);

  // Index each speaker
  for (const profile of profiles || []) {
    await elasticsearchService.indexSpeaker(profile);
  }

  // Get all reserved profiles
  const { data: reservedProfiles } = await supabase
    .from("reserved_profiles")
    .select("*")
    .not("x_handle", "is", null);

  // Index each reserved speaker
  for (const profile of reservedProfiles || []) {
    await elasticsearchService.indexSpeaker(profile);
  }

  console.log(`✅ Indexed ${profiles?.length || 0} profiles and ${reservedProfiles?.length || 0} reserved profiles`);
}

indexAllProfiles();
```

## API Usage

### Search Endpoint

```
GET /api/v2/profiles/search?name=john
GET /api/v2/profiles/search?x_handle=@johndoe
GET /api/v2/profiles/search?name=john&is_kol=true
```

### Query Parameters

- `name` (string): Search by first or last name
- `x_handle` (string): Search by X/Twitter handle (with or without @)
- `is_kol` (boolean): Filter for KOL profiles only

### Response Format

```json
{
  "success": true,
  "error": null,
  "data": [
    {
      "id": "uuid",
      "first_name": "John",
      "last_name": "Doe",
      "x_handle": "@johndoe",
      "bio": "Software engineer and tech enthusiast",
      "image_url": "https://example.com/avatar.jpg",
      "x_follower_count": 15000,
      "node_type": "kol",
      "is_public": true,
      "relevance_score": 42.5
    }
  ]
}
```

## Integration with SpeakerLookup Component

The `SpeakerLookup` component automatically uses Elasticsearch through the search API:

```tsx
import { SpeakerLookup } from "@/components/SpeakerLookup";

<SpeakerLookup
  onSpeakerFound={(speaker) => {
    // Handle selected speaker
  }}
  placeholder="Search by name or @handle"
/>
```

The component features:
- Auto-search with debounce (500ms)
- Real-time results as you type
- Minimum 2 characters for name search
- Minimum 3 characters for @handle search (including @)
- Visual feedback during search
- Graceful fallback to database if Elasticsearch fails

## Search Flow

1. **User Input**: User types in the search field
2. **Debounce**: 500ms delay to avoid excessive API calls
3. **API Request**: Frontend calls `/api/v2/profiles/search`
4. **Elasticsearch Search**:
   - If available: Returns results in <100ms
   - If unavailable: Falls back to database
5. **Database Fallback** (if needed):
   - Searches `profiles` table
   - Searches `reserved_profiles` table
   - Fetches from Apify API for new X handles
6. **Results Display**: Shows top 3 results with profile info

## Performance Optimization

### Search Performance

- **Field Boosting**: Prioritizes exact matches and X handles
- **Fuzzy Matching**: Tolerates typos without sacrificing speed
- **Follower Count Sorting**: Secondary sort by influence
- **Result Limiting**: Returns top 10 results by default

### Indexing Performance

- **Immediate Indexing**: Documents searchable immediately (refresh=true)
- **Lightweight Documents**: Only essential fields indexed
- **Follower Count Weighting**: Auto-completion weighted by influence

## Monitoring

### Health Checks

Check if Elasticsearch is available:

```typescript
import { elasticsearchService } from "@/services/elasticsearchService";

if (elasticsearchService.isAvailable()) {
  console.log("✅ Elasticsearch is ready");
} else {
  console.log("⚠️ Elasticsearch is unavailable, using database fallback");
}
```

### Logging

The system provides detailed logging:
- `🔍` Search requests with query terms
- `✅` Successful searches with result counts
- `⚠️` Fallback to database with reasons
- `❌` Errors with details

## Troubleshooting

### Common Issues

1. **No Results from Elasticsearch**
   - Check if index exists: `curl http://localhost:9200/profiles_active`
   - Verify documents are indexed: `curl http://localhost:9200/profiles_active/_count`
   - Check index mapping: `curl http://localhost:9200/profiles_active/_mapping`

2. **Search Returns Old Data**
   - Profiles need to be re-indexed after updates
   - Run manual bulk indexing script
   - Check document update timestamps

3. **Connection Failed**
   - Verify Elasticsearch is running: `curl http://localhost:9200`
   - Check `ELASTICSEARCH_NODE` environment variable
   - Verify network connectivity and firewall rules

4. **X Handle Search Not Working**
   - Ensure X handles are stored with @ prefix
   - Check `x_handle.keyword` field in index
   - Verify case-insensitive search is enabled

### Debug Mode

Enable detailed logging:

```env
NODE_ENV=development
```

This provides verbose output for:
- Query construction
- Search execution time
- Result transformation
- Fallback triggers

## Migration from Database-Only Search

### Step-by-Step Migration

1. **Install Elasticsearch** (if not already done)
   ```bash
   docker run -d \
     --name elasticsearch \
     -p 9200:9200 \
     -e "discovery.type=single-node" \
     -e "xpack.security.enabled=false" \
     docker.elastic.co/elasticsearch/elasticsearch:8.15.0
   ```

2. **Update Environment Variables**
   ```env
   ELASTICSEARCH_NODE=http://localhost:9200
   ELASTICSEARCH_SPEAKERS_ALIAS=speakers_active
   ```

3. **Create the Index**
   - Use the mapping provided above
   - Create via API or Kibana DevTools

4. **Bulk Index Existing Speakers**
   - Run the bulk indexing script
   - Monitor progress and errors

5. **Deploy Changes**
   - The API automatically uses Elasticsearch when available
   - No frontend changes required
   - Database fallback ensures continuity

6. **Verify Operation**
   - Test search with various queries
   - Check Elasticsearch logs
   - Monitor API response times

### Rollback Plan

If issues occur:
1. The system automatically falls back to database search
2. Remove Elasticsearch environment variables to disable completely
3. No code changes required for rollback
4. Re-enable when issues are resolved

## Production Deployment

### Elasticsearch Cloud (Recommended)

1. **Sign up for Elastic Cloud**: https://cloud.elastic.co/
2. **Create a deployment**: Choose appropriate size and region
3. **Get connection details**: Copy the Elasticsearch endpoint
4. **Generate API key**: Create a key with appropriate permissions
5. **Update environment variables**:
   ```env
   ELASTICSEARCH_NODE=https://your-deployment.es.cloud.elastic.co
   ELASTICSEARCH_API_KEY=your_api_key
   ELASTICSEARCH_SPEAKERS_ALIAS=speakers_active
   ```

### Self-Hosted Production

1. **Security**: Enable authentication and SSL/TLS
2. **Clustering**: Set up multiple nodes for high availability
3. **Monitoring**: Use Kibana for monitoring and debugging
4. **Backups**: Configure regular snapshots
5. **Scaling**: Adjust shards and replicas based on load

## Future Enhancements

### Planned Features

1. **Real-time Suggestions**: Instant autocomplete as you type
2. **Advanced Filters**: Filter by bio keywords, verification status
3. **Search Analytics**: Track popular search terms
4. **Personalization**: User-specific ranking
5. **Multi-language Support**: Support for non-English names and bios
6. **Geographic Search**: Location-based profile search

### Performance Improvements

1. **Result Caching**: Cache popular searches
2. **Bulk Updates**: Batch profile updates for efficiency
3. **Partial Updates**: Update only changed fields
4. **Index Optimization**: Regular index optimization and reindexing

## Support

For issues or questions:
1. Check the logs for error messages
2. Verify Elasticsearch health and index status
3. Test with curl/Postman to isolate frontend vs backend issues
4. Review this documentation for configuration details


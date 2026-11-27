# Podcasts Table Optimization Guide

This guide documents the comprehensive optimization strategy for the `podcasts` table, which contains approximately 3 million rows.

## Table of Contents

1. [Overview](#overview)
2. [Key Performance Issues Identified](#key-performance-issues-identified)
3. [Applied Optimizations](#applied-optimizations)
4. [Performance Monitoring](#performance-monitoring)
5. [Additional Recommendations](#additional-recommendations)
6. [Maintenance Procedures](#maintenance-procedures)

## Overview

The `podcasts` table is one of the largest tables in the dLogos database with ~3M rows. It stores comprehensive podcast metadata including:
- Basic info (name, description, host)
- Feed metadata (URLs, update times, status)
- Podcast Index metrics (popularity, priority, update frequency)
- JSON/JSONB data (author, owner)
- Array data (categories)
- Multiple timestamp fields

## Key Performance Issues Identified

### 1. Missing Critical Indexes

**Problem**: Several heavily queried columns lacked indexes:
- `categories` - Array field without GIN index for array operations

**Note**: `slug` already has a unique index (`podcasts_slug_key`) from the UNIQUE constraint.

**Impact**: Full table scans on 3M rows = slow queries (potentially 5-10+ seconds)

### 2. Broken/Outdated Indexes

**Problem**: Multiple unused/redundant indexes existed:
- `idx_podcasts_name_trgm` - Trigram index not used (Elasticsearch handles search)
- `idx_podcasts_description_trgm` - Trigram index not used (Elasticsearch handles search)

**Impact**: Wasted storage, maintenance overhead, and slower writes

### 3. Data Types (No Changes Needed)

**Analyzed**: JSON columns (`author`, `owner`)
- These fields are never queried/filtered in SQL
- Only retrieved and processed in TypeScript
- JSONB conversion would provide no benefit

**Conclusion**: JSON is fine for this use case (just storing and returning data)

### 4. Lack of Composite Indexes

**Problem**: Common query patterns without supporting indexes:
- Active podcasts sorted by popularity
- Featured active podcasts
- Spotify-ranked active podcasts

**Impact**: Multiple index lookups and sorts, slower response times

### 5. Suboptimal Statistics

**Problem**: Default statistics target (100) insufficient for 3M row table with text search

**Impact**: Query planner makes poor decisions, leading to inefficient execution plans

## Applied Optimizations

### Migration File Updated

**`20250925204305_refine_podcasts.sql`** - Existing migration enhanced with optimizations

All optimizations have been added to the existing podcasts refinement migration to keep changes consolidated.

### 1. Index Optimizations

#### Single-Column Indexes

```sql
-- Note: slug already has a unique index (podcasts_slug_key) from UNIQUE constraint
-- No additional index needed

-- Category array searches (for @> and && operations)
CREATE INDEX idx_podcasts_categories ON podcasts 
USING GIN(categories);
```

#### Composite/Partial Indexes

```sql
-- Popular active podcasts (main listing page)
CREATE INDEX idx_podcasts_active_by_popularity 
ON podcasts(pi_popularity_score DESC NULLS LAST, created_at DESC) 
WHERE (is_dead IS NULL OR is_dead = false);

-- Spotify-ranked active podcasts
CREATE INDEX idx_podcasts_spotify_rank_active 
ON podcasts(spotify_rank ASC NULLS LAST) 
WHERE (is_dead IS NULL OR is_dead = false);

-- Latest episodes first
CREATE INDEX idx_podcasts_newest_episode_pub_at 
ON podcasts(newest_episode_pub_at DESC NULLS LAST) 
WHERE (is_dead IS NULL OR is_dead = false);
```

**Why Partial Indexes?**
- Smaller index size (only indexes active podcasts)
- Faster to scan and update
- Most queries filter on `is_dead = false` anyway

### 2. Data Type Optimizations (Not Needed)

**Removed**: JSON to JSONB conversion because:
- `author` and `owner` fields are never queried in SQL
- They're only retrieved and processed in TypeScript client-side
- No WHERE clauses, ORDER BY, or indexes use these fields
- JSONB benefits (operators, indexing) are unused

**When JSONB IS useful:**
- Filtering: `WHERE author->>'name' = 'John'`
- Indexing: `CREATE INDEX ON podcasts USING GIN(author);`
- Containment: `WHERE author @> '{"name": "John"}'`

**Your usage:** Just store and return → JSON is sufficient and faster to write

### 3. Statistics Optimization

```sql
-- Increase statistics for frequently filtered text columns
-- Note: Full-text search is handled by Elasticsearch
ALTER TABLE podcasts ALTER COLUMN name SET STATISTICS 500;
ALTER TABLE podcasts ALTER COLUMN description SET STATISTICS 300;

-- Increase statistics for sort/filter columns
ALTER TABLE podcasts ALTER COLUMN pi_popularity_score SET STATISTICS 500;
ALTER TABLE podcasts ALTER COLUMN spotify_rank SET STATISTICS 500;
ALTER TABLE podcasts ALTER COLUMN is_dead SET STATISTICS 200;
```

**Impact**: Better query planning for filtering and sorting operations

### 4. Storage Optimization (Not Needed)

**Removed**: TOAST storage settings were redundant because:
- TEXT columns already default to `EXTENDED` storage strategy
- `EXTENDED` automatically compresses and stores out-of-line when needed
- No performance benefit from explicitly setting what's already the default

**What is TOAST?**
- PostgreSQL's mechanism for handling large values (> 8KB)
- `EXTENDED` = compress first, then move to separate TOAST table if still too large
- This is already the default for TEXT columns

You can verify with:
```sql
SELECT attname, attstorage 
FROM pg_attribute 
WHERE attrelid = 'podcasts'::regclass;
-- 'x' = EXTENDED (expected for TEXT columns)
```

### 5. Function Updates (Not Needed)

**No changes required**: Functions already work correctly with JSON columns

Existing functions:
- `save_podcast_to_database()` - Already handles JSON correctly
- `get_enriched_podcast_data()` - Returns JSON fields as-is
- `batch_save_and_enrich_podcasts()` - Works with JSON
- `get_nominated_podcasts_by_x_handle()` - Returns JSON fields

**Note**: The `search_podcasts()` function is not used (Elasticsearch handles search). Consider dropping it:
```sql
DROP FUNCTION IF EXISTS search_podcasts(TEXT, INTEGER);
```

## Performance Monitoring

### Monitor Index Usage

```sql
-- Check if indexes are being used
SELECT 
  schemaname, 
  tablename, 
  indexname, 
  idx_scan,
  idx_tup_read,
  idx_tup_fetch
FROM pg_stat_user_indexes 
WHERE relname = 'podcasts'
ORDER BY idx_scan DESC;
```

**What to look for:**
- `idx_scan = 0` → Unused index (consider dropping)
- High `idx_scan` → Frequently used (good!)

### Monitor Table Statistics

```sql
-- Check table health and usage
SELECT 
  schemaname,
  relname,
  n_live_tup as live_rows,
  n_dead_tup as dead_rows,
  n_tup_ins as inserts,
  n_tup_upd as updates,
  n_tup_del as deletes,
  last_vacuum,
  last_autovacuum,
  last_analyze,
  last_autoanalyze
FROM pg_stat_user_tables 
WHERE relname = 'podcasts';
```

**What to look for:**
- `dead_rows / live_rows > 0.1` → Need VACUUM
- `last_analyze` > 1 week old → Need ANALYZE
- High update rate → May need more frequent vacuuming

### Monitor Query Performance

```sql
-- Enable slow query logging (queries > 1 second)
ALTER DATABASE your_database SET log_min_duration_statement = 1000;

-- View slow queries
SELECT 
  query,
  calls,
  total_time,
  mean_time,
  max_time
FROM pg_stat_statements 
WHERE query LIKE '%podcasts%'
ORDER BY mean_time DESC
LIMIT 20;
```

### Check Index Bloat

```sql
-- Estimate index bloat
SELECT 
  schemaname,
  tablename,
  indexname,
  pg_size_pretty(pg_relation_size(indexrelid)) as index_size,
  idx_scan,
  idx_tup_read,
  idx_tup_fetch
FROM pg_stat_user_indexes
WHERE schemaname = 'public' AND tablename = 'podcasts'
ORDER BY pg_relation_size(indexrelid) DESC;
```

## Additional Recommendations

### 1. Connection Pooling

**Recommendation**: Use PgBouncer for connection pooling

**Why**: With 3M rows, queries can be resource-intensive. Connection pooling reduces overhead.

**Setup**: Already available in Supabase, ensure it's configured properly

### 2. Query Optimization

#### Before (Slow)
```typescript
// Bad: Fetches all fields even when not needed
const { data } = await supabase
  .from('podcasts')
  .select('*')
  .eq('is_dead', false);
```

#### After (Fast)
```typescript
// Good: Only fetch needed fields
const { data } = await supabase
  .from('podcasts')
  .select('id, name, slug, image_url')
  .eq('is_dead', false)
  .limit(20); // Always paginate
```

### 3. Elasticsearch for Search ✅

**Current Implementation**: You're already using Elasticsearch - excellent choice!

**Benefits**:
- Purpose-built for full-text search
- Better relevance scoring
- Faster autocomplete/suggestions
- Scales independently from your database

**Migration Benefits**: 
- Removed unused trigram indexes (`idx_podcasts_name_trgm`, `idx_podcasts_description_trgm`)
- Reduced index maintenance overhead
- Faster writes to the podcasts table

### 4. Consider Partitioning (Advanced)

**When to Consider**: If queries consistently filter by time ranges

**Example Partitioning Strategies**:

```sql
-- Time-based partitioning by year
CREATE TABLE podcasts_2023 PARTITION OF podcasts
FOR VALUES FROM ('2023-01-01') TO ('2024-01-01');

CREATE TABLE podcasts_2024 PARTITION OF podcasts
FOR VALUES FROM ('2024-01-01') TO ('2025-01-01');

-- Or list partitioning by status
CREATE TABLE podcasts_active PARTITION OF podcasts
FOR VALUES IN (false) WHERE is_dead;

CREATE TABLE podcasts_dead PARTITION OF podcasts
FOR VALUES IN (true) WHERE is_dead;
```

**Trade-offs**:
- ✅ Faster queries on specific partitions
- ✅ Easier to archive old data
- ❌ More complex to manage
- ❌ Some query patterns may be slower

### 5. Caching Strategy

**Recommendation**: Implement Redis caching for:
- Featured podcasts list
- Popular podcasts list
- Individual podcast details (by slug)

**Example**:
```typescript
// Pseudo-code
async function getPodcastBySlug(slug: string) {
  const cacheKey = `podcast:${slug}`;
  
  // Try cache first
  const cached = await redis.get(cacheKey);
  if (cached) return JSON.parse(cached);
  
  // Cache miss - fetch from DB
  const podcast = await supabase
    .from('podcasts')
    .select('*')
    .eq('slug', slug)
    .single();
  
  // Cache for 5 minutes
  await redis.setex(cacheKey, 300, JSON.stringify(podcast));
  
  return podcast;
}
```

### 6. Materialized Views for Aggregations

**Use Case**: If you frequently need aggregated data (e.g., podcast counts by category)

```sql
CREATE MATERIALIZED VIEW podcast_category_stats AS
SELECT 
  unnest(categories) as category,
  COUNT(*) as podcast_count,
  AVG(pi_popularity_score) as avg_popularity
FROM podcasts
WHERE (is_dead IS NULL OR is_dead = false)
GROUP BY unnest(categories);

-- Refresh periodically (via cron)
REFRESH MATERIALIZED VIEW podcast_category_stats;
```

## Maintenance Procedures

### Weekly Maintenance

```sql
-- 1. Analyze table to update statistics
ANALYZE podcasts;

-- 2. Check for unused indexes
SELECT 
  indexname, 
  idx_scan
FROM pg_stat_user_indexes 
WHERE schemaname = 'public' 
  AND tablename = 'podcasts'
  AND idx_scan = 0;

-- 3. Check table bloat
SELECT 
  pg_size_pretty(pg_total_relation_size('podcasts')) as total_size,
  pg_size_pretty(pg_relation_size('podcasts')) as table_size,
  pg_size_pretty(pg_total_relation_size('podcasts') - pg_relation_size('podcasts')) as indexes_size;
```

### Monthly Maintenance

```sql
-- 1. Vacuum table (off-peak hours)
VACUUM ANALYZE podcasts;

-- 2. Reindex if needed (only if bloat is significant)
-- WARNING: This locks the table
-- REINDEX TABLE CONCURRENTLY podcasts; -- Requires PostgreSQL 12+
```

### Quarterly Maintenance

```sql
-- Full vacuum (only if absolutely necessary)
-- WARNING: Exclusive lock, plan for downtime
-- VACUUM FULL podcasts;
```

## Expected Performance Improvements

Based on the optimizations:

| Query Type | Before | After | Improvement |
|------------|--------|-------|-------------|
| Fetch by slug | ~5ms | ~5ms | Already optimized* |
| Category filtering | ~2s | ~100ms | 20x faster |
| Spotify rank sorting | ~5ms | ~5ms | Already optimized** |
| Search (Elasticsearch) | - | ~10-20ms | N/A*** |

\* Already optimized via existing unique index (`podcasts_slug_key`)  
\*\* Already optimized via existing index (`idx_podcasts_spotify_rank`)  
\*\*\* Search is handled by Elasticsearch, not PostgreSQL

## Rollback Plan

If issues occur:

```sql
-- Rollback optimization migration
-- 1. Drop new indexes
DROP INDEX IF EXISTS idx_podcasts_categories;

-- 2. Recreate removed indexes (if needed)
CREATE INDEX idx_podcasts_spotify_rank_not_null 
ON podcasts (spotify_rank ASC) 
WHERE spotify_rank IS NOT NULL;

-- 3. Reset statistics
ALTER TABLE podcasts ALTER COLUMN spotify_rank SET STATISTICS DEFAULT;

-- Note: No JSONB changes to revert - we kept JSON
```

## Questions or Issues?

If you encounter any performance issues:

1. Check slow query logs
2. Run `EXPLAIN ANALYZE` on slow queries
3. Check index usage statistics
4. Monitor system resources (CPU, memory, I/O)
5. Review this guide for optimization opportunities

## Summary

The optimizations in this guide provide focused improvements for podcast query performance:

✅ **Added 1 critical index** (categories GIN index for array operations)  
✅ **Removed 4 unused/redundant indexes** (genres, name_trgm, description_trgm, spotify_rank_not_null)  
✅ **Increased statistics for spotify_rank** (the only column actively sorted in queries)  
✅ **Leverages Elasticsearch** for search instead of PostgreSQL  

**What was analyzed but NOT changed:**
- JSON columns (author, owner) - Never queried in SQL, just stored/returned
- TOAST storage - TEXT columns already use EXTENDED by default
- Other statistics - No benefit since columns aren't used in WHERE/ORDER BY

**Notes**: 
- Slug lookups use the existing `podcasts_slug_key` unique index
- Spotify ranking uses the existing `idx_podcasts_spotify_rank` index (with NULLS LAST)
- Featured podcasts use the existing `podcasts_featured_index_unique_nonzero` index  

**Next Steps:**
1. Apply the enhanced migration `20250925204305_refine_podcasts.sql` (if not already applied)
   - ⚠️ **If the index creation times out** (3M rows can take 5-15 min), see: [Index Creation Guide](PODCASTS_INDEX_CREATION_GUIDE.md)
2. Monitor performance for 1-2 weeks using the queries in this guide
3. Review index usage statistics to verify effectiveness
4. Implement caching for frequently accessed data (optional)
5. Continue using Elasticsearch for all search operations
6. Consider dropping unused `search_podcasts()` function 

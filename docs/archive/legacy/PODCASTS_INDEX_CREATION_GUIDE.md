# Creating Indexes on Large Podcasts Table (3M+ Rows)

If the migration `20250925204305_refine_podcasts.sql` times out when creating the `idx_podcasts_categories` index, use this guide to create it manually.

## Why Does It Timeout?

Creating a GIN index on 3M rows can take several minutes, which may exceed:
- Supabase's statement timeout (default: 60 seconds)
- HTTP request timeout
- Database connection timeout

## Solution Options

### Option 1: Create Index CONCURRENTLY (Recommended) ✅

**Advantages:**
- ✅ Doesn't block reads or writes
- ✅ Table remains fully accessible during creation
- ✅ Safe for production

**Disadvantages:**
- ⚠️ Takes 2-3x longer than regular index creation
- ⚠️ Cannot be run inside a transaction (BEGIN/COMMIT)
- ⚠️ If fails, may leave invalid index that needs cleanup

#### Steps:

**1. Connect to your Supabase database:**

Using Supabase SQL Editor or `psql`:
```bash
psql "postgresql://postgres:[YOUR-PASSWORD]@[YOUR-PROJECT-REF].supabase.co:5432/postgres"
```

**2. Run this command (NOT in a transaction):**

```sql
-- This will take 5-15 minutes on 3M rows, but won't block your app
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_podcasts_categories 
ON public.podcasts USING GIN(categories);
```

**3. Monitor progress:**

In another session, check progress:
```sql
SELECT 
  now() - query_start AS duration,
  state,
  query
FROM pg_stat_activity
WHERE query LIKE '%idx_podcasts_categories%'
  AND state != 'idle';
```

**4. Verify index was created:**

```sql
SELECT 
  schemaname,
  tablename,
  indexname,
  indexdef
FROM pg_indexes
WHERE tablename = 'podcasts' 
  AND indexname = 'idx_podcasts_categories';
```

**5. Check if index is valid:**

```sql
SELECT 
  c.relname as index_name,
  pg_size_pretty(pg_relation_size(c.oid)) as size,
  i.indisvalid as is_valid
FROM pg_class c
JOIN pg_index i ON c.oid = i.indexrelid
WHERE c.relname = 'idx_podcasts_categories';
```

If `is_valid` is `false`, the index creation failed and you need to drop it and retry:
```sql
DROP INDEX CONCURRENTLY IF EXISTS idx_podcasts_categories;
-- Then retry creation
```

---

### Option 2: Increase Statement Timeout

**Advantages:**
- ✅ Simpler - just run the migration
- ✅ Faster than CONCURRENTLY (uses less resources)

**Disadvantages:**
- ❌ Blocks all writes to the table during creation
- ❌ May still timeout if set too low

#### Steps:

**1. Increase timeout for your session:**

```sql
-- Set timeout to 30 minutes
SET statement_timeout = '30min';

-- Then run the index creation
CREATE INDEX IF NOT EXISTS idx_podcasts_categories 
ON public.podcasts USING GIN(categories);

-- Reset to default
RESET statement_timeout;
```

**2. Or modify the migration temporarily:**

Add at the beginning of the migration:
```sql
SET statement_timeout = '30min';
```

---

### Option 3: Create Index During Off-Peak Hours

**Best approach:** Use Option 1 (CONCURRENTLY) during off-peak hours (e.g., 2-4 AM) to:
- Minimize impact on users
- Reduce server load
- Allow faster completion

---

## Expected Timeline

For 3M rows with categories array (avg 3-5 categories per podcast):

| Method | Duration | Blocks Writes? |
|--------|----------|----------------|
| Regular `CREATE INDEX` | 3-8 minutes | ✅ Yes |
| `CREATE INDEX CONCURRENTLY` | 8-20 minutes | ❌ No |

---

## Troubleshooting

### Error: "CREATE INDEX CONCURRENTLY cannot run inside a transaction block"

**Solution:** Don't wrap the command in `BEGIN`/`COMMIT`:
```sql
-- ❌ Wrong
BEGIN;
CREATE INDEX CONCURRENTLY ...;
COMMIT;

-- ✅ Correct
CREATE INDEX CONCURRENTLY ...;
```

### Error: "index row size exceeds btree version maximum"

This shouldn't happen with GIN indexes, but if it does:
- GIN indexes handle large arrays fine
- Check if categories array has unusually large values

### Index Creation Stuck

Check locks:
```sql
SELECT 
  pid,
  usename,
  pg_blocking_pids(pid) as blocked_by,
  query
FROM pg_stat_activity
WHERE wait_event_type = 'Lock';
```

If truly stuck (> 30 min with no progress), cancel it:
```sql
-- Find the PID from pg_stat_activity
SELECT pg_cancel_backend(PID_NUMBER);
```

### Out of Memory Errors

Increase `maintenance_work_mem` (Supabase admin only):
```sql
-- Check current setting
SHOW maintenance_work_mem;

-- For large indexes, you may need to contact Supabase support
-- to temporarily increase this setting
```

---

## After Index Creation

### 1. Verify Index is Being Used

```sql
EXPLAIN ANALYZE
SELECT * FROM podcasts
WHERE categories @> ARRAY['technology'];
```

Look for: `Index Scan using idx_podcasts_categories`

### 2. Check Index Size

```sql
SELECT 
  pg_size_pretty(pg_relation_size('idx_podcasts_categories')) as index_size;
```

Expected: ~50-200 MB for 3M rows (depends on category count/size)

### 3. Update Statistics

```sql
ANALYZE podcasts;
```

---

## Recommended Approach

**For Production:**
```bash
# 1. During off-peak hours, connect to database
psql "postgresql://postgres:[PASSWORD]@[PROJECT].supabase.co:5432/postgres"

# 2. Create index concurrently (won't block users)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_podcasts_categories 
ON public.podcasts USING GIN(categories);

# 3. Verify
SELECT c.relname as index_name, i.indisvalid as is_valid
FROM pg_class c
JOIN pg_index i ON c.oid = i.indexrelid
WHERE c.relname = 'idx_podcasts_categories';

# 4. Update stats
ANALYZE podcasts;
```

**Expected output:**
```
CREATE INDEX
Time: 12456.789 ms (00:12.457)
```

---

## Alternative: Comment Out Index Creation

If you want to run the migration first and create the index later manually:

1. Comment out the index creation in the migration:
```sql
-- CREATE INDEX IF NOT EXISTS idx_podcasts_categories ON public.podcasts 
-- USING GIN(categories);
```

2. Run the migration successfully

3. Create the index manually using CONCURRENTLY later

---

## Need Help?

If index creation continues to fail:
1. Check Supabase dashboard for resource limits
2. Contact Supabase support for assistance
3. Consider upgrading your Supabase plan for better resources
4. Verify you have enough disk space (index needs ~100-200 MB) 

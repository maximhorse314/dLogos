-- Add featured_index column to podcasts table
ALTER TABLE podcasts 
ADD COLUMN featured_index INTEGER DEFAULT 0;

-- Add check constraint to ensure values are between 0 and 50
ALTER TABLE podcasts 
ADD CONSTRAINT podcasts_featured_index_range_check 
CHECK (featured_index >= 0 AND featured_index <= 50);

-- Add unique constraint for non-zero values only
-- This allows multiple rows to have 0, but ensures uniqueness for values 1-50
CREATE UNIQUE INDEX podcasts_featured_index_unique_nonzero 
ON podcasts (featured_index) 
WHERE featured_index > 0;

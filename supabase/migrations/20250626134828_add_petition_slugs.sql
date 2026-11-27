-- Add slug column to petitions table
ALTER TABLE public.petitions 
ADD COLUMN slug TEXT;

-- Create unique index on slug column
CREATE UNIQUE INDEX idx_petitions_slug_unique ON public.petitions(slug);

-- Add constraint to ensure slug is unique (this will use the index above)
ALTER TABLE public.petitions 
ADD CONSTRAINT petitions_slug_unique UNIQUE USING INDEX idx_petitions_slug_unique;

-- Function to generate unique slug for a petition
CREATE OR REPLACE FUNCTION generate_unique_petition_slug(petition_title TEXT)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  base_slug TEXT;
  unique_slug TEXT;
  counter INTEGER := 1;
  slug_exists BOOLEAN;
BEGIN
  -- Create base slug from petition title
  -- Split into words and limit to 10 words if necessary
  WITH words AS (
    SELECT unnest(string_to_array(trim(petition_title), ' ')) AS word
  ),
  limited_words AS (
    SELECT array_agg(word) AS word_array
    FROM (
      SELECT word
      FROM words
      LIMIT 10
    ) t
  )
  SELECT array_to_string(word_array, ' ')
  INTO base_slug
  FROM limited_words;
  
  -- Convert to URL-friendly format
  base_slug := lower(regexp_replace(base_slug, '[^a-z0-9]+', '-', 'gi'));
  base_slug := regexp_replace(base_slug, '^-+|-+$', '', 'g');
  
  unique_slug := base_slug;
  
  -- Check if slug exists and increment counter if needed
  LOOP
    SELECT EXISTS(
      SELECT 1 FROM public.petitions WHERE slug = unique_slug
    ) INTO slug_exists;
    
    IF NOT slug_exists THEN
      EXIT;
    END IF;
    
    unique_slug := base_slug || '-' || counter;
    counter := counter + 1;
  END LOOP;
  
  RETURN unique_slug;
END;
$$;

-- Function to automatically set slug before insert/update
CREATE OR REPLACE FUNCTION set_petition_slug()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  -- For INSERT: Generate slug if it's not already provided
  IF TG_OP = 'INSERT' THEN
    IF NEW.slug IS NULL OR NEW.slug = '' THEN
      NEW.slug := generate_unique_petition_slug(NEW.title);
    END IF;
  END IF;
  
  -- For UPDATE: Regenerate slug if title has changed
  IF TG_OP = 'UPDATE' THEN
    IF OLD.title IS DISTINCT FROM NEW.title THEN
      NEW.slug := generate_unique_petition_slug(NEW.title);
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$;

-- Create trigger to automatically generate slugs for new petitions
CREATE TRIGGER trigger_set_petition_slug
  BEFORE INSERT ON public.petitions
  FOR EACH ROW
  EXECUTE FUNCTION set_petition_slug();

-- Create trigger to automatically regenerate slugs when petition titles are updated
CREATE TRIGGER trigger_update_petition_slug
  BEFORE UPDATE ON public.petitions
  FOR EACH ROW
  EXECUTE FUNCTION set_petition_slug();

-- Populate slugs for existing petitions
UPDATE public.petitions 
SET slug = generate_unique_petition_slug(title)
WHERE slug IS NULL;

-- Drop and recreate get_petitions_by_topics function to include slug
-- (Required because return type signature has changed)
DROP FUNCTION IF EXISTS get_petitions_by_topics(text[], int, int);

CREATE FUNCTION get_petitions_by_topics(
    topic_names text[] DEFAULT NULL,
    items_per_page int DEFAULT 20,
    current_page int DEFAULT 1
)
RETURNS TABLE(
    id uuid,
    title text,
    hook text,
    description text,
    image_url text,
    topics text[],
    slug text,
    total_signatures_count bigint,
    speakers json,
    created_at timestamptz
)
LANGUAGE sql
STABLE
AS $$
    SELECT 
        p.id,
        p.title,
        p.hook,
        p.description,
        p.image_url,
        p.topics,
        p.slug,
        (SELECT COUNT(*)
         FROM petition_signatures ps
         WHERE ps.petition_id = p.id) as total_signatures_count,
        COALESCE(
            (SELECT json_agg(json_build_object(
                'id', speaker.id,
                'name', speaker.name,
                'image_url', speaker.image_url,
                'x_handle', speaker.x_handle
             ))
             FROM petition_speakers speaker
             WHERE speaker.petition_id = p.id),
            '[]'::json
        ) as speakers,
        p.created_at
    FROM petitions p
    WHERE (topic_names IS NULL OR p.topics && topic_names)
    AND p.deleted_at IS NULL
    AND p.status != 'hidden'
    ORDER BY p.created_at DESC
    LIMIT items_per_page
    OFFSET (current_page - 1) * items_per_page;
$$;

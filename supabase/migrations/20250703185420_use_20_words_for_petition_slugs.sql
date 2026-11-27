-- Function to generate unique slug for a petition
-- This function uses 20 words instead of 10 to generate a more unique slug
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
  -- Split into words and limit to 20 words if necessary
  WITH words AS (
    SELECT unnest(string_to_array(trim(petition_title), ' ')) AS word
  ),
  limited_words AS (
    SELECT array_agg(word) AS word_array
    FROM (
      SELECT word
      FROM words
      LIMIT 20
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

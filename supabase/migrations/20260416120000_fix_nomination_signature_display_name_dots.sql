-- Clean up nomination_signatures.display_name values that end in ".." — the
-- byproduct of an earlier code path in lib/voteProcessing.ts that, for X-rally
-- voters with no real last name, used the sentinel "." as last_name and then
-- appended another "." when formatting the display initial. That yielded
-- display names like "Colin ..".
--
-- Forward fix landed in lib/voteProcessing.ts (only appends an initial when
-- the last name starts with a letter). This migration cleans historical rows.

UPDATE nomination_signatures
SET display_name = regexp_replace(display_name, '\s*\.{2,}\s*$', '')
WHERE display_name ~ '\s*\.{2,}\s*$';

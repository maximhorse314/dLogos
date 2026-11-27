BEGIN;

ALTER TABLE public.podcasts
  ADD COLUMN IF NOT EXISTS host_x_handle TEXT,
  ADD COLUMN IF NOT EXISTS social_links JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS hero_title TEXT,
  ADD COLUMN IF NOT EXISTS hero_description TEXT;

UPDATE public.podcasts
SET
  host_x_handle = 'dwarkesh_sp',
  social_links = '[
    {"name":"X","url":"https://twitter.com/dwarkeshpodcast"},
    {"name":"YouTube","url":"https://www.youtube.com/@DwarkeshPatel"},
    {"name":"Apple Podcasts","url":"https://podcasts.apple.com/us/podcast/dwarkesh-podcast/id1516093381"},
    {"name":"Spotify","url":"https://open.spotify.com/show/4JH4tybY1zX6e5hjCwU6gF"},
    {"name":"Substack","url":"https://www.dwarkesh.com/"},
    {"name":"RSS","url":"https://apple.dwarkesh-podcast.workers.dev/feed.rss"}
  ]'::jsonb,
  hero_title = 'Help Dwarkesh Find His Next Great Guest',
  hero_description = 'Dwarkesh is looking for the next David Reich, Sarah Paine, or Adam Brown - guests who can reveal surprising depth on fundamental topics.'
WHERE slug IN (
  'dwarkesh-podcast',
  'dwarkesh-podcast-9e1ec162',
  'dwarkesh-podcast-417b8c2c'
);

COMMIT;

-- The X profile lookup leaves the database (2026-10-30).
--
-- `handle_x_profile_lookup()` (BEFORE INSERT OR UPDATE on profiles, trigger
-- `handle_x_profile_lookup_trigger`) also called the `x-profile-fetcher` edge function through
-- pg_net (`net.http_post`) whenever a profile took a handle with no follower count >= 10,000. pg_net's
-- response table bloated (its TTL delete took 17.6% of the database's time).
--
-- The lookup is now the `profile.xHandleSet` side effect, sent by the profile writers' `effects`
-- (`services/opsRunner` `submitEffect`) and run by ops-runner's `side-effect` job
-- (`services/profiles` `enrichProfileFromX`, gated by ops-runner's external-sends switch).
-- docs/features/ops-runner/architecture.md, "Side effects".
--
-- Same function, same signature, same trigger: the handle formatting (a leading `@`) and the
-- node type from the row's own follower count stay; only the pg_net block is gone. Recreated from
-- its latest definition (20260610100005_speaker_rpcs_read_profiles.sql). The edge function stays,
-- with `verify_jwt = true` (supabase/config.toml).

CREATE OR REPLACE FUNCTION handle_x_profile_lookup()
RETURNS TRIGGER AS $$
DECLARE
  clean_x_handle text;
BEGIN
  -- Only proceed if x_handle changed and new x_handle is not null
  IF (TG_OP = 'INSERT' AND NEW.x_handle IS NOT NULL) OR
     (TG_OP = 'UPDATE' AND OLD.x_handle IS DISTINCT FROM NEW.x_handle AND NEW.x_handle IS NOT NULL) THEN

    -- Clean the x_handle (ensure it starts with @)
    IF NEW.x_handle LIKE '@%' THEN
      clean_x_handle := NEW.x_handle;
    ELSE
      clean_x_handle := '@' || NEW.x_handle;
    END IF;

    -- Update the cleaned x_handle
    NEW.x_handle := clean_x_handle;

    -- Node type from the row's own follower count; 'fan' (the safe default) until the
    -- `profile.xHandleSet` side effect reads the real count from X.
    IF COALESCE(NEW.x_follower_count, 0) >= 10000 THEN
      NEW.node_type := 'kol';
    ELSE
      NEW.node_type := 'fan';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

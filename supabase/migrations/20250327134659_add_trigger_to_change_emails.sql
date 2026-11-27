CREATE OR REPLACE FUNCTION public.handle_email_update(user_supabase_id UUID, new_email TEXT)
RETURNS VOID AS $$
DECLARE
  current_email TEXT;
BEGIN
  -- Get current email from profiles
  SELECT email INTO current_email FROM public.profiles WHERE supabase_user_id = user_supabase_id;
  
  -- If email is different, update it
  IF new_email IS DISTINCT FROM current_email THEN
    UPDATE public.profiles
    SET email = new_email,
        x_handle = NULL
    WHERE supabase_user_id = user_supabase_id;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create a wrapper function that can be called by the trigger
CREATE OR REPLACE FUNCTION public.handle_email_update_trigger()
RETURNS TRIGGER AS $$
BEGIN
  -- Call the parameterized function
  PERFORM public.handle_email_update(NEW.id, NEW.email);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create or replace the trigger
DROP TRIGGER IF EXISTS on_auth_user_email_updated ON auth.users;

-- Automatically syncs email changes from auth.users to public.profiles
CREATE TRIGGER on_auth_user_email_updated
  AFTER UPDATE ON auth.users
  FOR EACH ROW
  WHEN (OLD.email IS DISTINCT FROM NEW.email)
  EXECUTE FUNCTION public.handle_email_update_trigger();

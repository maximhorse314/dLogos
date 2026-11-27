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
    SET email = new_email
    WHERE supabase_user_id = user_supabase_id;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

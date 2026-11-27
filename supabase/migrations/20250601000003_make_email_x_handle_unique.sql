ALTER TABLE public.profiles
ADD CONSTRAINT profiles_email_unique UNIQUE (email);

ALTER TABLE public.profiles
ADD CONSTRAINT profiles_x_handle_unique UNIQUE (x_handle);

-- Add comment explaining constraints
COMMENT ON CONSTRAINT profiles_email_unique ON public.profiles IS 'Ensures email addresses are unique across all user profiles';
COMMENT ON CONSTRAINT profiles_x_handle_unique ON public.profiles IS 'Ensures Twitter handles are unique when present (NULL values allowed)';

-- Add constraint to ensure either email or x_handle must be present
ALTER TABLE public.profiles
ADD CONSTRAINT profiles_contact_not_null 
CHECK (NOT (email IS NULL AND x_handle IS NULL));

-- Add comment explaining the constraint
COMMENT ON CONSTRAINT profiles_contact_not_null ON public.profiles 
IS 'Ensures that at least one contact method (email or x_handle) is provided';

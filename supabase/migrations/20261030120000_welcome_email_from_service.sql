-- The welcome email leaves the database (docs/features/auth/architecture.md): the sign-in actions
-- send it from services/auth (sendWelcomeEmail, in after()) when a sign-in first links a profile to
-- its Supabase user. These triggers called the deep-login-email-sender edge function through pg_net
-- (net.http_post), which bloats net._http_response. The function call_deep_login_email_sender_webhook()
-- stays in the database, uncalled; the edge function stays deployed.
DROP TRIGGER IF EXISTS profiles_deep_login_insert_hook ON public.profiles;
DROP TRIGGER IF EXISTS profiles_deep_login_update_hook ON public.profiles;

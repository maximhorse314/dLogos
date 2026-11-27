-- Ensure the trigger exists for campaign signature emails
-- Drop and recreate to make sure it's properly attached

-- First drop the trigger if it exists
DROP TRIGGER IF EXISTS campaign_signatures_email_send_hook ON public.campaign_signatures;

-- Recreate the trigger
CREATE TRIGGER campaign_signatures_email_send_hook
AFTER INSERT ON public.campaign_signatures
FOR EACH ROW
EXECUTE FUNCTION public.call_campaign_signatures_email_sender_webhook();

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.call_campaign_signatures_email_sender_webhook() TO authenticated;
GRANT EXECUTE ON FUNCTION public.call_campaign_signatures_email_sender_webhook() TO service_role;
GRANT EXECUTE ON FUNCTION public.call_campaign_signatures_email_sender_webhook() TO anon;

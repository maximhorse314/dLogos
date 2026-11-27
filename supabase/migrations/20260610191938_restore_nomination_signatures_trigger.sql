-- Restore missing trigger for nomination_signatures notifications

DROP TRIGGER IF EXISTS nomination_signatures_notification_hook
ON public.nomination_signatures;

CREATE TRIGGER nomination_signatures_notification_hook
  AFTER INSERT ON public.nomination_signatures
  FOR EACH ROW
  EXECUTE FUNCTION public.call_nomination_signature_notifications();
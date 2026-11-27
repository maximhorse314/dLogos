"use client";

import { useActionState, useEffect, useState, useSyncExternalStore } from "react";
import { Check } from "lucide-react";
import { subscribeNewsletter } from "../actions";
import { NewsletterFields } from "../NewsletterFields";
import s from "../siteFooter.module.css";

/** Same key the Pages footers write, so a returning subscriber stays recognised. */
const NEWSLETTER_STORAGE_KEY = "dlogos_newsletter_subscribed";

const noSubscribe = () => () => {};
function readRemembered(): boolean {
  try {
    return localStorage.getItem(NEWSLETTER_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

/**
 * The Art of Dialogos signup, over the `subscribeNewsletter` Server Action.
 * Loaded by `LazyNewsletter` when the footer nears the viewport; until then the
 * server's copy of the same fields stands in. `landing.newsletterSubscribed` is captured by
 * the action on the server once Resend accepted the address.
 */
export function NewsletterForm() {
  const [state, action, pending] = useActionState(subscribeNewsletter, null);
  const [email, setEmail] = useState("");
  // A previous session's subscription; the server can't know it.
  const remembered = useSyncExternalStore(noSubscribe, readRemembered, () => false);

  useEffect(() => {
    if (!state?.success) return;
    try {
      localStorage.setItem(NEWSLETTER_STORAGE_KEY, "true");
    } catch {
      // Not remembered across sessions; still subscribed.
    }
  }, [state]);

  if (state?.success || remembered) {
    return (
      <p className={s.newsDone} role="status">
        <Check size={16} aria-hidden="true" />
        {state?.message ?? "You're subscribed."}
      </p>
    );
  }

  return (
    <NewsletterFields
      action={action}
      pending={pending}
      value={email}
      onChange={setEmail}
      error={state && !state.success ? state.message : undefined}
    />
  );
}

import { useCallback, useEffect, useState } from "react";
import { Check, Shield } from "lucide-react";

import { recordLandingNewsletterSubscribed } from "@/prototypes/delphi-landing/components/analytics";
import s from "./siteFooter.module.css";

/** Same key the old footers wrote, so a returning subscriber stays recognised. */
const NEWSLETTER_STORAGE_KEY = "dlogos_newsletter_subscribed";

/**
 * Real signup: posts to the app's POST /api/v2/newsletter/subscribe (the Art of
 * Dialogos audience). Success is recorded only after the endpoint accepts it.
 */
export function FooterNewsletter() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState("");
  const [subscribed, setSubscribed] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(NEWSLETTER_STORAGE_KEY) === "true") setSubscribed(true);
    } catch {
      /* storage blocked: treat as not subscribed */
    }
  }, []);

  const subscribe = useCallback(async () => {
    if (!email.trim()) {
      setStatus("error");
      setMessage("Enter your email address.");
      return;
    }
    setStatus("loading");
    setMessage("");
    try {
      const res = await fetch("/api/v2/newsletter/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      if (!data.success) {
        setStatus("error");
        setMessage("We couldn't subscribe you. Try again.");
        return;
      }
      // The route reports a repeat signup only in its message text.
      const already = /already subscribed/i.test(String(data.data?.message ?? ""));
      recordLandingNewsletterSubscribed(already ? "already_subscribed" : "subscribed");
      setStatus("success");
      setMessage(already ? "You're already subscribed." : "You're subscribed.");
      setEmail("");
      setSubscribed(true);
      try {
        localStorage.setItem(NEWSLETTER_STORAGE_KEY, "true");
      } catch {
        /* storage blocked */
      }
    } catch {
      setStatus("error");
      setMessage("We couldn't reach the server. Try again.");
    }
  }, [email]);

  return (
    <div className={s.news}>
      <p className={s.newsTitle}>
        Subscribe to the <em>Art of Dialogos</em>
      </p>
      <p className={s.newsSub}>Weekly conversations shaping the world.</p>
      {subscribed ? (
        <p className={s.newsDone} role="status">
          <Check size={16} aria-hidden="true" />
          {status === "success" && message ? message : "You're subscribed."}
        </p>
      ) : (
        <form
          className={s.newsField}
          onSubmit={(e) => {
            e.preventDefault();
            void subscribe();
          }}
        >
          <label className={s.srOnly} htmlFor="site-footer-email">
            Email address
          </label>
          <input
            id="site-footer-email"
            className={s.newsInput}
            type="email"
            autoComplete="email"
            placeholder="you@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={status === "loading"}
          />
          <button type="submit" className={s.newsButton} disabled={status === "loading"}>
            {status === "loading" ? "Subscribing" : "Subscribe"}
          </button>
        </form>
      )}
      {status === "error" && message ? (
        <p className={s.newsError} role="alert">
          {message}
        </p>
      ) : null}
      {!subscribed && (
        <p className={s.newsFine}>
          <Shield size={12} aria-hidden="true" />
          No spam. Unsubscribe any time.
        </p>
      )}
    </div>
  );
}

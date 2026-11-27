import { Shield } from "lucide-react";
import s from "./siteFooter.module.css";

/**
 * The signup field (one field with the button inside it) and its fine print.
 * No hooks, so the server renders it as the placeholder and the lazily loaded
 * `NewsletterForm` renders the same markup once it arrives: nothing moves.
 */
export function NewsletterFields({
  action,
  pending = false,
  value,
  onChange,
  error,
}: {
  /** A Server Action (its result is read by `useActionState`, not the form). */
  action: (form: FormData) => unknown;
  pending?: boolean;
  value?: string;
  onChange?: (value: string) => void;
  /** The last attempt's user-facing failure. */
  error?: string;
}) {
  return (
    <>
      <form className={s.newsField} action={action as (form: FormData) => void}>
        <label className={s.srOnly} htmlFor="site-footer-email">
          Email address
        </label>
        <input
          id="site-footer-email"
          className={s.newsInput}
          type="email"
          name="email"
          required
          autoComplete="email"
          placeholder="you@email.com"
          {...(onChange ? { value, onChange: (e) => onChange(e.target.value) } : {})}
          disabled={pending}
        />
        <button type="submit" className={s.newsButton} disabled={pending}>
          {pending ? "Subscribing" : "Subscribe"}
        </button>
      </form>
      {error ? (
        <p className={s.newsError} role="alert">
          {error}
        </p>
      ) : null}
      <p className={s.newsFine}>
        <Shield size={12} aria-hidden="true" />
        No spam. Unsubscribe any time.
      </p>
    </>
  );
}

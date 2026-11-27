import { ATTRIBUTION_LIMITS, AttributionSchema, type Attribution } from "@/schemas/attribution";

/**
 * WHERE A FAN CAME FROM, carried to the moment they act.
 *
 * A fan lands on a nomination page from a share link (`?ref=`) or a campaign link
 * (`utm_*`), then votes or pledges on `/nominate`, whose URL is rebuilt from the flow's
 * own fields and carries neither. So the landing is recorded once, per tab, and read
 * back by the writes that need it: the vote chokepoint (`referrer_code`) and the pledge
 * consent (the `consent_affirmed` event's payload).
 *
 * THE RULES:
 *   - A URL with `ref` or any `utm_*` tag is a new touch and replaces the record whole.
 *     Merging would pair one link's ref with another link's campaign.
 *   - With no tags, an outside referrer is recorded only when nothing is recorded yet.
 *     A sign-in or payment round trip comes back from accounts.google.com or Stripe, and
 *     that must not overwrite where the fan really came from.
 *   - Moving around inside the site records nothing.
 *
 * sessionStorage, not localStorage: one tab is one visit, and a link opened next week
 * should not be credited to this week's newsletter. Every storage call is guarded, so a
 * private window or blocked storage means no attribution, never a failed vote.
 */

export const ATTRIBUTION_STORAGE_KEY = "dlogos:attribution";

const UTM_PARAMS = ["utm_source", "utm_medium", "utm_campaign"] as const;

/** The vote API's own limit on `referrer_code`. A longer value makes it refuse the whole vote. */
const REFERRER_CODE = /^[A-Za-z0-9]{1,10}$/;

function clip(value: string | null | undefined, max: number): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
}

function load(): Attribution | null {
  try {
    const raw = window.sessionStorage.getItem(ATTRIBUTION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = AttributionSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function save(attribution: Attribution): void {
  try {
    window.sessionStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(attribution));
  } catch {
    // Storage blocked or full. The caller still gets this visit's record back.
  }
}

function outsideHost(referrer: string, origin: string): string | undefined {
  if (!referrer) return undefined;
  try {
    const url = new URL(referrer);
    return url.origin === origin ? undefined : clip(url.hostname, ATTRIBUTION_LIMITS.referrerHost);
  } catch {
    return undefined;
  }
}

function resolve(): Attribution | null {
  if (typeof window === "undefined") return null;

  const { search, pathname, origin } = window.location;
  const params = new URLSearchParams(search);
  const landing_path = clip(pathname, ATTRIBUTION_LIMITS.landingPath) ?? "/";
  const captured_at = new Date().toISOString();

  const tagged: Partial<Attribution> = {};
  const ref = clip(params.get("ref"), ATTRIBUTION_LIMITS.ref);
  if (ref) tagged.ref = ref;
  for (const key of UTM_PARAMS) {
    const value = clip(params.get(key), ATTRIBUTION_LIMITS.utm);
    if (value) tagged[key] = value;
  }
  if (Object.keys(tagged).length > 0) {
    const record = { ...tagged, landing_path, captured_at };
    save(record);
    return record;
  }

  const stored = load();
  if (stored) return stored;

  const referrer_host = outsideHost(document.referrer, origin);
  if (!referrer_host) return null;
  const record = { referrer_host, landing_path, captured_at };
  save(record);
  return record;
}

/** Record this page load's attribution, if it carries any. Mounted once by the root layout. */
export function rememberAttribution(): void {
  resolve();
}

/**
 * The record a write should send. It re-reads the current URL first, so a tagged page
 * still counts if the fan acts before the root layout's capture has run.
 */
export function readAttribution(): Attribution | null {
  return resolve();
}

/** The `ref` as a vote's `referrer_code`, or nothing when the vote API would refuse it. */
export function referrerCodeOf(attribution: Pick<Attribution, "ref"> | null | undefined): string | undefined {
  const ref = attribution?.ref;
  return ref && REFERRER_CODE.test(ref) ? ref : undefined;
}

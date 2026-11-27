import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import { isDemoMode } from "@/mocks/demo/flags";

/**
 * THE NEWSLETTER: adds an email to the Art of Dialogos audience in Resend. Called by the site
 * footer's Server Action (rate limit and the email check are its `guard`'s).
 *
 * An intentional server-side Resend use, kept by decision (2026-10-12): the newsletter stays on
 * Resend. It is not the deprecated supporter-event sync (`constants/resend/`), so it carries no
 * DEPRECATED mark.
 */

/** Art of Dialogos audience segment. */
const ART_OF_DIALOGOS_AUDIENCE_ID = "b2562ab7-670e-46cf-aa67-7a12f4a155fb";

export interface NewsletterSubscribeInput {
  email: string;
  firstName?: string;
  lastName?: string;
}

export interface NewsletterSubscription {
  alreadySubscribed: boolean;
  contactId?: string;
}

/**
 * Subscribes the address. An existing contact is not an error (`alreadySubscribed: true`).
 * Demo mode never reaches Resend (`unavailable`); a missing key or a Resend failure is thrown raw
 * (`callService` reports it).
 */
export async function subscribe(_db: Db, input: NewsletterSubscribeInput): Promise<NewsletterSubscription> {
  if (isDemoMode()) throw new AppError("unavailable", { details: { reason: "demo mode" } });
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("RESEND_API_KEY is not set");
  // Loaded on use: the footer's subscribe action is on every page's path.
  const { Resend } = await import("resend");
  const { data, error } = await new Resend(apiKey).contacts.create({
    email: input.email,
    firstName: input.firstName || undefined,
    lastName: input.lastName || undefined,
    unsubscribed: false,
    audienceId: ART_OF_DIALOGOS_AUDIENCE_ID,
  });
  if (error) {
    // Resend reports an existing contact as an error.
    if (error.message?.includes("already exists")) return { alreadySubscribed: true };
    throw new Error(`[newsletter] Resend refused the contact: ${error.name ?? "error"}`, { cause: error });
  }
  return { alreadySubscribed: false, contactId: data?.id };
}

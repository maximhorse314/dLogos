"use server";

import { after } from "next/server";
import { z } from "zod";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { guard, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { subscribe } from "@/services/newsletter";

export interface NewsletterState {
  success: boolean;
  /** User-facing. */
  message: string;
  /** Developer-facing code, null on success. */
  error: string | null;
  outcome?: "subscribed" | "already_subscribed";
}

const Input = z.object({ email: z.string().trim().email().max(254) });

/**
 * The footer's Art of Dialogos signup (`services/newsletter` `subscribe`), under the former
 * route's rate limit (5 a minute per IP). The form's `useActionState` action; bound to `null` it is
 * also the server-rendered form's action, so a submit before the form's code arrives still
 * subscribes. `landing.newsletterSubscribed` is captured here once Resend accepted the address.
 */
export async function subscribeNewsletter(_prev: NewsletterState | null, form: FormData): Promise<NewsletterState> {
  try {
    const email = form.get("email");
    const { input } = await guard(
      { email: typeof email === "string" ? email : "" },
      {
        schema: Input,
        limit: { key: "/api/v2/newsletter/subscribe", max: 5 },
        messages: { invalid_input: "That doesn't look like an email address." },
      },
    );
    const reply = await callService(subscribe, { email: input.email }, (r) => {
      if (!r.ok) return { message: "We couldn't subscribe you. Try again." };
      const outcome = r.data.alreadySubscribed ? "already_subscribed" : "subscribed";
      after(() => captureServerEvent(ANALYTICS_EVENTS.landing.newsletterSubscribed, { surface: "footer", outcome }));
      return { message: r.data.alreadySubscribed ? "You're already subscribed." : "You're subscribed." };
    });
    return { success: true, message: reply.message ?? "You're subscribed.", error: null, outcome: reply.data.alreadySubscribed ? "already_subscribed" : "subscribed" };
  } catch (error) {
    const envelope = toEnvelope(error);
    return { success: false, message: envelope.message ?? "We couldn't subscribe you. Try again.", error: envelope.error };
  }
}

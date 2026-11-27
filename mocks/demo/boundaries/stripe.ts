// Fake Stripe for demo mode, served through lib/pledging/stripe getStripe().
// Only the surface boost-checkout uses; everything else fail-closes via Proxy.
//
// Demo-grade shortcut: the boost is marked PAID at session-create time (the
// real system confirms via the checkout.session.completed webhook, which is
// dead in demo). Hosted sessions return the success_url directly as the
// checkout url, so "checkout" is an instant redirect back to the guest page
// with boost=success - no payment form. The embedded variant (the boost
// step) returns a demo client secret, which the browser's fake Stripe.js
// (./stripeJs.ts) accepts and completes with its own Pay button.
import { getDemoStore } from "../store";

const SAFE = new Set(["$$typeof", "asymmetricMatch", "nodeType", "toJSON", "inspect", "then"]);

function failClosed(path: string): unknown {
  return new Proxy(
    {},
    {
      get(_t, prop) {
        if (typeof prop === "symbol" || SAFE.has(String(prop))) return undefined;
        throw new Error(`[demo] unmocked stripe surface: ${path}.${String(prop)}`);
      },
    },
  );
}

interface SessionParams {
  metadata?: Record<string, string>;
  success_url?: string;
  ui_mode?: string;
  [k: string]: unknown;
}

export function createDemoStripe(): unknown {
  const checkout = {
    sessions: {
      create: async (params: SessionParams) => {
        const store = getDemoStore();
        const boosts = store.table("nomination_boosts");
        const boostId = params.metadata?.boost_id ?? null;
        const sessionId = `cs_demo_${String(boosts.length).padStart(4, "0")}`;

        // Confirm at create: flip the pending row the checkout just inserted. Checkout writes through
        // Drizzle (services/boosts/checkout.ts), so the row is in the demo database; a row the store
        // holds too is flipped there as well.
        const paidAt = new Date().toISOString();
        if (boostId) {
          const { getDemoDb } = await import("@/db/demo");
          const { eq } = await import("drizzle-orm");
          const { nominationBoosts } = await import("@/db/schema");
          await (await getDemoDb()).update(nominationBoosts).set({ status: "paid", paidAt, stripeCheckoutSessionId: sessionId }).where(eq(nominationBoosts.id, boostId));
        }
        const row = boostId ? boosts.find((b) => b.id === boostId) : undefined;
        if (row) {
          row.status = "paid";
          row.paid_at = paidAt;
          row.stripe_checkout_session_id = sessionId;
        }

        const isEmbedded = !!params.ui_mode;
        return {
          id: sessionId,
          url: isEmbedded
            ? null
            : (params.success_url ?? "").replace("{CHECKOUT_SESSION_ID}", sessionId) || null,
          client_secret: isEmbedded ? `cs_demo_secret_${sessionId}` : null,
        };
      },
      retrieve: async (id: string) => ({ id, status: "complete", payment_status: "paid" }),
    },
  };

  return new Proxy(
    { checkout },
    {
      get(target, prop) {
        if (typeof prop === "symbol") return Reflect.get(target, prop);
        if (prop in target) return Reflect.get(target, prop);
        if (SAFE.has(String(prop))) return undefined;
        return failClosed(`stripe.${String(prop)}`);
      },
    },
  );
}

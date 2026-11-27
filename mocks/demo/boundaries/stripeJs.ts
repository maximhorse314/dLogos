// Fake Stripe.js for demo mode: the BROWSER Stripe seam, served by lib/pledging/stripeJs
// loadStripeJs() when NEXT_PUBLIC_DEMO_MODE is set. No script is injected and nothing reaches
// Stripe (the demo has no publishable key; Stripe("") throws). Only the surface the app mounts:
//
// - Embedded Checkout (the boost's pay step): createEmbeddedCheckoutPage fetches the session's
//   client secret through the page's own Server Action, whose demo server Stripe marks the boost
//   paid at create (./stripe.ts), then mounts a demo frame. Its button calls the page's
//   onComplete, so the step confirms the row by polling, as after a real payment.
// - Elements (the pledge step's and the pledge screens' card form): a demo frame that reports
//   ready; submit() and every confirm refuse with a message. The demo server has no SetupIntents,
//   so a pledge cannot be made in demo.
//
// Anything else fail-closes, like the server fake.
import type { Stripe } from "@stripe/stripe-js";

export const DEMO_CARD_REFUSAL = "Card payments are off in the demo. Nothing was charged.";

const SAFE = new Set(["$$typeof", "asymmetricMatch", "nodeType", "toJSON", "inspect", "then"]);

const refuse = async () => ({ error: { type: "validation_error", message: DEMO_CARD_REFUSAL } });

function failClosed<T extends object>(path: string, surface: T): T {
  return new Proxy(surface, {
    get(target, prop) {
      if (typeof prop === "symbol" || prop in target) return Reflect.get(target, prop);
      if (SAFE.has(prop)) return undefined;
      throw new Error(`[demo] unmocked stripe.js surface: ${path}.${prop}`);
    },
  });
}

/** The frame the demo draws where Stripe's iframe would be: follows the page's text colour. */
function drawFrame(node: HTMLElement, text: string, action?: { label: string; onClick: () => void }) {
  const box = document.createElement("div");
  box.setAttribute("data-demo-stripe", "");
  box.style.cssText = "border:1px dashed currentColor;border-radius:12px;padding:20px 16px;text-align:center;opacity:.85";
  const line = document.createElement("p");
  line.textContent = text;
  line.style.margin = action ? "0 0 12px" : "0";
  box.append(line);
  if (action) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = action.label;
    button.style.cssText = "border:0;border-radius:999px;padding:10px 20px;font:inherit;font-weight:600;color:#fff;background:#0284c7;cursor:pointer";
    button.addEventListener("click", action.onClick);
    box.append(button);
  }
  node.replaceChildren(box);
}

const target = (where: string | HTMLElement) => (typeof where === "string" ? document.querySelector<HTMLElement>(where) : where);

interface EmbeddedOptions {
  clientSecret?: string;
  fetchClientSecret?: () => Promise<string>;
  onComplete?: () => void;
}

async function createEmbeddedCheckoutPage(options: EmbeddedOptions) {
  if (!options.clientSecret) await options.fetchClientSecret?.();
  let node: HTMLElement | null = null;
  let paid = false;
  const clear = () => {
    node?.replaceChildren();
    node = null;
  };
  return failClosed("embeddedCheckout", {
    mount(where: string | HTMLElement) {
      node = target(where);
      if (!node) return;
      drawFrame(node, "Demo checkout: no card is charged.", {
        label: "Pay (demo)",
        onClick: () => {
          if (paid) return;
          paid = true;
          options.onComplete?.();
        },
      });
    },
    unmount: clear,
    destroy: clear,
  });
}

type Listener = (event: unknown) => void;

function createPaymentElement() {
  const listeners = new Map<string, Set<Listener>>();
  let node: HTMLElement | null = null;
  const ready = () => queueMicrotask(() => listeners.get("ready")?.forEach((cb) => cb({ elementType: "payment" })));
  const element = failClosed("paymentElement", {
    mount(where: string | HTMLElement) {
      node = target(where);
      if (!node) return;
      drawFrame(node, DEMO_CARD_REFUSAL);
      ready();
    },
    on(event: string, cb: Listener) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(cb);
      if (event === "ready" && node) ready();
      return element;
    },
    off(event: string, cb: Listener) {
      listeners.get(event)?.delete(cb);
      return element;
    },
    update() {},
    focus() {},
    blur() {},
    clear() {},
    collapse() {},
    unmount() {
      node?.replaceChildren();
      node = null;
    },
    destroy() {
      node?.replaceChildren();
      node = null;
      listeners.clear();
    },
  });
  return element;
}

function createElements() {
  return failClosed("elements", {
    create: () => createPaymentElement(),
    getElement: () => null,
    update() {},
    fetchUpdates: async () => ({}),
    submit: refuse,
  });
}

export function createDemoStripeJs(): Stripe {
  return failClosed("stripe", {
    elements: createElements,
    createEmbeddedCheckoutPage,
    // react-stripe-js checks these four exist before it accepts the instance.
    createToken: refuse,
    createPaymentMethod: refuse,
    confirmCardPayment: refuse,
    confirmSetup: refuse,
    confirmPayment: refuse,
    registerAppInfo() {},
    _registerWrapper() {},
  }) as unknown as Stripe;
}

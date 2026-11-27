// The browser Stripe seam: demo mode gets the fake Stripe.js (no key, no script, no real host),
// and the fake carries the boost's embedded checkout and the pledge card form.
import type { Stripe } from "@stripe/stripe-js";
import { createDemoStripeJs, DEMO_CARD_REFUSAL } from "../boundaries/stripeJs";

const loadStripe = jest.fn(async () => null);
jest.mock("@stripe/stripe-js/pure", () => ({ loadStripe: (...a: unknown[]) => loadStripe(...(a as [])) }));

type Loose = Record<string, (...a: unknown[]) => unknown>;
const loose = (stripe: Stripe) => stripe as unknown as Loose;

describe("loadStripeJs", () => {
  const env = process.env.NEXT_PUBLIC_DEMO_MODE;
  afterEach(() => {
    process.env.NEXT_PUBLIC_DEMO_MODE = env;
    loadStripe.mockClear();
  });

  it("is the demo's fake in demo mode, and never loads Stripe.js", async () => {
    process.env.NEXT_PUBLIC_DEMO_MODE = "1";
    let stripe: Stripe | null = null;
    await jest.isolateModulesAsync(async () => {
      const { loadStripeJs } = await import("@/lib/pledging/stripeJs");
      stripe = await loadStripeJs();
      expect(loadStripeJs()).toBe(loadStripeJs());
    });
    expect(typeof (stripe as unknown as Loose).createEmbeddedCheckoutPage).toBe("function");
    expect(loadStripe).not.toHaveBeenCalled();
  });

  it("is Stripe.js with the publishable key otherwise", async () => {
    delete process.env.NEXT_PUBLIC_DEMO_MODE;
    await jest.isolateModulesAsync(async () => {
      const { loadStripeJs } = await import("@/lib/pledging/stripeJs");
      await loadStripeJs();
    });
    expect(loadStripe).toHaveBeenCalledTimes(1);
  });
});

describe("the demo Stripe.js", () => {
  it("passes react-stripe-js's instance check", () => {
    const stripe = loose(createDemoStripeJs());
    for (const fn of ["elements", "createToken", "createPaymentMethod", "confirmCardPayment"]) expect(typeof stripe[fn]).toBe("function");
  });

  it("embedded checkout: fetches the session, mounts a frame, and completes once on Pay", async () => {
    const fetchClientSecret = jest.fn(async () => "cs_demo_secret");
    const onComplete = jest.fn();
    const checkout = (await loose(createDemoStripeJs()).createEmbeddedCheckoutPage({ fetchClientSecret, onComplete })) as Loose;
    expect(fetchClientSecret).toHaveBeenCalledTimes(1);
    const node = document.createElement("div");
    checkout.mount(node);
    expect(node.textContent).toContain("no card is charged");
    const pay = node.querySelector("button")!;
    pay.click();
    pay.click();
    expect(onComplete).toHaveBeenCalledTimes(1);
    checkout.destroy();
    expect(node.childNodes).toHaveLength(0);
  });

  it("embedded checkout: a refused session rejects, as Stripe's does", async () => {
    const fetchClientSecret = jest.fn(async () => {
      throw new Error("refused");
    });
    await expect(loose(createDemoStripeJs()).createEmbeddedCheckoutPage({ fetchClientSecret })).rejects.toThrow("refused");
  });

  it("card form: reports ready, and refuses the card with a message", async () => {
    const elements = loose(createDemoStripeJs()).elements({ mode: "setup" }) as Loose;
    const card = elements.create("payment", {}) as Loose;
    const onReady = jest.fn();
    const node = document.createElement("div");
    card.mount(node);
    card.on("ready", onReady);
    await Promise.resolve();
    expect(onReady).toHaveBeenCalled();
    expect(node.textContent).toBe(DEMO_CARD_REFUSAL);
    expect(await elements.submit()).toEqual({ error: expect.objectContaining({ message: DEMO_CARD_REFUSAL }) });
    expect(await loose(createDemoStripeJs()).confirmSetup({})).toEqual({ error: expect.objectContaining({ message: DEMO_CARD_REFUSAL }) });
  });

  it("fails closed on any other surface", () => {
    expect(() => loose(createDemoStripeJs()).redirectToCheckout).toThrow("[demo] unmocked stripe.js surface: stripe.redirectToCheckout");
    expect((createDemoStripeJs() as unknown as { then?: unknown }).then).toBeUndefined();
  });
});

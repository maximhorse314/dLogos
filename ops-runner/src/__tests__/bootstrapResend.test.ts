// Bypass the rate-limit throttle so this test doesn't run for several seconds.
jest.mock("../services/resend/callResend", () => ({
  callResend: <T>(fn: () => Promise<T>) => fn(),
}));

import { provisionResend } from "../scripts/bootstrap-resend";
import { CONTACT_PROPERTIES, GLOBAL_SEGMENTS, EVENT_REGISTRY } from "@/constants/resend";
import { fakeSegmentsDb } from "./helpers/fakeSegmentsDb";

function fakeResend() {
  return {
    contactProperties: { create: jest.fn(async () => ({ data: { id: "p" }, error: null })) },
    segments: {
      create: jest.fn(async ({ name }: any) => ({ data: { id: `seg_${name}` }, error: null })),
      remove: jest.fn(async () => ({ data: {}, error: null })),
    },
    contacts: { segments: { add: jest.fn() } },
    post: jest.fn(async () => ({ data: { object: "event" }, error: null })),
  } as any;
}

it("provisions every property, global segment (recorded), and the event", async () => {
  const resend = fakeResend();
  const db = fakeSegmentsDb();
  const result = await provisionResend({ resend, db, enabled: true } as never);

  // All properties created.
  expect(resend.contactProperties.create).toHaveBeenCalledTimes(CONTACT_PROPERTIES.length);
  // All global segments created in Resend AND recorded in resend_segments.
  const globalCount = Object.keys(GLOBAL_SEGMENTS).length;
  expect(resend.segments.create).toHaveBeenCalledTimes(globalCount);
  expect(db.state.size).toBe(globalCount);
  // Every registered event definition created via the generic POST /events.
  const registeredEvents = Object.values(EVENT_REGISTRY);
  expect(resend.post).toHaveBeenCalledTimes(registeredEvents.length);
  for (const entry of registeredEvents) {
    expect(resend.post).toHaveBeenCalledWith("/events", { name: entry.resendEvent });
  }
  expect(result).toEqual({ properties: CONTACT_PROPERTIES.length, segments: globalCount, events: registeredEvents.length });
});

it("ignores 'already exists' errors and still resolves", async () => {
  const resend = fakeResend();
  resend.contactProperties.create = jest.fn(async () => ({ data: null, error: { message: "Property already exists" } }));
  resend.post = jest.fn(async () => ({ data: null, error: { message: "Event already exists" } }));
  await expect(provisionResend({ resend, db: fakeSegmentsDb(), enabled: true } as never)).resolves.toEqual(
    expect.objectContaining({ properties: CONTACT_PROPERTIES.length, events: Object.keys(EVENT_REGISTRY).length })
  );
});

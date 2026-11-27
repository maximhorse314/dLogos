import { resendSupporterEventJob, RESEND_SUPPORTER_EVENT_TYPE } from "../queue/jobs/resendSupporterEvent";
import { getRegistration } from "../queue/registry";

it("registers the resend-supporter-event job", () => {
  expect(RESEND_SUPPORTER_EVENT_TYPE).toBe("resend-supporter-event");
  expect(getRegistration(RESEND_SUPPORTER_EVENT_TYPE)).toBeDefined();
  expect(typeof resendSupporterEventJob.submit).toBe("function");
});

/** @jest-environment node */
// The dashboard's signed-out answer (its board hole found no session): the stale hint is cleared and
// the visitor goes to the landing, which then does not send them back (no loop).
import { leaveForLanding } from "../SignedOutHome";

describe("SignedOutHome", () => {
  it("clears the hint and replaces the page with the landing", () => {
    const doc = { cookie: "dlogos_signed_in=1" };
    const location = { replace: jest.fn() };
    leaveForLanding(doc, location);
    expect(doc.cookie).toMatch(/^dlogos_signed_in=; Path=\/; SameSite=Lax; Max-Age=0/);
    expect(location.replace).toHaveBeenCalledWith("/");
  });
});

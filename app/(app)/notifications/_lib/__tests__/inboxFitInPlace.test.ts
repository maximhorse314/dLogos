import { fitMatches } from "@/app/_shared/lib/__tests__/fitInPlace";
import { INBOX_FIT_ID, INBOX_FIT_ROOT } from "../inboxFit";

describe("INBOX_FIT_ROOT: the fit applies only once its <style> is in place (page playbook §5)", () => {
  it("never while its <style> waits in React's hidden block, and once revealed", () => {
    expect(fitMatches(INBOX_FIT_ROOT, INBOX_FIT_ID, "inside")).toEqual({ waiting: false, inPlace: true });
  });
});

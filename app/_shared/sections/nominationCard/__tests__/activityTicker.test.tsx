/**
 * The home page's featured slide wears the ticker with room around it (2026-10-07 review:
 * the pill sat against the votes line and read as cramped). The grid cards keep their
 * fixed 32px box, which their equal-height rows depend on, so the slide passes its own
 * class rather than the shared rule changing.
 */
import { render } from "@testing-library/react";
import { ActivityTicker } from "../ActivityTicker";

const activity = [{ id: "a1", kind: "vote", actorName: "Omri Goldstein", createdAt: "2026-09-01T00:00:00.000Z" }];

it("appends a caller's class to the live ticker", () => {
  const { container } = render(
    <ActivityTicker activity={activity} asOf="2026-10-07T00:00:00.000Z" reserveHeight={false} className="roomy" />
  );
  const ticker = container.querySelector("[data-nomination-activity='live']");
  expect(ticker?.className).toContain("roomy");
});

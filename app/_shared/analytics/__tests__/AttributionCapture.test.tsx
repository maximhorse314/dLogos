import { render } from "@testing-library/react";
import { AttributionCapture } from "../AttributionCapture";
import { ATTRIBUTION_STORAGE_KEY } from "@/lib/attribution";

/**
 * The root layout mounts this once per full page load, which is the landing: the moment
 * the URL still carries `?ref=` and the `utm_*` tags, before the fan moves to /nominate.
 */
beforeEach(() => {
  window.sessionStorage.clear();
});

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

it("records the landing's ref and campaign tags for the rest of the visit", () => {
  window.history.replaceState(null, "", "/podcasts/jre/guests/saylor?ref=AB12CD&utm_source=newsletter");

  render(<AttributionCapture />);

  const stored = JSON.parse(window.sessionStorage.getItem(ATTRIBUTION_STORAGE_KEY) ?? "null");
  expect(stored).toEqual(
    expect.objectContaining({ ref: "AB12CD", utm_source: "newsletter", landing_path: "/podcasts/jre/guests/saylor" })
  );
});

it("renders nothing", () => {
  const { container } = render(<AttributionCapture />);
  expect(container).toBeEmptyDOMElement();
});

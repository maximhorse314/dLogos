/**
 * The terms and privacy pages are where the pledge model becomes legally
 * operative, so what they say has to be the same as what the pledge flow says
 * and what the hashed consent authorizes. That is only true if all three RENDER
 * the same strings, and the only way to prove it is to compare against the
 * imported constants rather than against a copy of the sentence typed in here.
 * A test that restates the sentence would keep passing after the copy source is
 * reworded and the page is not.
 *
 * Lives under `__tests__/pages/` deliberately: a test file anywhere under
 * `pages/` that is not `pages/api/` is collected as a ROUTE by `next build` and
 * breaks the production build (g148).
 */
jest.mock("@/components/SEOHead", () => ({
  __esModule: true,
  default: () => null,
}));

import { readFileSync } from "fs";
import { resolve } from "path";

import { render, screen } from "@testing-library/react";
import TermsOfService from "@/pages/pages/terms";
import PrivacyPolicy from "@/pages/pages/privacy";
import {
  HOW_PLEDGING_WORKS,
  PLEDGE_AGENCY_SENTENCE,
  PLEDGE_CONSENT_CLAUSES,
  PLEDGE_NOT_DEDUCTIBLE_SENTENCE,
  PLEDGE_REVOCATION_SENTENCE,
} from "@/lib/pledging/copy";

describe("Terms of Service — the pledge section", () => {
  beforeEach(() => {
    render(<TermsOfService />);
  });

  it("has a pledge section in the page's own numbered structure", () => {
    expect(screen.getByRole("heading", { name: "6. Pledges" })).toBeInTheDocument();
    // The sections after it were renumbered rather than colliding on 6.
    expect(screen.getByRole("heading", { name: "7. Termination" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "11. Contact Information" })).toBeInTheDocument();
  });

  it("renders the mechanism from the shared copy source", () => {
    const list = screen.getByTestId("terms-how-pledging-works");
    for (const point of HOW_PLEDGING_WORKS) {
      expect(list).toHaveTextContent(point);
    }
  });

  it("states agency, revocation and the renewal ceiling verbatim from the source", () => {
    expect(screen.getByTestId("terms-agency")).toHaveTextContent(PLEDGE_AGENCY_SENTENCE);
    expect(screen.getByTestId("terms-revocation")).toHaveTextContent(PLEDGE_REVOCATION_SENTENCE);
    expect(screen.getByTestId("terms-renewal")).toHaveTextContent(PLEDGE_CONSENT_CLAUSES.renewal());
  });

  it("names the charge trigger and its window", () => {
    expect(screen.getByText(/single charge, if and when the episode is published/i)).toBeInTheDocument();
  });

  it("says the fee and the earmark are authorized, and that the fee is a dollar figure", () => {
    expect(screen.getByText(/the dLogos fee as an exact dollar amount/i)).toBeInTheDocument();
    expect(screen.getByText(/the earmarked amount, directed by you/i)).toBeInTheDocument();
  });

  it("discloses identity to the receiving organization regardless of the public setting", () => {
    expect(
      screen.getByText(/your identity is shared with the organization that receives the earmarked amount either way/i)
    ).toBeInTheDocument();
  });

  it("says completed pledges are retained", () => {
    expect(screen.getByText(/A completed pledge is a financial record/i)).toBeInTheDocument();
  });
});

describe("Privacy Policy — the pledge section", () => {
  beforeEach(() => {
    render(<PrivacyPolicy />);
  });

  it("has its own section, with the following ones renumbered", () => {
    expect(
      screen.getByRole("heading", { name: "5. Pledges and Donor Information" })
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "6. Your Rights and Choices" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "12. Contact Us" })).toBeInTheDocument();
  });

  it("states agency and revocation from the shared source", () => {
    expect(screen.getByTestId("privacy-agency")).toHaveTextContent(PLEDGE_AGENCY_SENTENCE);
    expect(screen.getByTestId("privacy-revocation")).toHaveTextContent(PLEDGE_REVOCATION_SENTENCE);
  });

  it("names what a consent record captures, including the IP and browser", () => {
    expect(screen.getByText(/the IP address and browser the agreement came from/i)).toBeInTheDocument();
  });

  it("says card details are not stored by dLogos", () => {
    expect(screen.getByText(/not stored on our systems/i)).toBeInTheDocument();
  });

  it("discloses that the toggle does not govern what the charity is told", () => {
    expect(
      screen.getByText(/shared with the organization that receives the earmarked amount whichever way/i)
    ).toBeInTheDocument();
  });

  it("lists the charity in the sharing section, so the section 4 list is not silently incomplete", () => {
    expect(
      screen.getByText(/With the organization that receives a pledge you earmarked for it/i)
    ).toBeInTheDocument();
  });

  it("says a completed pledge survives account deletion", () => {
    expect(screen.getByText(/it does not erase a record of money that moved/i)).toBeInTheDocument();
  });
});

/**
 * The freeze predicate is stated in four places: the trigger, the explainer, the
 * terms page and the flow's step-0 subtitle. Three of them are prose, and the
 * overstatement this pins ("once a pledge exists") was fixed in the explainer and
 * survived in the document counsel reads. What the trigger actually refuses is a
 * change once a pledge exists whose status is neither pending nor failed, so any
 * surface claiming the stronger thing is wrong about the product.
 */
describe("the beneficiary freeze is stated as the trigger enforces it", () => {
  const LOOSE = /cannot be changed once a pledge exists|stays fixed once the first pledge exists/i;

  it("/terms does not overstate the freeze", () => {
    const { container } = render(<TermsOfService />);
    const text = (container.textContent ?? "").replace(/\s+/g, " ");

    expect(text).not.toMatch(LOOSE);
    expect(text).toMatch(/once a confirmed pledge exists/i);
    // The exemption, so a reader knows a draft does not lock it.
    expect(text).toMatch(/abandoned draft or a failed attempt does not lock it/i);
  });

  it("the explainer states the same predicate", () => {
    const explainer = readFileSync(
      resolve(process.cwd(), "docs/product/pledging_explained.md"),
      "utf-8"
    ).replace(/\s+/g, " ");

    expect(explainer).not.toMatch(LOOSE);
    expect(explainer).toMatch(/status is neither pending nor failed/i);
  });
});

/**
 * M4. The deductibility position is the one sentence three surfaces must agree on.
 * Two are import-compared; the explainer is markdown and cannot import, so its
 * restatement is compared against the constant here. Without this the doc is the
 * one place the sentence can drift.
 */
describe("the deductibility sentence agrees across all three surfaces", () => {
  it("the explainer restates the constant verbatim", () => {
    const explainer = readFileSync(
      resolve(process.cwd(), "docs/product/pledging_explained.md"),
      "utf-8"
    ).replace(/\s+/g, " ");

    expect(explainer).toContain(PLEDGE_NOT_DEDUCTIBLE_SENTENCE.replace(/\s+/g, " "));
  });
});

/**
 * d7 over the prose these pages gained. The copy source has its own register
 * test; this covers the connective sentences written here, which no other test
 * would catch.
 */
describe("legal pages — d7 register", () => {
  it.each([
    ["terms", TermsOfService],
    ["privacy", PrivacyPolicy],
  ])("%s carries no em dash and no exclamation mark", (_label, Page) => {
    const { container } = render(<Page />);
    const text = container.textContent ?? "";

    expect(text).not.toMatch(/—/);
    expect(text).not.toMatch(/!/);
  });

  /**
   * F5. Banning the string "deductib" outright would have blocked O4's phase-1
   * posture, which wants an explicit NOT-deductible disclaimer. The invariant is
   * that these pages never claim a pledge IS deductible.
   */
  it.each([
    ["terms", TermsOfService],
    ["privacy", PrivacyPolicy],
  ])("%s never claims a pledge is deductible", (_label, Page) => {
    const { container } = render(<Page />);
    const text = (container.textContent ?? "").replace(/\s+/g, " ");

    expect(text).not.toMatch(/\bis\s+tax[- ]deductible/i);
    expect(text).not.toMatch(/\byour\s+(pledge|contribution|donation)\s+is\s+deductible/i);
    expect(text).not.toMatch(/\btax[- ]deductible\s+(donation|contribution|gift)\b/i);
    expect(text).not.toMatch(/\bclaim\b[^.]*\bdeduction\b/i);
    expect(text).not.toMatch(/\bwrite[- ]?off\b/i);
    expect(text).not.toMatch(/corporate charitable contribution/i);
  });

  /**
   * The presence half. /terms is where a fan reads the terms outside the flow, so
   * the same sentence the consent preimage carries has to be here too, imported
   * rather than paraphrased.
   */
  it("carries the not-deductible disclaimer on /terms, verbatim from the source", () => {
    render(<TermsOfService />);
    expect(screen.getByTestId("terms-deductibility")).toHaveTextContent(
      PLEDGE_NOT_DEDUCTIBLE_SENTENCE
    );
  });

  it.each([
    ["terms", TermsOfService],
    ["privacy", PrivacyPolicy],
  ])("%s uses the pledged/released vocabulary, never raised or we donate", (_label, Page) => {
    const { container } = render(<Page />);
    const text = container.textContent ?? "";

    expect(text).not.toMatch(/\braise[ds]?\b/i);
    expect(text).not.toMatch(/\bwe donate\b/i);
    expect(text).not.toMatch(/\bescrow/i);
  });
});

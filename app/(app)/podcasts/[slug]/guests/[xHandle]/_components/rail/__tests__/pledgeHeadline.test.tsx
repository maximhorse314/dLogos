/**
 * THE PLEDGED HEADLINE, GoFundMe's shape (2026-10-07 review): "$445 pledged of $500" on
 * one line, the next goal inline, and the backers and verified votes quieter underneath.
 * "pledged", not "raised": nothing is collected until the episode is published (d7).
 */
import { render, screen } from "@testing-library/react";
import { PledgeHeadline } from "../PledgeHeadline";

it("states the total, the word pledged and the next goal on one line", () => {
  render(<PledgeHeadline totalCents={44_500} goalCents={50_000} backers={6} votes={40} />);
  const line = screen.getByTestId("rail-pledged-line");
  // Real spaces, not just flex gaps: a screen reader and a copy-paste read the text node.
  expect(line.textContent).toBe("$445 pledged of $500");
  expect(screen.getByText("$445")).toHaveAttribute("data-rail-pledged");
  expect(line).not.toHaveTextContent(/raised/i);
});

it("puts backers and verified votes under it, in the quieter line", () => {
  render(<PledgeHeadline totalCents={44_500} goalCents={50_000} backers={6} votes={40} />);
  const sub = screen.getByTestId("rail-pledged-sub");
  expect(sub).toHaveTextContent("6 backers · 40 verified votes");
  expect(screen.getByTestId("rail-pledged-line").compareDocumentPosition(sub) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it("says backer for one", () => {
  render(<PledgeHeadline totalCents={2_500} goalCents={5_000} backers={1} votes={1} />);
  expect(screen.getByTestId("rail-pledged-sub")).toHaveTextContent("1 backer · 1 verified vote");
});

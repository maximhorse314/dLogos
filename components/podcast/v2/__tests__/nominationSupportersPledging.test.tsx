import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { NominationSupportersSection } from "../NominationSupportersSection";

/**
 * THE PLEDGING TAB, AND THE PRIVACY COUNT THAT MOVED HERE.
 *
 * The Pledges section used to carry both a full board and the "not shown by choice" sentence.
 * It now shows a top-three slice and sends the reader here, so the sentence came with the list
 * that claims to name the backers — and so did the reviewer's C1 fixture below, which is the
 * only thing standing between this figure and the subtraction that produced it before.
 *
 * Every other surface of this section is left alone; these tests are scoped to the tab.
 */

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

/*
 * `hideTitle` renders the body directly instead of through `V3SectionHeader`, whose sticky
 * machinery does not produce children under jsdom. The tabs and rows are what these tests are
 * about, and they are the same either way.
 */
const BASE = {
  signatures: [],
  totalCount: 0,
  speakerName: "Ada Lovelace",
  hideTitle: true,
};

const pledge = (over: Record<string, unknown> = {}) => ({
  rank: 1,
  backer_id: "b1",
  display_name: "Ada Lovelace",
  avatar_url: null,
  total_amount_cents: 5_000,
  first_pledged_at: "2026-08-01T00:00:00.000Z",
  ...over,
});

function openPledging(props: Record<string, unknown>) {
  render(<NominationSupportersSection {...BASE} {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Pledging" }));
}

describe("the Pledging tab", () => {
  /* Gated on there being any, exactly as Boosting is. An empty tab advertises nothing. */
  it("is offered only when the nomination has backers", () => {
    const { unmount } = render(<NominationSupportersSection {...BASE} pledges={[]} />);
    expect(screen.queryByRole("button", { name: "Pledging" })).not.toBeInTheDocument();
    unmount();

    render(<NominationSupportersSection {...BASE} pledges={[pledge()]} />);
    expect(screen.getByRole("button", { name: "Pledging" })).toBeInTheDocument();
  });

  it("lists each backer with what they pledged", () => {
    openPledging({ pledges: [pledge({ display_name: "Ada Lovelace", total_amount_cents: 12_500 })] });

    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("Pledged $125")).toBeInTheDocument();
  });

  /*
   * A pledger who never voted still belongs here. The tab reads the board directly rather
   * than filtering signatures, which is the same reason Boosting reads the boost list.
   */
  it("includes a backer who has no signature", () => {
    openPledging({ pledges: [pledge({ display_name: "Silent Backer" })] });
    expect(screen.getByText("Silent Backer")).toBeInTheDocument();
  });

  /* The board's order is its rank, so the rows follow amount rather than time. */
  it("orders by amount, not by when they pledged", () => {
    openPledging({
      pledges: [
        pledge({ backer_id: "small", display_name: "Small Late", total_amount_cents: 1_000, first_pledged_at: "2026-08-09T00:00:00.000Z" }),
        pledge({ backer_id: "big", display_name: "Big Early", total_amount_cents: 90_000, first_pledged_at: "2026-08-01T00:00:00.000Z" }),
      ],
    });

    const names = screen.getAllByText(/Small Late|Big Early/).map((n) => n.textContent);
    expect(names[0]).toBe("Big Early");
  });
});

/**
 * THE REVIEWER'S EXACT FIXTURE, carried over from the Pledges section: 8 named backers whose
 * pledges are live, 2 who chose privacy, and 1 named backer whose charge DECLINED.
 *
 * The old subtraction was `unique_backers - named_backer_count` = 11 - 8 = 3, and the sentence
 * said "3 more backers are not shown by choice" — describing the declined backer, who chose
 * nothing, as having chosen privacy. `unique_backers` counts over `pledge_counts_publicly`
 * (which admits `(confirmed, failed)`) while the board counts over `pledge_on_leaderboard`
 * (which does not), so their difference was never a privacy figure. The count is MEASURED and
 * passed in; nothing here re-derives it.
 */
describe("the privacy count under the tab", () => {
  const eight = Array.from({ length: 8 }, (_, i) =>
    pledge({ rank: i + 1, backer_id: `b${i}`, display_name: `Backer ${i}` })
  );

  it("states the measured figure, never the subtraction", () => {
    openPledging({ pledges: eight, privateBackerCount: 2 });

    expect(screen.getByText("2 more backers are not shown by choice.")).toBeInTheDocument();
    // What the subtraction produced. Named so a regression cannot pass quietly.
    expect(screen.queryByText("3 more backers are not shown by choice.")).not.toBeInTheDocument();
  });

  it("uses the singular for one", () => {
    openPledging({ pledges: eight, privateBackerCount: 1 });
    expect(screen.getByText("1 more backer is not shown by choice.")).toBeInTheDocument();
  });

  /* Nobody chose privacy: there is nothing to explain, so nothing is said. */
  it("says nothing when no one chose privacy", () => {
    openPledging({ pledges: eight, privateBackerCount: 0 });
    expect(screen.queryByText(/not shown by choice/)).not.toBeInTheDocument();
  });

  /* It belongs to this tab. On Boosting it would be describing the wrong list. */
  it("does not follow the reader to another tab", () => {
    render(
      <NominationSupportersSection
        {...BASE}
        pledges={eight}
        privateBackerCount={2}
        boosts={[
          {
            id: "boost-1",
            display_name: "Booster",
            avatar_url: null,
            profile_id: "p1",
            amount_cents: 500,
            paid_at: "2026-08-02T00:00:00.000Z",
          },
        ]}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Boosting" }));
    expect(screen.queryByText(/not shown by choice/)).not.toBeInTheDocument();
  });
});

describe("a tab another surface asked for", () => {
  it("opens Pledging when the Pledges section requests it", () => {
    render(
      <NominationSupportersSection
        {...BASE}
        pledges={[pledge({ display_name: "Ada Lovelace" })]}
        focusTab={{ tab: "pledging", nonce: 1 }}
      />
    );
    expect(screen.getByText("Pledged $50")).toBeInTheDocument();
  });

  /*
   * A nomination with no pledges has no Pledging tab, and honouring the request anyway would
   * strand the reader on a list that renders nothing.
   */
  it("ignores a request for a tab this nomination does not have", () => {
    render(
      <NominationSupportersSection {...BASE} pledges={[]} focusTab={{ tab: "pledging", nonce: 1 }} />
    );
    expect(screen.queryByRole("button", { name: "Pledging" })).not.toBeInTheDocument();
  });
});

/**
 * THE TAB IS THE FULL LIST OF BACKERS, so it has to say when it is not.
 *
 * The 2026-08-19 report is what this guards: the page fed this tab a five-row podium and a
 * real $10 pledge sat at rank 7, so the list simply ended before it and nothing on screen
 * said anything was missing. The read now asks for the board's ceiling, and beyond that the
 * count does the talking — it comes from the RPC's window count, taken BEFORE the limit,
 * never from the rows in hand describing themselves.
 */
describe("a board longer than the rows it was given", () => {
  const five = Array.from({ length: 5 }, (_, index) =>
    pledge({
      rank: index + 1,
      backer_id: `b${index}`,
      display_name: `Backer ${index}`,
      total_amount_cents: 15_000 - index * 1_000,
    })
  );

  it("says how many backers it is showing of how many there are", () => {
    openPledging({ pledges: five, namedBackerCount: 7 });
    expect(screen.getByText("Showing the top 5 of 7 backers.")).toBeInTheDocument();
  });

  it("says nothing when it holds every named backer", () => {
    openPledging({ pledges: five, namedBackerCount: 5 });
    expect(screen.queryByText(/Showing the top/)).not.toBeInTheDocument();
  });

  /* A caller that does not know the board's size makes no claim about it either way. */
  it("says nothing when the count was not supplied", () => {
    openPledging({ pledges: five });
    expect(screen.queryByText(/Showing the top/)).not.toBeInTheDocument();
  });
});

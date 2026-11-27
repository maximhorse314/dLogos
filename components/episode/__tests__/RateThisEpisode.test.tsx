import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { RateThisEpisode } from "../RateThisEpisode";

jest.mock("@/hooks/useShare", () => ({
  useShare: () => ({ share: jest.fn(), copied: false, canNativeShare: false }),
}));
jest.mock("@/components/auth/AuthenticationDialog", () => ({
  AuthenticationDialog: () => null,
}));
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ userSignedIn: true }),
}));
jest.mock("@/hooks/useEpisodeRatings", () => ({
  useEpisodeRatings: () => ({ mutate: jest.fn() }),
}));

let myRating: { stars: number; review: string | null } | null = null;
const mockMutate = jest.fn();
jest.mock("@/hooks/queries/useEpisodeRating", () => ({
  useMyEpisodeRating: () => ({ data: myRating }),
  useRateEpisode: () => ({ mutate: mockMutate, isPending: false }),
}));

const props = { episodeId: "ep-1", episodeTitle: "Ep", shareUrl: "https://d/x" };

const cellFills = () =>
  screen.getAllByTestId("star-cell").map((c) => c.getAttribute("data-filled"));

beforeEach(() => {
  jest.clearAllMocks();
  myRating = null;
});

test("no rating yet → empty stars and the classic rate flow", () => {
  render(<RateThisEpisode {...props} />);
  expect(screen.getByText(/rate this episode/i)).toBeInTheDocument();
  expect(cellFills()).toEqual(["none", "none", "none", "none", "none"]);
});

test("existing half rating hydrates full + half stars and the thanks state", () => {
  myRating = { stars: 3.5, review: null };
  render(<RateThisEpisode {...props} />);
  expect(cellFills()).toEqual(["full", "full", "full", "half", "none"]);
  expect(screen.getByText(/your rating is in/i)).toBeInTheDocument();
});

test("clicking a left half selects a .5 rating and enters update mode", () => {
  myRating = { stars: 4, review: null };
  render(<RateThisEpisode {...props} />);
  fireEvent.click(screen.getByRole("button", { name: /^2\.5 stars/i }));
  expect(screen.getByRole("button", { name: /update rating/i })).toBeInTheDocument();
  expect(cellFills()).toEqual(["full", "full", "half", "none", "none"]);
});

test("submitting a half rating sends the fractional value", () => {
  render(<RateThisEpisode {...props} />);
  fireEvent.click(screen.getByRole("button", { name: /^4\.5 stars/i }));
  fireEvent.click(screen.getByRole("button", { name: /submit rating/i }));
  expect(mockMutate).toHaveBeenCalledWith(
    { stars: 4.5, review: undefined },
    expect.anything()
  );
});

test("full-star right halves still work", () => {
  render(<RateThisEpisode {...props} />);
  fireEvent.click(screen.getByRole("button", { name: /^5 stars/i }));
  expect(cellFills()).toEqual(["full", "full", "full", "full", "full"]);
});

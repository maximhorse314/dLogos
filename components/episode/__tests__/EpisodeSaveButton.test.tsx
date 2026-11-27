import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { EpisodeSaveButton } from "../EpisodeSaveButton";

const mockMutate = jest.fn();
let savesData: { watchlist: boolean; favorite: boolean } | undefined = {
  watchlist: false,
  favorite: false,
};
jest.mock("@/hooks/queries/useEpisodeSaves", () => ({
  useEpisodeSaves: () => ({ data: savesData }),
  useToggleEpisodeSave: () => ({ mutate: mockMutate, isPending: false }),
}));
let signedIn = true;
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ userSignedIn: signedIn }),
}));
jest.mock("@/components/auth/AuthenticationDialog", () => ({
  AuthenticationDialog: ({ open }: { open: boolean }) =>
    open ? <div data-testid="auth-dialog" /> : null,
}));

beforeEach(() => {
  jest.clearAllMocks();
  signedIn = true;
  savesData = { watchlist: false, favorite: false };
});

test("signed-in click toggles with kind and surface", () => {
  render(
    <EpisodeSaveButton episodeId="ep-1" kind="favorite" surface="episode_card" />
  );
  fireEvent.click(screen.getByRole("button", { name: /favorite/i }));
  expect(mockMutate).toHaveBeenCalledWith({ kind: "favorite", surface: "episode_card" });
});

test("signed-out click opens the auth dialog instead of mutating", () => {
  signedIn = false;
  render(
    <EpisodeSaveButton episodeId="ep-1" kind="favorite" surface="episode_card" />
  );
  fireEvent.click(screen.getByRole("button", { name: /favorite/i }));
  expect(mockMutate).not.toHaveBeenCalled();
  expect(screen.getByTestId("auth-dialog")).toBeInTheDocument();
});

test("active favorite renders pressed state", () => {
  savesData = { watchlist: false, favorite: true };
  render(
    <EpisodeSaveButton episodeId="ep-1" kind="favorite" surface="episode_hero" variant="pill" />
  );
  const btn = screen.getByRole("button", { name: /favorited/i });
  expect(btn).toHaveAttribute("aria-pressed", "true");
});

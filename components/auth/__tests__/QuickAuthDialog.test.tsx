import "@testing-library/jest-dom";
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QuickAuthDialog } from "../QuickAuthDialog";

jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.mock("@/utils/userStorage", () => ({
  saveUserInfo: jest.fn(),
  getCustomSessionToken: jest.fn().mockResolvedValue(null),
  getDynamicUserId: jest.fn().mockReturnValue(null),
}));
jest.mock("@/services/frontendAuthService", () => ({
  frontendAuthService: {
    getSession: jest.fn().mockResolvedValue({ data: { session: null } }),
  },
}));
const signInWithEmailOnly = jest.fn();
jest.mock("@/app/_shared/auth/actions", () => ({ signInWithEmailOnly: (...a: unknown[]) => signInWithEmailOnly(...a) }));

beforeEach(() => signInWithEmailOnly.mockReset());

it("signs in email-only with name + email and fires onComplete", async () => {
  signInWithEmailOnly.mockResolvedValueOnce({
    success: true,
    data: { profile: { id: "u1", email: "j@x.com", first_name: "Jane", last_name: "Doe" } },
    message: "Signed in.",
    error: null,
  });

  const onComplete = jest.fn();
  render(<QuickAuthDialog open onOpenChange={() => {}} onComplete={onComplete} />);

  fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: "Jane" } });
  fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: "Doe" } });
  fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "j@x.com" } });
  fireEvent.click(screen.getByRole("button", { name: /continue/i }));

  await waitFor(() => expect(signInWithEmailOnly).toHaveBeenCalledTimes(1));
  expect(signInWithEmailOnly).toHaveBeenCalledWith({ email: "j@x.com", first_name: "Jane", last_name: "Doe" });
  await waitFor(() => expect(onComplete).toHaveBeenCalledWith({ firstName: "Jane", lastName: "Doe", email: "j@x.com" }));
});

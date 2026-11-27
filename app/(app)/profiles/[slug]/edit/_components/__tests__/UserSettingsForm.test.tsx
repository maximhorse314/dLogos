/**
 * The settings form validates on submit and saves through `updateOwnProfile` (`useActionState`,
 * no form library). Its fields keep what the fan typed after a refusal or a save.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { UserSettingsForm } from "../UserSettingsForm";
import type { OwnProfile } from "@/services/profiles/writes";

const updateOwnProfile = jest.fn();
jest.mock("@/app/_shared/profile/actions", () => ({ updateOwnProfile: (raw: unknown) => updateOwnProfile(raw) }));
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ userInfo: { email: "fan@example.com", username: "fan" } }),
}));
jest.mock("@/hooks/useTwitter", () => ({ useTwitter: () => ({ linkTwitter: jest.fn() }) }));
jest.mock("@/utils/userStorage", () => ({ updateUserInfo: jest.fn() }));
const requestEmailChange = jest.fn();
jest.mock("@/app/_shared/auth/actions", () => ({ requestEmailChange: (token: unknown, raw: unknown) => requestEmailChange(token, raw) }));
const toast = jest.fn();
jest.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast }) }));
jest.mock("@/services/frontendAuthService", () => ({
  frontendAuthService: { onEmailChange: () => () => {}, getSession: async () => ({ data: { session: { access_token: "sb-token" } } }) },
}));
jest.mock("@/lib/storage/avatarUpload", () => ({ uploadAvatar: jest.fn() }));
jest.mock("@/app/(app)/_components/shell/islands/LazyToaster", () => ({ LazyToaster: () => null }));
jest.mock("@/app/_shared/primitives/avatars", () => ({ resolveAvatarSrc: () => null }));

const profile = {
  first_name: "Ada",
  last_name: "Lovelace",
  bio: "",
  x_handle: "ada",
  is_public: true,
  slug: "ada",
  username: "fan",
  image_url: null,
  reservedHandleTaken: false,
} as unknown as OwnProfile;

const submit = async () => {
  await act(async () => {
    fireEvent.submit(screen.getByRole("button", { name: "Save Changes" }).closest("form")!);
  });
};

beforeEach(() => {
  updateOwnProfile.mockReset();
  requestEmailChange.mockReset();
  toast.mockReset();
});

it("asks the server to send the new address its confirmation link, with the fan's Supabase token", async () => {
  const message = "We've sent a verification email to new@example.com. Please check your inbox and follow the link to complete the email change.";
  requestEmailChange.mockResolvedValue({ success: true, data: { email: "new@example.com" }, message, error: null });
  render(<UserSettingsForm initialProfile={profile} />);
  fireEvent.click(screen.getByRole("button", { name: "Change Email" }));
  fireEvent.change(screen.getByPlaceholderText("Enter new email address"), { target: { value: "new@example.com" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Send Verification" }));
  });
  expect(requestEmailChange).toHaveBeenCalledWith("sb-token", { email: "new@example.com" });
  expect(toast).toHaveBeenCalledWith({ title: "Verification email sent", description: message });
});

it("shows the server's refusal", async () => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  requestEmailChange.mockResolvedValue({ success: false, data: null, message: "That email address is already used by another account.", error: "conflict" });
  render(<UserSettingsForm initialProfile={profile} />);
  fireEvent.click(screen.getByRole("button", { name: "Change Email" }));
  fireEvent.change(screen.getByPlaceholderText("Enter new email address"), { target: { value: "taken@example.com" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Send Verification" }));
  });
  expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: "That email address is already used by another account.", variant: "destructive" }));
});

it("shows the field error and does not save an empty first name", async () => {
  render(<UserSettingsForm initialProfile={profile} />);
  fireEvent.change(screen.getByLabelText(/First Name/), { target: { value: "" } });
  await submit();
  expect(await screen.findByText("First name is required")).toBeTruthy();
  expect(updateOwnProfile).not.toHaveBeenCalled();
});

it("saves the typed fields and keeps them in the inputs", async () => {
  updateOwnProfile.mockResolvedValue({ success: true, data: { ...profile, first_name: "Augusta" }, message: "" });
  const onSlugChange = jest.fn();
  render(<UserSettingsForm initialProfile={profile} onSlugChange={onSlugChange} />);
  fireEvent.change(screen.getByLabelText(/First Name/), { target: { value: "Augusta" } });
  await submit();
  expect(updateOwnProfile).toHaveBeenCalledWith({
    surface: "settings",
    patch: { first_name: "Augusta", last_name: "Lovelace", bio: "", is_public: true },
  });
  expect(onSlugChange).toHaveBeenCalledWith("ada");
  expect((screen.getByLabelText(/First Name/) as HTMLInputElement).value).toBe("Augusta");
});

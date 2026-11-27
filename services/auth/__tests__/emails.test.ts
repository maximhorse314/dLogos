/** @jest-environment node */
const send = jest.fn();
jest.mock("resend", () => ({ Resend: jest.fn().mockImplementation(() => ({ emails: { send } })) }));
let demo = false;
jest.mock("@/mocks/demo/flags", () => ({ isDemoMode: () => demo }));
const generateLink = jest.fn();
const verify = jest.fn();
jest.mock("@/services/backendAuthService", () => ({
  ...jest.requireActual("@/services/backendAuthService"),
  backendSupabaseAdminAuth: () => ({ generateLink }),
  verifySupabaseAccessToken: (token: string) => verify(token),
}));

import type { Db } from "@/db/client";
import { sendEmailChangeLink, sendEmailSignInCode, sendWelcomeEmail } from "@/services/auth";

const db = {} as Db;
const link = (props: Record<string, unknown>) => ({ data: { properties: { email_otp: "123456", action_link: "https://sb.example/auth/v1/verify?token=h&type=email_change", ...props }, user: {} }, error: null });

describe("the auth emails (services/auth, sent from our server)", () => {
  const env = process.env.RESEND_API_KEY;
  beforeEach(() => {
    jest.clearAllMocks();
    demo = false;
    process.env.RESEND_API_KEY = "re_test";
    send.mockResolvedValue({ data: { id: "e1" }, error: null });
  });
  afterAll(() => {
    if (env === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = env;
  });

  describe("sendEmailSignInCode", () => {
    it("Supabase mints the code (a magic link: it makes the user when missing, with the metadata); we send it", async () => {
      generateLink.mockResolvedValue(link({}));
      const sent = await sendEmailSignInCode(db, { email: "ada@example.com", redirectTo: "https://dlogos.xyz/auth/callback", metadata: { brand_origin: "dlogos.xyz", first_name: "Ada" } });
      expect(sent).toEqual({ code_sent: true, email: "ada@example.com" });
      expect(generateLink).toHaveBeenCalledWith({
        type: "magiclink",
        email: "ada@example.com",
        options: { data: { brand_origin: "dlogos.xyz", first_name: "Ada" }, redirectTo: "https://dlogos.xyz/auth/callback" },
      });
      expect(send).toHaveBeenCalledTimes(1);
      const [mail] = send.mock.calls[0];
      expect(mail).toMatchObject({ from: "dLogos <no-reply@updates.dlogos.xyz>", to: "ada@example.com", subject: "Login to dLogos" });
      expect(mail.html).toContain("123456");
    });

    it("brands the email by brand_origin (Podcast Shaper on its host)", async () => {
      generateLink.mockResolvedValue(link({}));
      await sendEmailSignInCode(db, { email: "ada@example.com", redirectTo: "https://podcastshaper.com/auth/callback", metadata: { brand_origin: "podcastshaper.com" } });
      expect(send.mock.calls[0][0]).toMatchObject({ from: "Podcast Shaper <no-reply@updates.dlogos.xyz>", subject: "Login to Podcast Shaper" });
      expect(send.mock.calls[0][0].html).toContain("Podcast Shaper");
    });

    it("a refused link is unavailable and sends nothing; Auth down is internal", async () => {
      generateLink.mockResolvedValue({ data: { properties: null, user: null }, error: { message: "Database error saving new user", status: 500 } });
      await expect(sendEmailSignInCode(db, { email: "ada@example.com", redirectTo: "x" })).rejects.toMatchObject({ code: "internal" });
      generateLink.mockResolvedValue({ data: { properties: null, user: null }, error: { message: "Email address is invalid", status: 422 } });
      await expect(sendEmailSignInCode(db, { email: "ada@example.com", redirectTo: "x" })).rejects.toMatchObject({ code: "unavailable" });
      expect(send).not.toHaveBeenCalled();
    });

    it("a Resend refusal is thrown raw (callService reports it); no key fails closed", async () => {
      generateLink.mockResolvedValue(link({}));
      send.mockResolvedValue({ data: null, error: { name: "validation_error", message: "bad" } });
      await expect(sendEmailSignInCode(db, { email: "ada@example.com", redirectTo: "x" })).rejects.toThrow("[auth email] Resend refused the email: validation_error");
      delete process.env.RESEND_API_KEY;
      await expect(sendEmailSignInCode(db, { email: "ada@example.com", redirectTo: "x" })).rejects.toThrow("RESEND_API_KEY is not set");
    });

    it("demo mode never reaches Resend and still answers code_sent", async () => {
      jest.spyOn(console, "info").mockImplementation(() => undefined);
      demo = true;
      generateLink.mockResolvedValue(link({}));
      expect(await sendEmailSignInCode(db, { email: "ada@example.com", redirectTo: "x" })).toEqual({ code_sent: true, email: "ada@example.com" });
      expect(send).not.toHaveBeenCalled();
    });
  });

  describe("sendEmailChangeLink", () => {
    const user = { id: "sb-1", email: "ada@example.com" };

    it("Supabase mints the new address's link for the verified user; we send it to the new address", async () => {
      verify.mockResolvedValue(user);
      generateLink.mockResolvedValue(link({}));
      expect(await sendEmailChangeLink(db, { accessToken: "t", newEmail: " New@Example.com ", origin: "https://dlogos.xyz" })).toEqual({ email: "new@example.com" });
      expect(generateLink).toHaveBeenCalledWith({ type: "email_change_new", email: "ada@example.com", newEmail: "new@example.com" });
      const [mail] = send.mock.calls[0];
      expect(mail).toMatchObject({ to: "new@example.com", subject: "Confirm your new email for dLogos" });
      expect(mail.html).toContain("https://sb.example/auth/v1/verify?token=h&amp;type=email_change");
    });

    it("refuses without a verified user, the same address, or an address another account holds", async () => {
      await expect(sendEmailChangeLink(db, { accessToken: "", newEmail: "new@example.com", origin: "https://dlogos.xyz" })).rejects.toMatchObject({ code: "sign_in" });
      verify.mockResolvedValue(user);
      await expect(sendEmailChangeLink(db, { accessToken: "t", newEmail: "ADA@example.com", origin: "https://dlogos.xyz" })).rejects.toMatchObject({ code: "invalid_input", details: { reason: "same_email" } });
      generateLink.mockResolvedValue({ data: { properties: null, user: null }, error: { message: "A user with this email address has already been registered", status: 422, code: "email_exists" } });
      await expect(sendEmailChangeLink(db, { accessToken: "t", newEmail: "taken@example.com", origin: "https://dlogos.xyz" })).rejects.toMatchObject({ code: "conflict", details: { reason: "email_exists" } });
      expect(send).not.toHaveBeenCalled();
    });
  });

  describe("sendWelcomeEmail", () => {
    it("welcomes the address by first name (\"there\" without one)", async () => {
      await sendWelcomeEmail(db, { email: "ada@example.com", firstName: "Ada" });
      expect(send.mock.calls[0][0]).toMatchObject({ from: "dLogos <no-reply@updates.dlogos.xyz>", to: "ada@example.com", subject: "You’re in. Now let’s shape the podcasts that shape culture." });
      expect(send.mock.calls[0][0].html).toContain("Hi Ada,");
      await sendWelcomeEmail(db, { email: "bo@example.com", firstName: null });
      expect(send.mock.calls[1][0].html).toContain("Hi there,");
    });

    it("escapes the name it puts in the HTML", async () => {
      await sendWelcomeEmail(db, { email: "ada@example.com", firstName: "<b>Ada</b>" });
      expect(send.mock.calls[0][0].html).toContain("Hi &lt;b&gt;Ada&lt;/b&gt;,");
    });
  });
});

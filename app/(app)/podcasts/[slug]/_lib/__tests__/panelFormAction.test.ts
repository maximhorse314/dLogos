/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
let identity: { profile_id: string; email: string; x_handle: null } | null = null;
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => identity }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const save = jest.fn();
jest.mock("@/services/podcasts", () => ({ savePanelResponse: (...a: unknown[]) => save(...a) }));
const captured = jest.fn();
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: async (event: string, props: unknown) => captured(event, props) }));

import { AppError } from "@/lib/errors";
import { PODCAST_EVENTS } from "@/constants/podcastEvents";
import { submitPanelForm } from "../actions";

const [PANEL] = PODCAST_EVENTS;
const SLUG = PANEL.podcastSlugs[0];
const PODCAST_ID = "10000000-0000-4000-8000-000000000001";
const form = {
  formKey: PANEL.formKey,
  name: "Ada",
  email: "ada@example.com",
  occupation: "",
  involvement: ["sponsor"],
  context: "",
  question: "Will machines think?",
  questionFor: "Joscha Bach",
  source: "widget",
  website: "",
};
const flush = () => Promise.all(afterQueue.splice(0).map((task) => task()));

let ipSeq = 0;
beforeEach(() => {
  jest.clearAllMocks();
  afterQueue.length = 0;
  identity = null;
  requestHeaders = new Headers({ "x-forwarded-for": `50.0.0.${++ipSeq}` });
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("submitPanelForm", () => {
  it("saves signed out by the show's slug, answers the event's own sentence, then captures the submission with the show's id", async () => {
    save.mockResolvedValueOnce({ id: "r1", podcastId: PODCAST_ID, event: PANEL, asked: true });
    expect(await submitPanelForm(SLUG, form)).toEqual({ success: true, data: { id: "r1" }, message: PANEL.questionSaved, error: null });
    expect(save).toHaveBeenCalledWith("db", expect.objectContaining({ podcastSlug: SLUG, profileId: null, form: expect.objectContaining({ email: "ada@example.com", question: "Will machines think?" }) }));
    await flush();
    expect(captured).toHaveBeenCalledWith("podcast_form_v1:submitted", {
      form_key: form.formKey,
      podcast_id: PODCAST_ID,
      surface: "widget",
      has_question: true,
      question_for: "Joscha Bach",
      involvement: ["sponsor"],
      has_context: false,
    });
  });

  it("attaches a signed-in fan from the cookie; details only get the team's thanks", async () => {
    identity = { profile_id: "fan-1", email: "fan@x.io", x_handle: null };
    save.mockResolvedValueOnce({ id: "r2", podcastId: PODCAST_ID, event: PANEL, asked: false });
    expect(await submitPanelForm(SLUG, { ...form, question: "" })).toMatchObject({ success: true, message: `Thanks. The ${PANEL.showName} team has your details.` });
    expect(save.mock.calls[0][1].profileId).toBe("fan-1");
  });

  it("refuses a bad field with that field's sentence, saving and capturing nothing", async () => {
    expect(await submitPanelForm(SLUG, { ...form, email: "nope" })).toEqual({ success: false, data: null, error: "invalid_input", message: "That email doesn't look right." });
    expect(await submitPanelForm("", form)).toMatchObject({ success: false, error: "invalid_input" });
    expect(save).not.toHaveBeenCalled();
    await flush();
    expect(captured).not.toHaveBeenCalled();
  });

  it("a form that is not this show's: 'This form isn't available.'", async () => {
    save.mockRejectedValueOnce(new AppError("not_found", { details: { reason: "form" } }));
    expect(await submitPanelForm(SLUG, form)).toMatchObject({ success: false, error: "not_found", message: "This form isn't available." });
  });
});

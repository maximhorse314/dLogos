/** @jest-environment node */
/**
 * The seed and manage jobs (`services/seeding/jobs.ts`): the grant, the guardrails, the generate
 * hand-off and the save paths. ops-runner, the grant check and the guardrails are mocked; the one
 * read the save path makes (`authorFor`) answers from a fake db.
 */
jest.mock("@/services/opsRunner/client", () => ({ submitGeneration: jest.fn(), submitWrite: jest.fn(), getJob: jest.fn() }));
jest.mock("@/services/opsRunner", () => jest.requireMock("@/services/opsRunner/client"));
jest.mock("@/services/appConfig", () => ({ getSeedingGuardrails: jest.fn() }));
jest.mock("@/services/admin/actor", () => ({ ANY_PODCAST: Symbol.for("any"), requireHubRole: jest.fn() }));
jest.mock("@/services/podcasts", () => ({ opsStayInPodcast: jest.fn(async () => true) }));

import { AppError } from "@/lib/errors";
import { getJob, submitGeneration, submitWrite } from "@/services/opsRunner/client";
import { getSeedingGuardrails } from "@/services/appConfig";
import { requireHubRole } from "@/services/admin/actor";
import { opsStayInPodcast } from "@/services/podcasts";
import { pollManageJobs, pollSeedJob, submitGenerate, submitManageSave } from "@/services/seeding";

const authorRows: Array<{ id: string }> = [{ id: "attr-server" }];
const db = { select: () => ({ from: () => ({ where: () => ({ limit: async () => authorRows }) }) }) } as never;
const actor = { email: "ops@dlogos.xyz", userId: "uid-1" };
const PODCAST = "11111111-1111-4111-8111-111111111111";
const role = requireHubRole as jest.Mock;
const guardrails = (over: Partial<{ opsRunnerSeedingDebug: boolean; adminManagementDisabled: boolean }> = {}) =>
  (getSeedingGuardrails as jest.Mock).mockResolvedValue({ environment: "testnet", opsRunnerSeedingDebug: false, adminManagementDisabled: false, ...over });

beforeEach(() => {
  jest.clearAllMocks();
  role.mockResolvedValue("admin");
  guardrails();
  jest.spyOn(console, "log").mockImplementation(() => {});
  jest.spyOn(console, "info").mockImplementation(() => {});
  jest.spyOn(console, "warn").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
});

describe("submitGenerate", () => {
  it("forwards the identifying context and the prompt key; debug only when the guardrail says so", async () => {
    (submitGeneration as jest.Mock).mockResolvedValue({ jobId: "g1", deduped: false });
    guardrails({ opsRunnerSeedingDebug: true });
    const out = await submitGenerate(db, { sectionId: "topics_questions", context: { podcast_id: PODCAST, x_handle: "@Jane" }, actor });
    expect(out).toEqual({ jobId: "g1", deduped: false });
    expect(submitGeneration).toHaveBeenCalledWith(expect.objectContaining({ context: { podcast_id: PODCAST, x_handle: "@jane" }, debug: true }));
    expect(role).toHaveBeenCalledWith(db, { actor, podcastId: PODCAST });
    expect(console.info).toHaveBeenCalledWith("seed generate.submitted", expect.objectContaining({ section_id: "topics_questions", jobId: "g1" }));
  });

  it("refuses an unknown section and a missing context before anything is sent", async () => {
    await expect(submitGenerate(db, { sectionId: "nope", context: { podcast_id: PODCAST }, actor })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(submitGenerate(db, { sectionId: "topics_questions", context: { x_handle: "@a" }, actor })).rejects.toMatchObject({ code: "invalid_input" });
    expect(submitGeneration).not.toHaveBeenCalled();
  });

  it("refuses a manager a speaker section, and anyone the grant refuses", async () => {
    role.mockResolvedValueOnce("manager");
    await expect(submitGenerate(db, { sectionId: "speaker_bio", context: { profile_id: PODCAST }, actor })).rejects.toMatchObject({ code: "forbidden" });
    role.mockRejectedValueOnce(new AppError("forbidden"));
    await expect(submitGenerate(db, { sectionId: "topics_questions", context: { podcast_id: PODCAST, x_handle: "@a" }, actor })).rejects.toMatchObject({ code: "forbidden" });
    expect(submitGeneration).not.toHaveBeenCalled();
  });
});

describe("submitManageSave", () => {
  const queue = { inserts: [{ type: "question", title: "Q?" }], updates: [], deletes: [] };

  it("builds the section's write ops with the server's attribution, never the client's", async () => {
    (submitWrite as jest.Mock).mockResolvedValue({ jobId: "w1", deduped: false });
    const out = await submitManageSave(db, {
      sectionId: "topics_questions",
      context: { podcast_id: PODCAST, x_handle: "@n" },
      queue: { ...queue, inserts: [{ ...queue.inserts[0], creator_id: "attacker" }] },
      actor,
    });
    expect(out).toEqual({ jobId: "w1", deduped: false });
    const ops = (submitWrite as jest.Mock).mock.calls[0][0];
    expect(JSON.stringify(ops)).toContain("attr-server");
    expect(JSON.stringify(ops)).not.toContain("attacker");
  });

  it("the kill switch refuses before ops-runner is called", async () => {
    guardrails({ adminManagementDisabled: true });
    await expect(submitManageSave(db, { sectionId: "topics_questions", context: { podcast_id: PODCAST, x_handle: "@n" }, queue, actor })).rejects.toMatchObject({ code: "admin_management_disabled" });
    expect(submitWrite).not.toHaveBeenCalled();
  });

  it("keeps a manager inside their podcast and never posts as dLogos", async () => {
    role.mockResolvedValue("manager");
    (submitWrite as jest.Mock).mockResolvedValue({ jobId: "w2", deduped: false });
    await submitManageSave(db, { sectionId: "topics_questions", context: { podcast_id: PODCAST, x_handle: "@n" }, queue, postAsDlogos: true, actor });
    expect(opsStayInPodcast).toHaveBeenCalledWith(db, expect.objectContaining({ podcastId: PODCAST }));
    (opsStayInPodcast as jest.Mock).mockResolvedValueOnce(false);
    await expect(submitManageSave(db, { sectionId: "topics_questions", context: { podcast_id: PODCAST, x_handle: "@n" }, queue, actor })).rejects.toMatchObject({ code: "forbidden", details: { reason: "out_of_scope" } });
  });

  it("a save needs a Supabase user (a wallet login has none), except the page_config save", async () => {
    (submitWrite as jest.Mock).mockResolvedValue({ jobId: "w3", deduped: false });
    const wallet = { email: "ops@dlogos.xyz", userId: null };
    await expect(submitManageSave(db, { sectionId: "topics_questions", context: { podcast_id: PODCAST, x_handle: "@n" }, queue, actor: wallet })).rejects.toMatchObject({ code: "sign_in" });
    await expect(submitManageSave(db, { sectionId: "page_config", context: { podcast_id: PODCAST, x_handle: "@n" }, customTitle: "T", hasCustomTitle: true, actor: wallet })).resolves.toEqual({ jobId: "w3", deduped: false });
  });

  it("refuses a missing queue and a missing context", async () => {
    await expect(submitManageSave(db, { sectionId: "topics_questions", context: { podcast_id: PODCAST, x_handle: "@n" }, actor })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(submitManageSave(db, { sectionId: "topics_questions", context: {}, queue, actor })).rejects.toMatchObject({ code: "invalid_input" });
  });
});

describe("polls", () => {
  it("a failed read for one id answers that id as failed, not the batch", async () => {
    (getJob as jest.Mock).mockResolvedValueOnce({ status: "succeeded", result: { a: 1 } }).mockRejectedValueOnce(new AppError("unavailable"));
    expect(await pollManageJobs(db, { jobIds: ["a", "b"], actor })).toEqual({
      a: { status: "succeeded", result: { a: 1 }, error: undefined },
      b: { status: "failed", result: null, error: "job_status_poll_failed" },
    });
  });

  it("one seed job's status, through the grant", async () => {
    (getJob as jest.Mock).mockResolvedValueOnce({ status: "running" });
    expect(await pollSeedJob(db, { jobId: "s1", actor })).toEqual({ status: "running" });
    expect(role).toHaveBeenCalled();
  });
});

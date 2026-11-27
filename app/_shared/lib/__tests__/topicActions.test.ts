/** @jest-environment node */
const createTopic = jest.fn();
const voteTopic = jest.fn();
const unvoteTopic = jest.fn();
const listTopicsWithStats = jest.fn();
jest.mock("@/services/topics", () => ({
  createTopic: (...a: unknown[]) => createTopic(...a),
  voteTopic: (...a: unknown[]) => voteTopic(...a),
  unvoteTopic: (...a: unknown[]) => unvoteTopic(...a),
  listTopicsWithStats: (...a: unknown[]) => listTopicsWithStats(...a),
}));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const revalidatePath = jest.fn();
jest.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => revalidatePath(...a) }));
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
let viewer: { profile_id: string; email: string; x_handle: string | null } | null = null;
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => viewer }));
const captured = jest.fn();
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: async (...a: unknown[]) => captured(...a) }));

import { AppError } from "@/lib/errors";
import { createTopicAction, listTopics, setTopicVoteAction, suggestTopic, toggleTopicVote } from "../topicActions";

const PODCAST = "10000000-0000-4000-8000-000000000001";
const SPEAKER = "20000000-0000-4000-8000-000000000002";
const TOPIC = "30000000-0000-4000-8000-000000000003";

let ipSeq = 0;
beforeEach(() => {
  viewer = { profile_id: "fan-1", email: "fan@x.io", x_handle: null };
  afterQueue.length = 0;
  requestHeaders = new Headers({ "x-forwarded-for": `50.0.0.${++ipSeq}` });
  jest.clearAllMocks();
});
const runAfter = () => Promise.all(afterQueue.map((task) => task()));
const times = async (n: number, run: () => Promise<unknown>) => {
  for (let i = 0; i < n; i++) await run();
};

describe("listTopics", () => {
  const input = { podcastId: PODCAST, speakerProfileId: SPEAKER, speakerXHandle: "not a handle!", type: "question", sort: "trending" };

  it("rejects an unknown sort", async () => {
    expect(await listTopics({ ...input, sort: "random" })).toMatchObject({ success: false, error: "invalid_input" });
  });

  it("keeps the topics route's read limit (30 a minute)", async () => {
    listTopicsWithStats.mockResolvedValue([]);
    await times(30, () => listTopics(input));
    expect(await listTopics(input)).toMatchObject({ success: false, error: "rate_limited" });
  });

  it("reads through the service, with the viewer's votes", async () => {
    const rows = [{ id: TOPIC, title: "Why?", has_voted: true, votes_count: 2 }];
    listTopicsWithStats.mockResolvedValueOnce(rows);
    expect(await listTopics(input)).toMatchObject({ success: true, data: rows });
    const query = { podcastId: PODCAST, speakerProfileId: SPEAKER, speakerXHandle: null, type: "question", sort: "trending", trendingDays: 7, limit: 50, offset: 0, userId: "fan-1" };
    expect(listTopicsWithStats).toHaveBeenCalledWith("db", query);
    viewer = null;
    listTopicsWithStats.mockResolvedValueOnce([]);
    await listTopics(input);
    expect(listTopicsWithStats).toHaveBeenCalledWith("db", { ...query, userId: null });
  });
});

describe("createTopicAction", () => {
  const input = { podcastId: PODCAST, title: "AI safety", surface: "podcast_page" };

  it("rejects an empty title", async () => {
    expect(await createTopicAction({ ...input, title: " " })).toMatchObject({ success: false, error: "invalid_input" });
  });

  it("asks a signed-out fan to sign in", async () => {
    viewer = null;
    expect(await createTopicAction(input)).toMatchObject({ success: false, error: "sign_in", message: "Please log in to create a topic." });
    expect(createTopic).not.toHaveBeenCalled();
  });

  it("keeps the topics route's write limit (20 a minute)", async () => {
    createTopic.mockResolvedValue({ id: TOPIC, type: "statement" });
    await times(20, () => createTopicAction(input));
    expect(await createTopicAction(input)).toMatchObject({ success: false, error: "rate_limited" });
  });

  it("refuses a speaker it cannot attribute", async () => {
    expect(await createTopicAction({ ...input, speakerXHandle: "not a handle!" })).toMatchObject({ success: false, error: "unattributable_speaker" });
    expect(createTopic).not.toHaveBeenCalled();
  });

  it("creates for the cookie's fan with one speaker identity, says so and captures it", async () => {
    createTopic.mockResolvedValueOnce({ id: TOPIC, type: "question" });
    expect(await createTopicAction({ ...input, speakerProfileId: SPEAKER })).toEqual({
      success: true,
      data: { id: TOPIC, type: "question" },
      message: "Your question has been added to the list.",
      error: null,
    });
    expect(createTopic).toHaveBeenCalledWith("db", { creatorId: "fan-1", podcastId: PODCAST, title: "AI safety", description: null, speakerProfileId: SPEAKER });
    await runAfter();
    expect(captured).toHaveBeenCalledWith("nominations_v1:topic_created", { type: "question", podcast_id: PODCAST, has_speaker: true, surface: "podcast_page" });
  });

  it("answers an unknown show with the registry's not_found and fires nothing", async () => {
    createTopic.mockRejectedValueOnce(new AppError("not_found"));
    expect(await createTopicAction(input)).toMatchObject({ success: false, error: "not_found", message: "Couldn't add your suggestion — please try again." });
    expect(afterQueue).toHaveLength(0);
  });
});

describe("suggestTopic (the suggest dialog's form action)", () => {
  const target = { podcastId: PODCAST, speakerProfileId: null, speakerXHandle: "Guest_1", path: "/podcasts/jre" };
  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [k, v] of Object.entries(fields)) data.set(k, v);
    return data;
  };
  const idle = { status: "idle" as const, message: "" };

  it("creates the topic on the guest's handle, refreshes the page and captures it", async () => {
    createTopic.mockResolvedValueOnce({ id: TOPIC, type: "statement" });
    expect(await suggestTopic(target, idle, form({ title: " Space ", description: "", type: "statement" }))).toEqual({ status: "success", message: "Thanks — your suggestion is in." });
    expect(createTopic).toHaveBeenCalledWith("db", { creatorId: "fan-1", podcastId: PODCAST, title: "Space", type: "statement", description: null, speakerXHandle: "@guest_1" });
    expect(revalidatePath).toHaveBeenCalledWith("/podcasts/jre");
    await runAfter();
    expect(captured).toHaveBeenCalledWith("nominations_v1:topic_created", { type: "statement", podcast_id: PODCAST, has_speaker: true, surface: "nomination_page" });
  });

  it("answers an empty title and a signed-out fan in the form's state", async () => {
    expect(await suggestTopic(target, idle, form({ title: "  " }))).toEqual({ status: "error", message: "Please enter a topic or question." });
    viewer = null;
    expect(await suggestTopic(target, idle, form({ title: "x" }))).toEqual({ status: "error", message: "Please log in to suggest a topic." });
    expect(createTopic).not.toHaveBeenCalled();
  });
});

describe("setTopicVoteAction", () => {
  it("asks a signed-out fan to sign in", async () => {
    viewer = null;
    expect(await setTopicVoteAction({ topicId: TOPIC, vote: true, surface: "profile_page" })).toMatchObject({ success: false, error: "sign_in" });
  });

  it("keeps a votes limit of 30 a minute", async () => {
    voteTopic.mockResolvedValue({ voted: true, isNew: true });
    await times(30, () => setTopicVoteAction({ topicId: TOPIC, vote: true, surface: "profile_page" }));
    expect(await setTopicVoteAction({ topicId: TOPIC, vote: true, surface: "profile_page" })).toMatchObject({ success: false, error: "rate_limited" });
  });

  it("counts an upvote the server already has as done, and captures it", async () => {
    voteTopic.mockResolvedValueOnce({ voted: true, isNew: false });
    expect(await setTopicVoteAction({ topicId: TOPIC, vote: true, surface: "profile_page" })).toMatchObject({ success: true, data: { voted: true } });
    expect(voteTopic).toHaveBeenCalledWith("db", { topicId: TOPIC, voterId: "fan-1" });
    await runAfter();
    expect(captured).toHaveBeenCalledWith("nominations_v1:topic_upvote", { action: "add", topic_id: TOPIC, surface: "profile_page" });
  });

  it("reports a failed removal", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    unvoteTopic.mockRejectedValueOnce(new Error("db down"));
    expect(await setTopicVoteAction({ topicId: TOPIC, vote: false, surface: "profile_page" })).toMatchObject({ success: false, message: "Failed to remove vote", error: "internal" });
    expect(afterQueue).toHaveLength(0);
  });
});

describe("toggleTopicVote (the delegated clicks)", () => {
  it("writes the vote and captures it on the server", async () => {
    voteTopic.mockResolvedValueOnce({ voted: true, isNew: true });
    expect(await toggleTopicVote(TOPIC, false, "podcast_page")).toEqual({ success: true });
    await runAfter();
    expect(captured).toHaveBeenCalledWith("nominations_v1:topic_upvote", { action: "add", topic_id: TOPIC, surface: "podcast_page" });
  });

  it("asks a signed-out fan to sign in with a dialog", async () => {
    viewer = null;
    expect(await toggleTopicVote(TOPIC, true, "podcast_page")).toMatchObject({ success: false, error: "sign_in", authPrompt: { title: "Sign in to upvote" } });
  });
});

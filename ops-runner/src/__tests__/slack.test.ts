import {
  normalizeChannelName,
  createChannel,
  setChannelCanvas,
  postMessage,
  listWorkspaceMemberIds,
  addChannelToUsergroup,
} from "../services/slack";
import type { SlackDeps } from "../services/slack/types";

function fakeSlack(overrides: Record<string, unknown> = {}) {
  const web = {
    conversations: {
      create: jest.fn().mockResolvedValue({ ok: true, channel: { id: "C1", name: "camp-x" } }),
      invite: jest.fn().mockResolvedValue({ ok: true }),
      canvases: {
        create: jest.fn().mockResolvedValue({ ok: true, canvas_id: "F1" }),
      },
    },
    chat: {
      postMessage: jest.fn().mockResolvedValue({ ok: true, ts: "1700000000.000100" }),
    },
    users: {
      list: jest.fn().mockResolvedValue({ ok: true, members: [], response_metadata: {} }),
    },
    usergroups: {
      list: jest.fn().mockResolvedValue({ ok: true, usergroups: [] }),
      update: jest.fn().mockResolvedValue({ ok: true }),
    },
    ...overrides,
  };
  return { deps: { web } as unknown as SlackDeps, web };
}

describe("normalizeChannelName", () => {
  it("lowercases, keeps underscores, turns spaces/invalid into single hyphens", () => {
    expect(normalizeChannelName("SPEAKER_NAME X PODCAST")).toBe("speaker_name-x-podcast");
    expect(normalizeChannelName("Elon Musk × Lex Fridman")).toBe("elon-musk-lex-fridman");
  });
  it("trims leading/trailing separators", () => {
    expect(normalizeChannelName("-Hello-")).toBe("hello");
  });
  it("caps length at 80", () => {
    expect(normalizeChannelName("a".repeat(90)).length).toBe(80);
  });
});

describe("slack service surface", () => {
  it("createChannel calls conversations.create and maps id/name", async () => {
    const { deps, web } = fakeSlack();
    const out = await createChannel(deps, { name: "camp-x", isPrivate: true });
    expect(web.conversations.create).toHaveBeenCalledWith({ name: "camp-x", is_private: true });
    expect(web.conversations.invite).not.toHaveBeenCalled();
    expect(out).toEqual({ id: "C1", name: "camp-x" });
  });

  it("createChannel invites users (comma-joined) when given", async () => {
    const { deps, web } = fakeSlack();
    await createChannel(deps, { name: "camp-x", inviteUserIds: ["U1", "U2"] });
    expect(web.conversations.invite).toHaveBeenCalledWith({ channel: "C1", users: "U1,U2" });
  });

  it("createChannel batches invites at 1000 users per conversations.invite call", async () => {
    const { deps, web } = fakeSlack();
    const userIds = Array.from({ length: 1500 }, (_, i) => `U${i}`);
    await createChannel(deps, { name: "camp-x", inviteUserIds: userIds });
    expect(web.conversations.invite).toHaveBeenCalledTimes(2);
    expect(web.conversations.invite.mock.calls[0][0].users.split(",")).toHaveLength(1000);
    expect(web.conversations.invite.mock.calls[1][0].users.split(",")).toHaveLength(500);
  });

  it("setChannelCanvas creates a channel canvas with markdown content", async () => {
    const { deps, web } = fakeSlack();
    const out = await setChannelCanvas(deps, {
      channelId: "C1",
      markdown: "# Links\n- page\n- linear",
      title: "Campaign",
    });
    expect(web.conversations.canvases.create).toHaveBeenCalledWith({
      channel_id: "C1",
      document_content: { type: "markdown", markdown: "# Links\n- page\n- linear" },
      title: "Campaign",
    });
    expect(out).toEqual({ canvasId: "F1" });
  });

  it("postMessage posts via the bot and maps ts", async () => {
    const { deps, web } = fakeSlack();
    const out = await postMessage(deps, { channel: "C1", text: "EOD update" });
    expect(web.chat.postMessage).toHaveBeenCalledWith({ channel: "C1", text: "EOD update" });
    expect(out).toEqual({ ts: "1700000000.000100" });
  });

  it("postMessage passes Block Kit blocks through", async () => {
    const { deps, web } = fakeSlack();
    const blocks = [{ type: "divider" }];
    await postMessage(deps, { channel: "C1", text: "fallback", blocks });
    expect(web.chat.postMessage).toHaveBeenCalledWith({ channel: "C1", text: "fallback", blocks });
  });

  it("throws when conversations.create returns no channel", async () => {
    const { deps } = fakeSlack({
      conversations: {
        create: jest.fn().mockResolvedValue({ ok: true, channel: undefined }),
        invite: jest.fn(),
        canvases: { create: jest.fn() },
      },
    });
    await expect(createChannel(deps, { name: "x" })).rejects.toThrow(/no channel/);
  });

  it("throws when the canvas response has no canvas_id", async () => {
    const { deps } = fakeSlack({
      conversations: {
        create: jest.fn(),
        invite: jest.fn(),
        canvases: { create: jest.fn().mockResolvedValue({ ok: true }) },
      },
    });
    await expect(setChannelCanvas(deps, { channelId: "C1", markdown: "x" })).rejects.toThrow(
      /no canvas_id/
    );
  });
});

describe("addChannelToUsergroup", () => {
  it("appends the new channel to the group's existing default channels", async () => {
    const { deps, web } = fakeSlack({
      usergroups: {
        list: jest.fn().mockResolvedValue({
          ok: true,
          usergroups: [{ id: "S1", prefs: { channels: ["C0"] } }],
        }),
        update: jest.fn().mockResolvedValue({ ok: true }),
      },
    });

    await addChannelToUsergroup(deps, "S1", "C1");

    expect(web.usergroups.update).toHaveBeenCalledWith({ usergroup: "S1", channels: "C0,C1" });
  });

  it("is a no-op when the channel is already a default channel", async () => {
    const { deps, web } = fakeSlack({
      usergroups: {
        list: jest.fn().mockResolvedValue({
          ok: true,
          usergroups: [{ id: "S1", prefs: { channels: ["C0", "C1"] } }],
        }),
        update: jest.fn().mockResolvedValue({ ok: true }),
      },
    });

    await addChannelToUsergroup(deps, "S1", "C1");

    expect(web.usergroups.update).not.toHaveBeenCalled();
  });

  it("treats an unknown/missing usergroup as having no existing channels", async () => {
    const { deps, web } = fakeSlack();

    await addChannelToUsergroup(deps, "S404", "C1");

    expect(web.usergroups.update).toHaveBeenCalledWith({ usergroup: "S404", channels: "C1" });
  });
});

describe("listWorkspaceMemberIds", () => {
  it("excludes bots, deleted accounts, and Slackbot itself", async () => {
    const { deps, web } = fakeSlack({
      users: {
        list: jest.fn().mockResolvedValue({
          ok: true,
          members: [
            { id: "U1", is_bot: false, deleted: false },
            { id: "U2", is_bot: true, deleted: false },
            { id: "U3", is_bot: false, deleted: true },
            { id: "USLACKBOT", is_bot: false, deleted: false },
            { id: "U4", is_bot: false, deleted: false },
          ],
          response_metadata: {},
        }),
      },
    });

    const ids = await listWorkspaceMemberIds(deps);

    expect(ids).toEqual(["U1", "U4"]);
    expect(web.users.list).toHaveBeenCalledTimes(1);
  });

  it("paginates via next_cursor until exhausted", async () => {
    const list = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        members: [{ id: "U1", is_bot: false, deleted: false }],
        response_metadata: { next_cursor: "page2" },
      })
      .mockResolvedValueOnce({
        ok: true,
        members: [{ id: "U2", is_bot: false, deleted: false }],
        response_metadata: { next_cursor: "" },
      });
    const { deps } = fakeSlack({ users: { list } });

    const ids = await listWorkspaceMemberIds(deps);

    expect(ids).toEqual(["U1", "U2"]);
    expect(list).toHaveBeenCalledTimes(2);
    expect(list.mock.calls[1][0]).toMatchObject({ cursor: "page2" });
  });
});

describe("getSlackClient", () => {
  const OLD_ENV = process.env;
  afterEach(() => {
    process.env = OLD_ENV;
    jest.resetModules();
  });

  it("throws when unconfigured", () => {
    process.env = { ...OLD_ENV };
    delete process.env.CAMPAIGN_OPS_SLACK_BOT_TOKEN;
    jest.resetModules();
    const { getSlackClient } = require("../services/slack");
    expect(() => getSlackClient()).toThrow(/Slack not configured/);
  });

  it("builds a WebClient when CAMPAIGN_OPS_SLACK_BOT_TOKEN is set", () => {
    process.env = { ...OLD_ENV, CAMPAIGN_OPS_SLACK_BOT_TOKEN: "xoxb-123" };
    jest.resetModules();
    const { getSlackClient, isSlackConfigured } = require("../services/slack");
    expect(isSlackConfigured()).toBe(true);
    const deps = getSlackClient();
    expect(typeof deps.web.conversations.create).toBe("function");
  });
});

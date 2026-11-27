import { buildSlackCampaignChannel, updateCampaignChannelCanvas, CANVAS_LINK_PENDING } from "../campaigns/slack";
import type { SlackDeps } from "../services/slack/types";
import type { CampaignVars } from "../campaigns/types";

const VARS: CampaignVars = {
  campaignName: "Ada Lovelace x The Analytical Show",
  guestName: "Ada Lovelace",
  hostPodcastName: "The Analytical Show",
  campaignType: "Lite",
  primaryAngle: "AI and the future of computation",
  whyNowTrigger: "Anniversary of the Analytical Engine",
  communityNiche: "Tech history",
  campaignLaunchDate: "July 22, 2026",
  campaignPriority: "High",
};

/** A fake WebClient recording every call, mirroring slack.test.ts's fakeSlack. */
function fakeSlack() {
  const calls: { method: string; args: unknown[] }[] = [];
  const web = {
    conversations: {
      create: (...args: unknown[]) => {
        calls.push({ method: "conversations.create", args });
        return Promise.resolve({ ok: true, channel: { id: "C1", name: "ada-lovelace-x-the-analytical-show" } });
      },
      invite: (...args: unknown[]) => {
        calls.push({ method: "conversations.invite", args });
        return Promise.resolve({ ok: true });
      },
      canvases: {
        create: (...args: unknown[]) => {
          calls.push({ method: "canvases.create", args });
          return Promise.resolve({ ok: true, canvas_id: "F1" });
        },
      },
    },
    canvases: {
      edit: (...args: unknown[]) => {
        calls.push({ method: "canvases.edit", args });
        return Promise.resolve({ ok: true });
      },
    },
    chat: {
      postMessage: (...args: unknown[]) => {
        calls.push({ method: "chat.postMessage", args });
        return Promise.resolve({ ok: true, ts: "1700000000.000100" });
      },
    },
    usergroups: {
      list: (...args: unknown[]) => {
        calls.push({ method: "usergroups.list", args });
        return Promise.resolve({ ok: true, usergroups: [{ id: "S1", prefs: { channels: ["C0"] } }] });
      },
      update: (...args: unknown[]) => {
        calls.push({ method: "usergroups.update", args });
        return Promise.resolve({ ok: true });
      },
    },
  };
  return { deps: { web } as unknown as SlackDeps, calls };
}

describe("buildSlackCampaignChannel", () => {
  it("creates the channel from the campaign name, invites the roster, sets the canvas, and posts a welcome message", async () => {
    const { deps, calls } = fakeSlack();

    const out = await buildSlackCampaignChannel(deps, VARS, {
      inviteUserIds: ["U1", "U2"],
      links: { Linear: "https://linear.app/proj1", Nomination: "" },
    });

    const createCall = calls.find((c) => c.method === "conversations.create");
    expect(createCall?.args[0]).toEqual({
      name: "ada-lovelace-x-the-analytical-show",
      is_private: undefined,
    });

    const inviteCall = calls.find((c) => c.method === "conversations.invite");
    expect(inviteCall?.args[0]).toEqual({ channel: "C1", users: "U1,U2" });

    const canvasCall = calls.find((c) => c.method === "canvases.create");
    const canvasInput = canvasCall?.args[0] as { document_content: { markdown: string } };
    expect(canvasInput.document_content.markdown).toContain("Ada Lovelace");
    expect(canvasInput.document_content.markdown).not.toContain("[Guest Name]");
    // resolved links render as a real markdown link so Slack makes them clickable
    expect(canvasInput.document_content.markdown).toContain("- [Linear](https://linear.app/proj1)");
    // an empty/missing link value still renders its line, with a pending placeholder
    // instead of the url — so the canvas shows every known link at any point in activation
    expect(canvasInput.document_content.markdown).toContain(`- Nomination: ${CANVAS_LINK_PENDING}`);

    const postCall = calls.find((c) => c.method === "chat.postMessage");
    expect((postCall?.args[0] as { text: string }).text).toContain("Ada Lovelace x The Analytical Show");

    expect(out.channel.id).toBe("C1");
    expect(out.canvas.canvasId).toBe("F1");
  });

  it("skips invite when no user ids are given", async () => {
    const { deps, calls } = fakeSlack();
    await buildSlackCampaignChannel(deps, VARS);
    expect(calls.find((c) => c.method === "conversations.invite")).toBeUndefined();
  });

  it("adds the channel to the usergroup's default channels when usergroupId is given", async () => {
    const { deps, calls } = fakeSlack();
    await buildSlackCampaignChannel(deps, VARS, { usergroupId: "S1" });
    const updateCall = calls.find((c) => c.method === "usergroups.update");
    expect(updateCall?.args[0]).toEqual({ usergroup: "S1", channels: "C0,C1" });
  });

  it("skips the usergroup update when no usergroupId is given", async () => {
    const { deps, calls } = fakeSlack();
    await buildSlackCampaignChannel(deps, VARS);
    expect(calls.find((c) => c.method === "usergroups.update")).toBeUndefined();
  });
});

describe("updateCampaignChannelCanvas", () => {
  it("replaces the canvas with the given links, no placeholders left for resolved ones", async () => {
    const { deps, calls } = fakeSlack();

    await updateCampaignChannelCanvas(deps, "F1", VARS, {
      Linear: "https://linear.app/proj1",
      Nomination: "https://dlogos.xyz/nom1",
      "Google Drive": "https://drive.google.com/drive/folders/drive1",
    });

    const editCall = calls.find((c) => c.method === "canvases.edit");
    const args = editCall?.args[0] as {
      canvas_id: string;
      changes: [{ operation: string; document_content: { markdown: string } }];
    };
    expect(args.canvas_id).toBe("F1");
    expect(args.changes[0].operation).toBe("replace");
    const markdown = args.changes[0].document_content.markdown;
    expect(markdown).toContain("- [Linear](https://linear.app/proj1)");
    expect(markdown).toContain("- [Nomination](https://dlogos.xyz/nom1)");
    expect(markdown).toContain("- [Google Drive](https://drive.google.com/drive/folders/drive1)");
    expect(markdown).not.toContain(CANVAS_LINK_PENDING);
  });
});

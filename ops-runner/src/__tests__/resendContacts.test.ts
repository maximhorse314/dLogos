import { upsertContact } from "../services/resend/contacts";
import { __resetThrottleForTests } from "../services/resend/callResend";

beforeEach(() => __resetThrottleForTests());

const baseInput = {
  email: "a@b.com",
  properties: { display_name: "A", last_campaign_supported: "pod-1" },
  segmentIds: ["s1", "s2"],
};

it("creates the contact with properties AND segments in one call", async () => {
  const posts: any[] = [];
  const resend: any = {
    post: async (path: string, body: any) => { posts.push({ path, body }); return { data: { id: "c1" }, error: null }; },
    contacts: { update: async () => ({ error: null }), segments: { add: async () => ({ error: null }) } },
  };
  await upsertContact({ resend, db: {} as any, enabled: true }, baseInput);
  expect(posts).toHaveLength(1);
  expect(posts[0].path).toBe("/contacts");
  expect(posts[0].body.segments).toEqual([{ id: "s1" }, { id: "s2" }]);
  expect(posts[0].body.properties).toEqual({ display_name: "A", last_campaign_supported: "pod-1" });
});

it("falls back to update + per-segment adds when the contact already exists", async () => {
  const adds: string[] = [];
  let updateCall: any = null;
  const resend: any = {
    post: async () => ({ data: null, error: { statusCode: 409, message: "already exists" } }),
    contacts: {
      update: async (args: any) => { updateCall = args; return { error: null }; },
      segments: { add: async ({ segmentId }: any) => { adds.push(segmentId); return { error: null }; } },
    },
  };
  await upsertContact({ resend, db: {} as any, enabled: true }, baseInput);
  expect(updateCall).not.toBeNull();
  expect(updateCall.properties).toEqual({ display_name: "A", last_campaign_supported: "pod-1" });
  expect(adds).toEqual(["s1", "s2"]);
});

it("throws on a non-409 create error", async () => {
  const resend: any = {
    post: async () => ({ data: null, error: { statusCode: 500, message: "rate limit exceeded" } }),
    contacts: {
      update: async () => ({ error: null }),
      segments: { add: async () => ({ error: null }) },
    },
  };
  await expect(upsertContact({ resend, db: {} as any, enabled: true }, baseInput))
    .rejects.toThrow();
});

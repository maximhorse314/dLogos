import { DemoStore } from "../store";
import { createDemoSupabaseClient } from "../supabase/client";
import { RPC_HANDLERS } from "../supabase/rpcs/registry";

function makeClient() {
  const store = new DemoStore();
  store.seed({ podcasts: [{ id: "pod-1", name: "JRE" }] });
  return { store, client: createDemoSupabaseClient({ store, relations: {} }) };
}

afterEach(() => {
  // registry is module-global; tests that register handlers must clean up
  for (const key of Object.keys(RPC_HANDLERS)) delete RPC_HANDLERS[key];
});

describe("demo supabase client", () => {
  it("from() reaches the store through the builder", async () => {
    const { client } = makeClient();
    const { data } = await client.from("podcasts").select("*").eq("id", "pod-1");
    expect(data).toHaveLength(1);
  });

  it("rpc() with a registered handler returns its data in the envelope", async () => {
    const { client } = makeClient();
    RPC_HANDLERS.get_thing = (store) => store.table("podcasts").map((p) => ({ name: p.name }));
    const res = await client.rpc("get_thing", {});
    expect(res.data).toEqual([{ name: "JRE" }]);
    expect(res.error).toBeNull();
  });

  it("rpc().single() unwraps array data", async () => {
    const { client } = makeClient();
    RPC_HANDLERS.get_thing = () => [{ n: 1 }];
    const res = await client.rpc("get_thing").single();
    expect(res.data).toEqual({ n: 1 });
  });

  it("unmocked rpc throws the instructive fail-closed error", () => {
    const { client } = makeClient();
    return expect(client.rpc("get_mystery", {})).rejects.toThrow(
      /unmocked rpc: get_mystery[\s\S]*OUT_OF_DEMO_SCOPE/,
    );
  });

  it("auth is anon-first: getUser/getSession resolve null", async () => {
    const { client } = makeClient();
    expect((await client.auth.getUser()).data.user).toBeNull();
    expect((await client.auth.getSession()).data.session).toBeNull();
  });

  it("unmocked auth surface throws", () => {
    const { client } = makeClient();
    const auth = client.auth as unknown as Record<string, unknown>;
    expect(() => auth.signUp).toThrow(/unmocked supabase surface: auth\.signUp/);
    // The admin API has only the auth emails' generateLink (services/auth).
    const admin = auth.admin as Record<string, unknown>;
    expect(typeof admin.generateLink).toBe("function");
    expect(() => admin.deleteUser).toThrow(/unmocked supabase surface: auth\.admin\.deleteUser/);
  });

  it("storage accepts uploads benignly (share-image pipeline), rest fail-closed", async () => {
    const { client } = makeClient();
    const storage = client.storage as {
      from: (b: string) => {
        upload: (p: string, body: unknown) => Promise<{ data: { path: string }; error: null }>;
        getPublicUrl: (p: string) => { data: { publicUrl: string } };
      };
    };
    const up = await storage.from("share-cards").upload("x/y.jpg", "img-bytes");
    expect(up.error).toBeNull();
    expect(storage.from("b").getPublicUrl("p").data.publicUrl).toContain("demo.invalid");
    expect(() => (storage as unknown as Record<string, unknown>).createBucket).toThrow(
      /unmocked supabase surface: storage\.createBucket/,
    );
    expect(() => client.channel()).toThrow(/unmocked supabase surface: channel/);
  });
});

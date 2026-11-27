import { DemoStore } from "../store";
import { createDemoQueryBuilder } from "../supabase/queryBuilder";
import type { RelationsMap } from "../supabase/relations";

const RELATIONS: RelationsMap = {
  signatures: {
    signer_id: { references: "people", column: "id" },
    nominee_id: { references: "people", column: "id" },
  },
  comments: {
    signature_id: { references: "signatures", column: "id" },
  },
};

function makeStore(): DemoStore {
  const store = new DemoStore();
  store.seed({
    people: [
      { id: "p1", name: "Ada", x_handle: "@ada", followers: 100, bio: null },
      { id: "p2", name: "Grace", x_handle: "@grace", followers: 300, bio: "cs" },
      { id: "p3", name: "Alan", x_handle: "@alan", followers: 200, bio: "math" },
    ],
    signatures: [
      { id: "s1", signer_id: "p1", nominee_id: "p3", created_at: "2026-01-01T00:00:00Z" },
      { id: "s2", signer_id: "p2", nominee_id: "p3", created_at: "2026-01-02T00:00:00Z" },
    ],
    comments: [
      { id: "c1", signature_id: "s1", text: "great pick" },
      { id: "c2", signature_id: "s1", text: "agreed" },
    ],
  });
  return store;
}

function from(store: DemoStore, table: string) {
  return createDemoQueryBuilder(store, table, RELATIONS);
}

describe("filters", () => {
  it("eq / neq / in", async () => {
    const store = makeStore();
    expect((await from(store, "people").select("*").eq("id", "p1")).data).toHaveLength(1);
    expect((await from(store, "people").select("*").neq("id", "p1")).data).toHaveLength(2);
    expect((await from(store, "people").select("*").in("id", ["p1", "p3"])).data).toHaveLength(2);
  });

  it("eq coerces string/number like postgrest", async () => {
    const store = makeStore();
    const { data } = await from(store, "people").select("*").eq("followers", "300");
    expect(data).toHaveLength(1);
    expect((data as Array<{ id: string }>)[0].id).toBe("p2");
  });

  it("is null / not is null", async () => {
    const store = makeStore();
    expect((await from(store, "people").select("*").is("bio", null)).data).toHaveLength(1);
    expect((await from(store, "people").select("*").not("bio", "is", null)).data).toHaveLength(2);
  });

  it("gt/gte/lt/lte numeric and ISO-date strings", async () => {
    const store = makeStore();
    expect((await from(store, "people").select("*").gt("followers", 150)).data).toHaveLength(2);
    expect((await from(store, "people").select("*").lte("followers", 200)).data).toHaveLength(2);
    const { data } = await from(store, "signatures")
      .select("*")
      .gte("created_at", "2026-01-02T00:00:00Z");
    expect(data).toHaveLength(1);
  });

  it("ilike: % run, _ single char, case-insensitive", async () => {
    const store = makeStore();
    expect((await from(store, "people").select("*").ilike("name", "a%")).data).toHaveLength(2);
    expect((await from(store, "people").select("*").ilike("name", "GRACE")).data).toHaveLength(1);
    expect((await from(store, "people").select("*").ilike("name", "A_a")).data).toHaveLength(1);
  });

  it("or() with eq segments, ANDed with other filters", async () => {
    const store = makeStore();
    const { data } = await from(store, "people")
      .select("*")
      .or("id.eq.p1,id.eq.p2")
      .gt("followers", 150);
    expect(data).toHaveLength(1);
    expect((data as Array<{ id: string }>)[0].id).toBe("p2");
  });

  it("or() with in-lists (quoted or bare), as loadNominationActivityBatch narrows", async () => {
    const store = makeStore();
    const ids = (rows: unknown) => (rows as Array<{ id: string }>).map((r) => r.id).sort();
    const viaIn = await from(store, "people").select("*").or("id.in.(\"p1\",\"nope\"),name.in.(Grace)");
    const viaEq = await from(store, "people").select("*").or("id.eq.p1,name.eq.Grace");
    expect(ids(viaIn.data)).toEqual(ids(viaEq.data));
    expect(ids(viaIn.data)).toContain("p1");
  });

  it("or() throws on unsupported operators and nesting", () => {
    const store = makeStore();
    expect(() => from(store, "people").select("*").or("id.cs.{a}")).toThrow(/unparsed or\(\)/);
    expect(() => from(store, "people").select("*").or("and(id.eq.p1)")).toThrow(/nested or\(\)/);
  });

  it("or() with in.(...) segments, quoted values, ORed across columns", async () => {
    const store = makeStore();
    const { data } = await from(store, "people")
      .select("*")
      .or("id.in.(\"p1\",\"p3\"),x_handle.in.(\"@grace\")");
    const ids = (data as Array<{ id: string }>).map((r) => r.id).sort();
    expect(ids).toEqual(["p1", "p2", "p3"]);
  });

  it("contains() is jsonb containment: nested keys and arrays, scalars strictly", async () => {
    const store = new DemoStore();
    store.seed({
      configs: [
        { id: "a", page_config: { hidden: true, order: ["x", "y"] } },
        { id: "b", page_config: { hidden: "true" } },
        { id: "c", page_config: null },
      ],
    });
    const ids = async (val: unknown) => ((await from(store, "configs").select("id").contains("page_config", val)).data as Array<{ id: string }>).map((r) => r.id);
    expect(await ids({ hidden: true })).toEqual(["a"]);
    expect(await ids({ order: ["y"] })).toEqual(["a"]);
    expect(await ids({ hidden: false })).toEqual([]);
  });

  it("match() applies eq per key", async () => {
    const store = makeStore();
    const { data } = await from(store, "people").select("*").match({ id: "p1", name: "Ada" });
    expect(data).toHaveLength(1);
  });
});

describe("modifiers", () => {
  it("order asc/desc with nulls last", async () => {
    const store = makeStore();
    const asc = await from(store, "people").select("*").order("bio", { ascending: true });
    expect((asc.data as Array<{ id: string }>).map((r) => r.id)).toEqual(["p2", "p3", "p1"]);
    const desc = await from(store, "people").select("*").order("followers", { ascending: false });
    expect((desc.data as Array<{ id: string }>).map((r) => r.id)).toEqual(["p2", "p3", "p1"]);
  });

  it("range and limit", async () => {
    const store = makeStore();
    const ranged = await from(store, "people").select("*").order("followers").range(1, 2);
    expect(ranged.data).toHaveLength(2);
    const limited = await from(store, "people").select("*").limit(2);
    expect(limited.data).toHaveLength(2);
  });

  it("count exact with head returns count and no data", async () => {
    const store = makeStore();
    const res = await from(store, "signatures")
      .select("*", { count: "exact", head: true })
      .eq("nominee_id", "p3");
    expect(res.count).toBe(2);
    expect(res.data).toBeNull();
  });

  it("count exact without head returns both, count ignores range", async () => {
    const store = makeStore();
    const res = await from(store, "people").select("*", { count: "exact" }).range(0, 0);
    expect(res.count).toBe(3);
    expect(res.data).toHaveLength(1);
  });

  it("single: 1 row ok, 0 rows PGRST116, 2 rows PGRST116", async () => {
    const store = makeStore();
    const one = await from(store, "people").select("*").eq("id", "p1").single();
    expect((one.data as { name: string }).name).toBe("Ada");
    const none = await from(store, "people").select("*").eq("id", "nope").single();
    expect(none.data).toBeNull();
    expect(none.error?.code).toBe("PGRST116");
    const many = await from(store, "people").select("*").single();
    expect(many.error?.code).toBe("PGRST116");
  });

  it("maybeSingle: 0 rows -> null data, no error", async () => {
    const store = makeStore();
    const res = await from(store, "people").select("*").eq("id", "nope").maybeSingle();
    expect(res.data).toBeNull();
    expect(res.error).toBeNull();
  });
});

describe("projection and embeds", () => {
  it("projects named columns and aliases", async () => {
    const store = makeStore();
    const { data } = await from(store, "people").select("id, handle:x_handle").eq("id", "p1");
    expect(data).toEqual([{ id: "p1", handle: "@ada" }]);
  });

  it("star plus embed with alias and fk hint (to-one)", async () => {
    const store = makeStore();
    const { data } = await from(store, "signatures")
      .select("*, signer:people!signer_id(id, name)")
      .eq("id", "s1")
      .single();
    expect((data as { signer: { name: string } }).signer.name).toBe("Ada");
  });

  it("ambiguous embed without hint throws (two FKs to people)", () => {
    const store = makeStore();
    expect(() => from(store, "signatures").select("*, people(id)").eq("id", "s1")).not.toThrow();
    // the throw happens at execution
    return expect(
      from(store, "signatures").select("*, people(id)").eq("id", "s1"),
    ).rejects.toThrow(/ambiguous embed/);
  });

  it("reverse embed (to-many)", async () => {
    const store = makeStore();
    const { data } = await from(store, "signatures")
      .select("id, comments(text)")
      .eq("id", "s1")
      .single();
    expect((data as { comments: Array<{ text: string }> }).comments).toHaveLength(2);
  });

  it("two-level embeds recurse (comment -> signature -> signer)", async () => {
    const store = makeStore();
    const { data } = await from(store, "comments")
      .select("id, signatures(id, signer:people!signer_id(name))")
      .eq("id", "c1")
      .single();
    expect((data as any).signatures.signer.name).toBe("Ada");
  });

  it("constraint-name fk hints resolve (postgrest !<table>_<col>_fkey form)", async () => {
    const store = makeStore();
    const { data } = await from(store, "signatures")
      .select("id, people!signatures_signer_id_fkey(name)")
      .eq("id", "s1")
      .single();
    expect((data as any).people.name).toBe("Ada");
  });

  it("fk column name works as the relation name (postgrest profile_id(...) form)", async () => {
    const store = makeStore();
    const { data } = await from(store, "signatures")
      .select("id, signer_id(name)")
      .eq("id", "s2")
      .single();
    expect((data as any).signer_id.name).toBe("Grace");
  });

  it("unparsed select segments throw", () => {
    const store = makeStore();
    return expect(from(store, "people").select("id::text")).rejects.toThrow(/unparsed select/);
  });
});

describe("writes", () => {
  it("insert fills id (uuid shape) and created_at, mutates store", async () => {
    const store = makeStore();
    const res = await from(store, "signatures")
      .insert({ signer_id: "p3", nominee_id: "p1" })
      .select("*")
      .single();
    const row = res.data as { id: string; created_at: string };
    expect(row.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(row.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(store.table("signatures")).toHaveLength(3);
  });

  it("insert without select returns null data, status 201", async () => {
    const store = makeStore();
    const res = await from(store, "signatures").insert({ signer_id: "p1", nominee_id: "p2" });
    expect(res.data).toBeNull();
    expect(res.status).toBe(201);
  });

  it("insert preserves caller-provided id", async () => {
    const store = makeStore();
    await from(store, "people").insert({ id: "p9", name: "Alonzo" });
    expect(store.table("people").find((r) => r.id === "p9")).toBeTruthy();
  });

  it("double-await of the same insert builder does not double-insert", async () => {
    const store = makeStore();
    const builder = from(store, "people").insert({ name: "Kurt" });
    await builder;
    await builder;
    expect(store.table("people")).toHaveLength(4);
  });

  it("update().eq().select() mutates and returns rows", async () => {
    const store = makeStore();
    const res = await from(store, "people").update({ followers: 999 }).eq("id", "p1").select("*");
    expect((res.data as Array<{ followers: number }>)[0].followers).toBe(999);
    expect(store.table("people").find((r) => r.id === "p1")?.followers).toBe(999);
  });

  it("upsert with onConflict updates existing, inserts new", async () => {
    const store = makeStore();
    await from(store, "people").upsert(
      [
        { x_handle: "@ada", followers: 1 },
        { x_handle: "@new", name: "New", followers: 2 },
      ],
      { onConflict: "x_handle" },
    );
    expect(store.table("people")).toHaveLength(4);
    expect(store.table("people").find((r) => r.x_handle === "@ada")?.followers).toBe(1);
  });

  it("delete().eq() removes matching rows", async () => {
    const store = makeStore();
    await from(store, "comments").delete().eq("signature_id", "s1");
    expect(store.table("comments")).toHaveLength(0);
    expect(store.table("signatures")).toHaveLength(2);
  });
});

describe("fail-closed", () => {
  it("unknown builder method throws with pointer", () => {
    const store = makeStore();
    const b = from(store, "people") as unknown as Record<string, () => void>;
    expect(() => b.textSearch()).toThrow(/unmocked builder method: \.textSearch/);
  });

  it("not(in) excludes a postgrest (a,b,c) list and a plain array", async () => {
    const store = makeStore();
    const s1 = await from(store, "people").select("*").not("id", "in", "(p1,p3)");
    expect((s1.data as Array<{ id: string }>).map((r) => r.id)).toEqual(["p2"]);
    const s2 = await from(store, "people").select("*").not("id", "in", ["p2"]);
    expect((s2.data as Array<{ id: string }>).map((r) => r.id).sort()).toEqual(["p1", "p3"]);
  });

  it("not() with unsupported operator throws", () => {
    const store = makeStore();
    expect(() => from(store, "people").select("*").not("id", "like", "x")).toThrow(
      /not\("like"\) not supported/,
    );
  });

  it("throwOnError rejects on PGRST116", () => {
    const store = makeStore();
    return expect(
      from(store, "people").select("*").eq("id", "nope").single().throwOnError(),
    ).rejects.toThrow(/JSON object requested/);
  });

  it("abortSignal is a harmless no-op", async () => {
    const store = makeStore();
    const res = await from(store, "people").select("*").abortSignal({} as AbortSignal);
    expect(res.data).toHaveLength(3);
  });
});

describe("write mirror (the Drizzle side's copy)", () => {
  it("copies inserted, updated and deleted rows before the builder resolves", async () => {
    const store = makeStore();
    const calls: Array<[string, string[], boolean]> = [];
    let release: () => void = () => undefined;
    store.setWriteMirror((table, rows, deleted) => {
      calls.push([table, rows.map((r) => String(r.id)), deleted]);
      return new Promise<void>((resolve) => (release = resolve));
    });
    let settled = false;
    const insert = from(store, "people").insert({ id: "p9", name: "Barbara" }).then(() => (settled = true));
    await Promise.resolve();
    expect(calls).toEqual([["people", ["p9"], false]]);
    expect(settled).toBe(false);
    release();
    await insert;
    store.setWriteMirror(async (table, rows, deleted) => void calls.push([table, rows.map((r) => String(r.id)), deleted]));
    await from(store, "people").update({ bio: "x" }).eq("id", "p1");
    await from(store, "people").delete().eq("id", "p2");
    await from(store, "people").select("*");
    expect(calls.slice(1)).toEqual([["people", ["p1"], false], ["people", ["p2"], true]]);
  });

  it("a failed copy is reported, never thrown into the write", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const store = makeStore();
    store.setWriteMirror(async () => {
      throw new Error("constraint");
    });
    const res = await from(store, "people").insert({ id: "p9" });
    expect(res.error).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("write to \"people\" not copied to PGlite"));
    warn.mockRestore();
  });
});

describe("or() with neq", () => {
  it("keeps rows whose column differs, never a NULL one (the explore page's source.neq.ai)", async () => {
    const store = makeStore();
    const res = await from(store, "people").select("id").or("bio.neq.cs,id.eq.p2");
    expect((res.data as { id: string }[]).map((r) => r.id).sort()).toEqual(["p2", "p3"]);
  });
});

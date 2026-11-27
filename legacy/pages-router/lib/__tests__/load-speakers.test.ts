import { loadTrendingSpeakers, loadHottestNominationsForSpeakersPage, loadAllSpeakersForGrid } from "../load-speakers";
import { createBackendServiceRoleClient, createBackendSupabaseClient } from "@/services/backendAuthService";

jest.mock("@/services/backendAuthService");

describe("loadTrendingSpeakers", () => {
  it("returns top N speakers ordered by votes_count desc", async () => {
    const supabase = {
      rpc: jest.fn().mockResolvedValue({
        data: [
          { x_handle: "@sama", first_name: "Sam", last_name: "Altman", image_url: "s.jpg", bio: "b", votes_count: 12 },
          { x_handle: "@dario", first_name: "Dario", last_name: "Amodei", image_url: "d.jpg", bio: "b", votes_count: 9 },
        ],
        error: null,
      }),
    };
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(supabase);
    const result = await loadTrendingSpeakers({ limit: 5, days: 7 });
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ x_handle: "sama", display_name: "Sam Altman", votes_count: 12 });
  });

  it("passes through profiles.slug from get_user_list (profile URLs are slug-first, not x_handle)", async () => {
    const supabase = {
      rpc: jest.fn().mockResolvedValue({
        data: [
          { x_handle: "@sama", slug: "sam-altman-abc123", first_name: "Sam", last_name: "Altman", votes_count: 12 },
          { x_handle: "", slug: "x-less-speaker", first_name: "X-less", last_name: "Speaker", votes_count: 1 },
        ],
        error: null,
      }),
    };
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(supabase);
    const result = await loadTrendingSpeakers({ limit: 5 });
    expect(result[0]).toMatchObject({ slug: "sam-altman-abc123" });
    expect(result[1]).toMatchObject({ slug: "x-less-speaker", x_handle: "" });
  });

  it("calls get_user_list RPC with sort_by votes_count_period", async () => {
    const rpc = jest.fn().mockResolvedValue({ data: [], error: null });
    (createBackendSupabaseClient as jest.Mock).mockReturnValue({ rpc });
    await loadTrendingSpeakers({ limit: 10 });
    expect(rpc).toHaveBeenCalledWith("get_user_list", expect.objectContaining({
      sort_by: "votes_count_period",
      items_per_page: 10,
      current_page: 1,
    }));
  });

  it("passes period_days 30 so get_user_list doesn't fall back to the lifetime total (j279)", async () => {
    const rpc = jest.fn().mockResolvedValue({ data: [], error: null });
    (createBackendSupabaseClient as jest.Mock).mockReturnValue({ rpc });
    await loadTrendingSpeakers({ limit: 10 });
    expect(rpc).toHaveBeenCalledWith("get_user_list", expect.objectContaining({
      period_days: 30,
    }));
  });

  it("keeps a numeric votes_count_period from get_user_list", async () => {
    const supabase = {
      rpc: jest.fn().mockResolvedValue({
        data: [{ x_handle: "@sama", first_name: "Sam", votes_count: 12, votes_count_period: 4 }],
        error: null,
      }),
    };
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(supabase);
    const result = await loadTrendingSpeakers({ limit: 5 });
    expect(result[0].votes_count_period).toBe(4);
  });

  it("maps a missing votes_count_period to null, never 0", async () => {
    const supabase = {
      rpc: jest.fn().mockResolvedValue({
        data: [{ x_handle: "@sama", first_name: "Sam", votes_count: 12 }],
        error: null,
      }),
    };
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(supabase);
    const result = await loadTrendingSpeakers({ limit: 5 });
    expect(result[0].votes_count_period).toBeNull();
  });
});

describe("loadHottestNominationsForSpeakersPage", () => {
  // On the service role: the RPC only counts, and every signature counts (private ones never named).
  it("returns nominations with podcast + nominee context", async () => {
    const supabase = {
      rpc: jest.fn().mockResolvedValue({
        data: [
          {
            x_handle: "@sama",
            votes_count: 12,
            nominee: { first_name: "Sam", last_name: "Altman", image_url: "s.jpg" },
            podcast: { id: "p1", slug: "dwarkesh", name: "Dwarkesh", image_url: "p.jpg" },
          },
        ],
        error: null,
      }),
    };
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(supabase);
    const r = await loadHottestNominationsForSpeakersPage({ limit: 3, days: 7 });
    expect(r).toHaveLength(1);
    expect(r[0].podcast.slug).toBe("dwarkesh");
    expect(r[0].x_handle).toBe("sama");
  });

  it("carries the nominee's profile slug through — guest URLs are keyed on it, not x_handle", async () => {
    const supabase = {
      rpc: jest.fn().mockResolvedValue({
        data: [
          {
            x_handle: "@sama",
            votes_count: 12,
            nominee: { first_name: "Sam", last_name: "Altman", image_url: "s.jpg", slug: "sam-altman-4f2c" },
            podcast: { id: "p1", slug: "dwarkesh", name: "Dwarkesh", image_url: "p.jpg" },
          },
          {
            // X-less nominee: no x_handle, only resolvable via slug.
            x_handle: null,
            votes_count: 3,
            nominee: { first_name: "Anon", last_name: null, image_url: null, slug: "anon-guest-9a1b" },
            podcast: { id: "p1", slug: "dwarkesh", name: "Dwarkesh", image_url: "p.jpg" },
          },
        ],
        error: null,
      }),
    };
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(supabase);
    const r = await loadHottestNominationsForSpeakersPage({ limit: 3, days: 7 });
    expect(r[0].slug).toBe("sam-altman-4f2c");
    expect(r[1].slug).toBe("anon-guest-9a1b");
  });

  it("defaults p_sort_by to votes", async () => {
    const rpc = jest.fn().mockResolvedValue({ data: [], error: null });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue({ rpc });
    await loadHottestNominationsForSpeakersPage({ limit: 3, days: 7 });
    expect(rpc).toHaveBeenCalledWith("get_podcast_nomination_votes", expect.objectContaining({
      p_sort_by: "votes",
    }));
  });

  it("passes sortBy=created_at through as p_sort_by for the real 'new' order", async () => {
    const rpc = jest.fn().mockResolvedValue({ data: [], error: null });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue({ rpc });
    await loadHottestNominationsForSpeakersPage({ limit: 24, sortBy: "created_at" });
    expect(rpc).toHaveBeenCalledWith("get_podcast_nomination_votes", expect.objectContaining({
      p_sort_by: "created_at",
    }));
  });
});

describe("loadAllSpeakersForGrid", () => {
  it("returns the first N popular speakers", async () => {
    const supabase = {
      rpc: jest.fn().mockResolvedValue({ data: [{ x_handle: "@x", first_name: "X", last_name: null, image_url: null, votes_count: 1 }], error: null }),
    };
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(supabase);
    const r = await loadAllSpeakersForGrid({ limit: 10 });
    expect(r).toHaveLength(1);
  });

  it("calls get_user_list with sort_by popularity", async () => {
    const rpc = jest.fn().mockResolvedValue({ data: [], error: null });
    (createBackendSupabaseClient as jest.Mock).mockReturnValue({ rpc });
    await loadAllSpeakersForGrid({ limit: 30 });
    expect(rpc).toHaveBeenCalledWith("get_user_list", expect.objectContaining({
      sort_by: "popularity",
      items_per_page: 30,
      current_page: 1,
    }));
  });

  it("does not send a period_days window for the popularity sort", async () => {
    const rpc = jest.fn().mockResolvedValue({ data: [], error: null });
    (createBackendSupabaseClient as jest.Mock).mockReturnValue({ rpc });
    await loadAllSpeakersForGrid({ limit: 30 });
    const args = rpc.mock.calls[0][1];
    expect(args).not.toHaveProperty("period_days");
  });
});

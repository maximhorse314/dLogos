import {
  MY_POLL_VOTES_EVENT,
  readMyPollVotes,
  readMyPollVotesRaw,
  readOrCreateAnonId,
  rememberMyVote,
} from "@/lib/polls/voteStorage";

/** The two keys both routers' poll cards share — their shape is the contract. */
describe("poll vote storage", () => {
  beforeEach(() => window.localStorage.clear());

  it("remembers votes under dlogos_poll_votes and notifies this window", () => {
    const heard = jest.fn();
    window.addEventListener(MY_POLL_VOTES_EVENT, heard);
    rememberMyVote("p1", "o1");
    rememberMyVote("p2", "o2");
    window.removeEventListener(MY_POLL_VOTES_EVENT, heard);

    expect(readMyPollVotes()).toEqual({ p1: "o1", p2: "o2" });
    expect(JSON.parse(window.localStorage.getItem("dlogos_poll_votes") ?? "{}")).toEqual({ p1: "o1", p2: "o2" });
    expect(readMyPollVotesRaw()).toBe(window.localStorage.getItem("dlogos_poll_votes"));
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it("ignores malformed stored votes", () => {
    window.localStorage.setItem("dlogos_poll_votes", "[1,2]");
    expect(readMyPollVotes()).toEqual({});
    window.localStorage.setItem("dlogos_poll_votes", "{\"p1\":\"o1\",\"p2\":3}");
    expect(readMyPollVotes()).toEqual({ p1: "o1" });
    window.localStorage.setItem("dlogos_poll_votes", "not json");
    expect(readMyPollVotes()).toEqual({});
  });

  it("mints the anon id once under dlogos_poll_anon_id", () => {
    const first = readOrCreateAnonId();
    expect(first).toBeTruthy();
    expect(readOrCreateAnonId()).toBe(first);
    expect(window.localStorage.getItem("dlogos_poll_anon_id")).toBe(first);
  });
});

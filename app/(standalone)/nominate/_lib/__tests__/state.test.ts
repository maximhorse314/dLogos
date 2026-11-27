import {
  entryOf,
  exitHref,
  flowHref,
  legacyStepHref,
  nominateFlowHref,
  parseFlowUrl,
  pickerPairQuery,
  pickerPatch,
  resolveStep,
  restartHref,
  safeReturnPath,
  stepAfterVote,
  withFavorite,
  withPassThrough,
  withRail,
} from "../state";

const parse = (qs: string) => parseFlowUrl(new URLSearchParams(qs));

describe("parseFlowUrl / flowHref", () => {
  it("round-trips a full state and omits defaults", () => {
    const qs = "entry=quick&podcast=jre&guest=naval";
    expect(flowHref(parse(`${qs}&step=comment`))).toBe(`/nominate/comment?${qs}`);
    expect(flowHref(parseFlowUrl(new URLSearchParams(qs), "comment"))).toBe(`/nominate/comment?${qs}`);
    expect(flowHref(parse(""))).toBe("/nominate");
  });

  it("refuses X handles and unknown values", () => {
    const state = parse("guest=@naval&entry=bogus&step=pay&st=nope");
    expect(state.guest).toBeNull();
    expect(state.entry).toBe("nominate");
    expect(state.step).toBeNull();
    expect(state.speakerRail.tab).toBe("trending");
  });

  it("writes rail state only while the picker is on screen", () => {
    const picker = parse("sq=nav&pt=most&pp=3");
    expect(flowHref(picker)).toBe("/nominate?sq=nav&pt=most&pp=3");
    const comment = parse("podcast=jre&guest=naval&step=comment&sq=nav");
    expect(flowHref(comment)).toBe("/nominate/comment?podcast=jre&guest=naval");
  });

  it("caps pages and dedupes favorites", () => {
    const state = parse("sp=99&sf=a,b,a,,c");
    expect(state.speakerRail.pages).toBe(8);
    expect(state.speakerRail.favorites).toEqual(["a", "b", "c"]);
    expect(withFavorite(state.speakerRail, "a").favorites).toEqual(["b", "c", "a"]);
  });

  it("resets pages on a new list, keeps them on a page bump", () => {
    const state = parse("sp=3");
    expect(withRail(state, "speaker", { query: "x" }).speakerRail.pages).toBe(1);
    expect(withRail(state, "speaker", { pages: 4 }).speakerRail.pages).toBe(4);
  });
});

describe("resolveStep", () => {
  it("is the picker until the pair is whole", () => {
    expect(resolveStep(parse("step=rally&podcast=jre"))).toBe("vote");
  });

  it("degrades a locked entry without a pair to the journey", () => {
    expect(entryOf(parse("entry=rally&podcast=jre")).kind).toBe("nominate");
  });

  it("opens each entry on its own step", () => {
    const pair = "podcast=jre&guest=naval";
    expect(resolveStep(parse(pair))).toBe("vote");
    expect(resolveStep(parse(`${pair}&entry=quick`))).toBe("comment");
    expect(resolveStep(parse(`${pair}&entry=voice`))).toBe("comment");
    expect(resolveStep(parse(`${pair}&entry=rally`))).toBe("rally");
  });

  it("never walks a locked entry back past where it opened", () => {
    expect(resolveStep(parse("podcast=jre&guest=naval&entry=quick&step=vote"))).toBe("comment");
    expect(resolveStep(parse("podcast=jre&guest=naval&entry=rally&step=comment"))).toBe("rally");
  });

  it("lets the journey go back to the picker", () => {
    expect(resolveStep(parse("podcast=jre&guest=naval&step=vote"))).toBe("vote");
  });
});

describe("Phase B: money entries", () => {
  const pair = "podcast=jre&guest=naval";

  it("opens the takeovers on their own step and round-trips the money params", () => {
    expect(resolveStep(parse(`${pair}&entry=pledge`))).toBe("pledge");
    expect(resolveStep(parse(`${pair}&entry=boost`))).toBe("boost");
    expect(flowHref(parse(`entry=boost&${pair}&step=backingComment&bo=b1`))).toBe(`/nominate/backing-comment?entry=boost&${pair}&bo=b1`);
  });

  it("charts the pledge step on a voted entry only when asked", () => {
    expect(entryOf(parse(`${pair}&entry=voted`))).toEqual({ kind: "voted", pledge: false });
    expect(entryOf(parse(`${pair}&entry=voted&pledge=1`))).toEqual({ kind: "voted", pledge: true });
    expect(resolveStep(parse(`${pair}&entry=voted&step=pledge`))).toBe("comment");
    expect(resolveStep(parse(`${pair}&entry=voted&pledge=1&step=pledge`))).toBe("pledge");
  });

  it("never names the pay screen", () => {
    expect(parse(`${pair}&entry=pledge&step=pay`).step).toBeNull();
  });
});

describe("return path + caller links", () => {
  it("accepts same-site paths only", () => {
    expect(safeReturnPath("/podcasts/jre/guests/naval?x=1#vote")).toBe("/podcasts/jre/guests/naval?x=1#vote");
    for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", "podcasts/x", "/a\nb", ""]) {
      expect(safeReturnPath(bad)).toBeNull();
    }
  });

  it("carries back through every step href", () => {
    const state = parse("podcast=jre&guest=naval&back=%2Fpodcasts%2Fjre");
    expect(flowHref({ ...state, step: "rally" })).toBe("/nominate/rally?podcast=jre&guest=naval&back=%2Fpodcasts%2Fjre");
  });

  it("builds a caller's link from open(config, entry)'s facts", () => {
    expect(nominateFlowHref({ entry: "voted", podcast: "jre", guest: "naval", pledge: true, returnTo: "/podcasts/jre" })).toBe(
      "/nominate/comment?entry=voted&pledge=1&podcast=jre&guest=naval&door=1&back=%2Fpodcasts%2Fjre",
    );
    expect(nominateFlowHref({ entry: "rally", podcast: "jre", guest: "naval", voterCard: true })).toBe(
      "/nominate/rally?entry=rally&podcast=jre&guest=naval&card=voter",
    );
    // pledge=1 means nothing off a voted entry; a handle is refused, degrading to the picker.
    expect(nominateFlowHref({ entry: "quick", podcast: "jre", guest: "@naval", pledge: true })).toBe(
      "/nominate?entry=quick&podcast=jre",
    );
  });
});

describe("a sign-up owed onboarding (?auth=)", () => {
  it("is read, kept through every step href, and refused when it isn't a sign-in method", () => {
    const state = parse("podcast=jre&guest=naval&step=comment&back=%2Fpodcasts%2Fjre&auth=email");
    expect(state.auth).toBe("email");
    expect(flowHref({ ...state, step: "rally" })).toBe(
      "/nominate/rally?podcast=jre&guest=naval&back=%2Fpodcasts%2Fjre&auth=email",
    );
    expect(parse("auth=signin").auth).toBeNull();
  });

  it("goes out on every exit, and only when there is one", () => {
    const signedUp = parse("podcast=jre&guest=naval&back=%2Fpodcasts%2Fjre%3Ftab%3Dvotes&auth=google");
    expect(exitHref(signedUp, signedUp.back!)).toBe("/podcasts/jre?tab=votes&auth=google");
    expect(exitHref(signedUp, "/")).toBe("/?auth=google");
    const returning = parse("podcast=jre&guest=naval&back=%2Fpodcasts%2Fjre");
    expect(exitHref(returning, "/explore")).toBe("/explore");
  });

  it("survives Start over, with where Close returns to", () => {
    expect(restartHref(parse("podcast=jre&guest=naval&step=done&back=%2Fpodcasts%2Fjre&auth=x"))).toBe(
      "/nominate?back=%2Fpodcasts%2Fjre&auth=x",
    );
    expect(restartHref(parse("podcast=jre&guest=naval"))).toBe("/nominate");
  });
});

/*
 * THE JOURNEY'S PLEDGE STEP (C1, 2026-10-07). The picker hands off to Pledge; the server's
 * offer decides whether the pair has one, and a pair that does not lands on Shape. After a
 * pledge the fan is on `backingComment`, which the journey rail draws as its Shape pip.
 */
describe("the journey's pledge step (C1)", () => {
  const pair = "podcast=jre&guest=naval";

  it("lands a picker hand-off to Pledge on Pledge when the pair takes one", () => {
    expect(resolveStep(parse(`${pair}&step=pledge`), { kind: "nominate", pledge: true })).toBe("pledge");
  });

  it("lands it on Shape when the pair does not", () => {
    expect(resolveStep(parse(`${pair}&step=pledge`), { kind: "nominate" })).toBe("comment");
  });

  it("keeps the post-pledge Shape step on a journey rail", () => {
    expect(resolveStep(parse(`${pair}&step=backingComment`), { kind: "nominate", pledge: true })).toBe("backingComment");
    expect(resolveStep(parse(`${pair}&entry=quick&step=backingComment`), { kind: "quick", pledge: true })).toBe(
      "backingComment",
    );
  });

  it("opens a quick entry that offers a pledge on Pledge", () => {
    expect(resolveStep(parse(`${pair}&entry=quick`), { kind: "quick", pledge: true })).toBe("pledge");
  });
});

describe("one route per step", () => {
  const pair = "podcast=jre&guest=naval";

  it("sends an old ?step= link to its step's route with the same query", () => {
    expect(legacyStepHref(new URLSearchParams(`${pair}&step=rally&sig=s1&back=%2Fx`))).toBe(`/nominate/rally?${pair}&sig=s1&back=%2Fx`);
    expect(legacyStepHref(new URLSearchParams(`${pair}&step=backingComment&entry=pledge`))).toBe(`/nominate/backing-comment?entry=pledge&${pair}`);
    expect(legacyStepHref(new URLSearchParams(pair))).toBeNull();
    expect(legacyStepHref(new URLSearchParams(`${pair}&step=pay`))).toBeNull();
  });

  it("opens a caller's link on the entry's own step", () => {
    expect(nominateFlowHref({ entry: "quick", podcast: "jre", guest: "naval" })).toBe(`/nominate/comment?entry=quick&${pair}&door=1`);
    expect(nominateFlowHref({ entry: "voice", podcast: "jre", guest: "naval", record: true })).toBe(`/nominate/comment?entry=voice&${pair}&view=record`);
    expect(nominateFlowHref({ entry: "pledge", podcast: "jre", guest: "naval" })).toBe(`/nominate/pledge?entry=pledge&${pair}`);
    expect(nominateFlowHref({ entry: "boost", podcast: "jre", guest: "naval" })).toBe(`/nominate/boost?entry=boost&${pair}`);
    expect(nominateFlowHref({ podcast: "jre" })).toBe("/nominate?podcast=jre");
  });

  it("puts the pledge in front of the step after the vote when the pair offers one", () => {
    const door = parseFlowUrl(new URLSearchParams(`${pair}&door=1`), "comment");
    expect(resolveStep(door, { kind: "nominate", pledge: true })).toBe("pledge");
    expect(resolveStep(door, { kind: "nominate" })).toBe("comment");
    expect(resolveStep({ ...door, door: false }, { kind: "nominate", pledge: true })).toBe("comment");
    const quick = parseFlowUrl(new URLSearchParams(`entry=quick&${pair}&door=1`), "comment");
    expect(resolveStep(quick, { kind: "quick", pledge: true })).toBe("pledge");
  });

  it("drops the door once the fan moves on", () => {
    const door = parseFlowUrl(new URLSearchParams(`${pair}&door=1`), "comment");
    expect(flowHref({ ...door, step: "rally" })).toBe(`/nominate/rally?${pair}`);
    expect(flowHref({ ...door, step: "pledge", door: false })).toBe(`/nominate/pledge?${pair}`);
    expect(flowHref(door)).toBe(`/nominate/comment?${pair}&door=1`);
  });

  it("links the step the server opens when the caller knows the pair's pledge offer (no door redirect)", () => {
    expect(nominateFlowHref({ entry: "quick", podcast: "jre", guest: "naval", pledgeOffer: true })).toBe(`/nominate/pledge?entry=quick&${pair}`);
    expect(nominateFlowHref({ entry: "quick", podcast: "jre", guest: "naval", pledgeOffer: false })).toBe(`/nominate/comment?entry=quick&${pair}&door=1`);
    expect(nominateFlowHref({ entry: "voted", podcast: "jre", guest: "naval", pledge: true, pledgeOffer: true })).toBe(
      `/nominate/pledge?entry=voted&pledge=1&${pair}`,
    );
    // The offer means nothing to an entry that does not start with the vote, nor to the picker.
    expect(nominateFlowHref({ entry: "rally", podcast: "jre", guest: "naval", pledgeOffer: true })).toBe(`/nominate/rally?entry=rally&${pair}`);
    expect(nominateFlowHref({ entry: "nominate", podcast: "jre", guest: "naval", pledgeOffer: true })).toBe(`/nominate?${pair}`);
    // The server keeps the linked step: the same rule decides both.
    expect(resolveStep(parseFlowUrl(new URLSearchParams(`entry=quick&${pair}`), "pledge"), { kind: "quick", pledge: true })).toBe("pledge");
    expect(resolveStep(parseFlowUrl(new URLSearchParams(`entry=quick&${pair}&door=1`), "comment"), { kind: "quick" })).toBe("comment");
  });

  it("stepAfterVote: the picker's made pair and teaser, and a state with no pair", () => {
    const picker = parseFlowUrl(new URLSearchParams(pair), "vote");
    expect(flowHref(stepAfterVote(picker, true))).toBe(`/nominate/pledge?${pair}`);
    expect(flowHref(stepAfterVote(picker, false))).toBe(`/nominate/comment?${pair}&door=1`);
    expect(stepAfterVote(parseFlowUrl(new URLSearchParams("podcast=jre"), "vote"), true).step).toBe("vote");
  });

  it("sends a legacy door link to the entry's step", () => {
    expect(resolveStep(parseFlowUrl(new URLSearchParams(`entry=quick&${pair}`), "vote"))).toBe("comment");
    expect(resolveStep(parseFlowUrl(new URLSearchParams(`entry=rally&${pair}`), "vote"))).toBe("rally");
  });
});

describe("the picker built at deploy", () => {
  it("adds back and auth to an href built without them, never twice", () => {
    expect(withPassThrough("/nominate/comment?podcast=jre&guest=naval&door=1", { back: "/explore", auth: null })).toBe(
      "/nominate/comment?podcast=jre&guest=naval&door=1&back=%2Fexplore",
    );
    expect(withPassThrough("/nominate/comment?back=%2Fa", { back: "/b", auth: "email" })).toBe("/nominate/comment?back=%2Fa&auth=email");
    expect(withPassThrough("/nominate/comment?podcast=jre", { back: null, auth: null })).toBe("/nominate/comment?podcast=jre");
  });
});

/* The URL's pair as the picker's reads and the page's holes key it (`pickerPairQuery`). */
describe("pickerPairQuery", () => {
  it("is empty when the URL names nothing", () => {
    expect(pickerPairQuery(parse(""))).toBe("");
    expect(pickerPairQuery(parse("st=most&sq=x"))).toBe("");
  });

  it("names a guest and a podcast, podcast first", () => {
    expect(pickerPairQuery(parse("guest=naval&podcast=jre"))).toBe("podcast=jre&guest=naval");
    expect(pickerPairQuery(parse("podcast=jre"))).toBe("podcast=jre");
    expect(pickerPairQuery(parse("guest=naval"))).toBe("guest=naval");
  });

  it("names a web pick by ws/wk/wn/wi and drops the guest even when one is set", () => {
    const state = parse("podcast=jre&guest=naval&ws=s1&wk=k1&wn=Chris%20Oliver&wi=https%3A%2F%2Fx.test%2Fa.png");
    expect(state.guest).toBe("naval");
    const query = pickerPairQuery(state);
    expect(query).toBe("podcast=jre&ws=s1&wk=k1&wn=Chris+Oliver&wi=https%3A%2F%2Fx.test%2Fa.png");
    expect(new URLSearchParams(query).has("guest")).toBe(false);
  });

  it("never carries rail, back, entry or any other step param", () => {
    const state = parse(
      "podcast=jre&guest=naval&entry=quick&pledge=1&step=comment&door=1&st=most&sq=x&sc=science&sp=3&sf=a,b&pt=most&pq=y&pc=tech&pp=2&pf=c" +
        "&sig=s1&pl=p1&bo=b1&card=voter&view=record&back=%2Fpodcasts%2Fjre&auth=email",
    );
    expect(pickerPairQuery(state)).toBe("podcast=jre&guest=naval");
    expect(pickerPairQuery(parse("podcast=jre&back=%2Fx&entry=rally&sq=nav"))).toBe("podcast=jre");
  });
});

/* How an exit returns to `back` (`ret`, `islands/flowExit.ts`): read, carried only beside `back`, never on an exit. */
describe("ret: how an exit returns to back", () => {
  const pair = "podcast=jre&guest=naval";

  it("reads history and reload, and nothing else", () => {
    expect(parse("ret=history&back=/x").ret).toBe("history");
    expect(parse("ret=reload&back=/x").ret).toBe("reload");
    expect(parse("ret=bogus&back=/x").ret).toBeNull();
    expect(parse("back=/x").ret).toBeNull();
  });

  it("is written only beside back, and round-trips with it", () => {
    const state = parse(`${pair}&back=%2Fx`);
    expect(flowHref({ ...state, ret: "history", back: null })).toBe(`/nominate?${pair}`);
    expect(new URLSearchParams(flowHref({ ...state, ret: "history", back: null }).split("?")[1]).has("ret")).toBe(false);
    expect(flowHref({ ...state, ret: "history" })).toBe(`/nominate?${pair}&back=%2Fx&ret=history`);
    const qs = `${pair}&back=%2Fpodcasts%2Fjre&ret=reload`;
    expect(flowHref(parse(qs))).toBe(`/nominate?${qs}`);
    const rally = parseFlowUrl(new URLSearchParams(qs), "rally");
    expect(flowHref(parseFlowUrl(new URLSearchParams(flowHref(rally).split("?")[1]), "rally"))).toBe(`/nominate/rally?${qs}`);
  });

  it("survives Start over with back and auth; never enters the picker's patch", () => {
    const state = parse(`${pair}&step=done&back=%2Fx&ret=history&auth=email`);
    expect(restartHref(state)).toBe("/nominate?back=%2Fx&ret=history&auth=email");
    const patch = pickerPatch(state);
    expect(Object.keys(patch)).not.toContain("ret");
    expect(Object.values(patch)).not.toContain("history");
  });

  it("is passed through with back, never alone and never over an href's own back", () => {
    expect(withPassThrough(`/nominate/comment?${pair}`, { back: "/b", ret: "reload", auth: null })).toBe(
      `/nominate/comment?${pair}&back=%2Fb&ret=reload`,
    );
    expect(withPassThrough("/nominate/comment?back=%2Fa", { back: "/b", ret: "reload", auth: null })).toBe("/nominate/comment?back=%2Fa");
    expect(withPassThrough(`/nominate/comment?${pair}`, { back: null, ret: "reload", auth: null })).toBe(`/nominate/comment?${pair}`);
    expect(withPassThrough(`/nominate/comment?${pair}`, { back: null, ret: "history", auth: "email" })).toBe(
      `/nominate/comment?${pair}&auth=email`,
    );
  });

  it("is set by a caller's returnMode, and survives the step after the vote", () => {
    const base = { entry: "quick" as const, podcast: "jre", guest: "naval", returnTo: "/p" };
    expect(nominateFlowHref({ ...base, returnMode: "reload" })).toBe(`/nominate/comment?entry=quick&${pair}&door=1&back=%2Fp&ret=reload`);
    expect(nominateFlowHref(base)).toBe(`/nominate/comment?entry=quick&${pair}&door=1&back=%2Fp`);
    expect(nominateFlowHref({ ...base, returnMode: "history", pledgeOffer: true })).toBe(`/nominate/pledge?entry=quick&${pair}&back=%2Fp&ret=history`);
    expect(nominateFlowHref({ ...base, returnMode: "reload", pledgeOffer: false })).toBe(
      `/nominate/comment?entry=quick&${pair}&door=1&back=%2Fp&ret=reload`,
    );
    // Without a return path there is nothing to return to.
    expect(nominateFlowHref({ ...base, returnTo: null, returnMode: "reload" })).toBe(`/nominate/comment?entry=quick&${pair}&door=1`);
  });

  it("never goes out on an exit", () => {
    const state = parse(`${pair}&back=%2Fpodcasts%2Fjre%3Ftab%3Dvotes&ret=history`);
    expect(exitHref(state, state.back!)).toBe("/podcasts/jre?tab=votes");
    const signedUp = parse(`${pair}&back=%2Fp&ret=reload&auth=email`);
    expect(exitHref(signedUp, signedUp.back!)).toBe("/p?auth=email");
    expect(exitHref(signedUp, "/")).toBe("/?auth=email");
  });
});

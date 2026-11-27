import type { PotData, PotStateId } from "./types";

/**
 * Seed data for the Pot prototype.
 *
 * The pairing is the real Saylor × JRE nomination (artwork + link + vote count
 * from prod, 2026-07-29). Backers are FICTIONAL — no real supporter is named
 * or given a dollar amount. St. Jude as "the show's chosen cause" is a
 * prototype premise: podcaster-selected beneficiaries don't exist in the
 * schema yet (see the design doc's flagged-for-real-build list).
 *
 * Four snapshots let the empty founding-pledge state and the $100K fantasy
 * state be compared side by side via ?state=.
 */

export const POT_STATE_IDS: PotStateId[] = ["empty", "early", "surging", "hundredk"];

export const potData: PotData = {
  pairing: {
    guestName: "Michael Saylor",
    guestImageUrl: "https://pbs.twimg.com/profile_images/1485632175932383235/8t0DGo6V.jpg",
    showName: "The Joe Rogan Experience",
    showHost: "Joe Rogan",
    showImageUrl:
      "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg",
    nominationHref: "/podcasts/the-joe-rogan-experience-684639a4/guests/michael-saylor-cedb7d",
    votesCount: 333,
  },
  beneficiary: {
    name: "St. Jude Children's Research Hospital",
    mission: "childhood cancer research and treatment",
    // Unsplash per the repo's mock-image convention; swapped for the org's
    // real every.org asset in the real build.
    imageUrl: "https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?w=640&q=80",
    chosenBy: "the show",
  },
  milestones: [
    {
      thresholdCents: 100_000,
      name: "Broadcast",
      unlock: "dLogos broadcasts the campaign. Its first megaphone.",
    },
    {
      thresholdCents: 1_000_000,
      name: "Delivered",
      unlock: "A written offer goes to the show's booking team within 7 days. Outcome posted.",
    },
    {
      thresholdCents: 5_000_000,
      name: "Redelivered",
      unlock: "We deliver again with the full campaign report.",
    },
    {
      thresholdCents: 10_000_000,
      name: "Undeniable",
      unlock: "Press push. At $100K the story writes itself.",
    },
  ],
  windowLabel: "Oct 27, 2026",
  guestBlurb:
    "Executive chairman of Strategy, the company that turned its balance sheet into the largest corporate bitcoin position on earth and kept buying through every drawdown.",
  podcastBlurb:
    "Part podcast, part cultural time capsule, The Joe Rogan Experience is the most listened to podcast in the world: three hours, no notes, no time limit.",
  caseProse: [
    "Saylor turned a software company into the largest corporate holder of bitcoin and has never once defended that thesis across a three-hour, adversarial, long-form conversation. Rogan's audience is exactly the room that should get to stress-test it.",
    "The timing writes itself: dozens of companies now copy the Strategy treasury playbook, mining's energy footprint is a live political fight, and the bitcoin-versus-dollar question sits square on Rogan's home turf. The pairing keeps trending on X and has never been booked.",
  ],
  activity: [
    { id: "a1", actor: "Corin Vale", initials: "CV", action: "pledged $10,000", kind: "pledged", when: "2d ago" },
    { id: "a2", actor: "June Park", initials: "JP", action: "voted for Michael Saylor", kind: "voted", when: "3d ago" },
    { id: "a3", actor: "Riva Chen", initials: "RC", action: "pledged $5,000", kind: "pledged", when: "5d ago" },
    { id: "a4", actor: "Sam Okafor", initials: "SO", action: "voted for Michael Saylor", kind: "voted", when: "6d ago" },
    { id: "a5", actor: "Nadia Osei", initials: "NO", action: "pledged $1,500", kind: "pledged", when: "1w ago" },
    { id: "a6", actor: "Theo Lindqvist", initials: "TL", action: "boosted Michael Saylor", kind: "boosted", when: "1w ago" },
    { id: "a7", actor: "Grace Mutai", initials: "GM", action: "voted for Michael Saylor", kind: "voted", when: "2w ago" },
  ],
  voices: [
    {
      id: "v1",
      name: "Marta Kowalski",
      initials: "MK",
      when: "2d ago",
      text: "Three hours, no clips, no PR filter. Either the thesis survives that or it doesn't. That's exactly why this needs to happen.",
    },
    {
      id: "v2",
      name: "Sam Okafor",
      initials: "SO",
      when: "4d ago",
      text: "Voted and pledged. Money where my mouth is: released to St. Jude if it happens, nothing if it doesn't. Easiest yes ever.",
    },
    {
      id: "v3",
      name: "June Park",
      initials: "JP",
      when: "1w ago",
      text: "I want to hear Rogan push back on the energy stuff for a full hour. Nobody's done that properly.",
    },
  ],
  recentSupporters: [
    { id: "s1", name: "al", initials: "AL", when: "19h ago", kind: "voted" },
    { id: "s2", name: "Alex Rivera", initials: "AR", when: "1d ago", kind: "voted", comment: "This is the long-form conversation the whole treasury debate is missing." },
    { id: "s3", name: "Corin Vale", initials: "CV", when: "2d ago", kind: "pledged", amountCents: 1_000_000 },
    { id: "s4", name: "Alan Doyle", initials: "AD", when: "3d ago", kind: "voted" },
    { id: "s5", name: "Theo Lindqvist", initials: "TL", when: "3d ago", kind: "boosted", amountCents: 5_000 },
    { id: "s6", name: "Anon", initials: "A", when: "4d ago", kind: "voted" },
    { id: "s7", name: "Riva Chen", initials: "RC", when: "5d ago", kind: "pledged", amountCents: 500_000 },
    { id: "s8", name: "Grace Mutai", initials: "GM", when: "5d ago", kind: "boosted", amountCents: 2_500 },
    { id: "s9", name: "Maya Lindgren", initials: "ML", when: "6d ago", kind: "voted", comment: "Saylor on JRE is years overdue. Make it happen." },
    { id: "s10", name: "Owen Sato", initials: "OS", when: "1w ago", kind: "voted" },
  ],
  topics: [
    { id: "t1", text: "Is the corporate bitcoin-treasury playbook survivable in a 70% drawdown?", upvotes: 41 },
    { id: "t2", text: "Bitcoin mining and the grid: burden, or buyer of last resort?", upvotes: 33 },
    { id: "t3", text: "What breaks first: the dollar's reserve status or bitcoin's volatility?", upvotes: 27 },
    { id: "t4", text: "Steelman the case AGAINST holding bitcoin for a century.", upvotes: 19 },
    { id: "t5", text: "What did the 2022 cycle teach Strategy that the whitepaper couldn't?", upvotes: 12 },
  ],
  snapshots: {
    empty: {
      stateId: "empty",
      totalCents: 0,
      backers: [],
      updates: [],
    },
    early: {
      stateId: "early",
      totalCents: 124_000,
      backers: [
        { id: "b1", name: "Riva Chen", handle: "@rivamakes", amountCents: 50_000, pledgedAt: "2026-07-18", isFounder: true },
        { id: "b2", name: "Dele Adeyemi", handle: "@deleconomics", amountCents: 25_000, pledgedAt: "2026-07-19" },
        { id: "b3", name: "Anonymous activist", amountCents: 20_000, pledgedAt: "2026-07-20", isAnonymous: true },
        { id: "b4", name: "Marta Kowalski", handle: "@martareads", amountCents: 10_000, pledgedAt: "2026-07-21" },
        { id: "b5", name: "Sam Okafor", handle: "@samokafor", amountCents: 7_500, pledgedAt: "2026-07-22" },
        { id: "b6", name: "June Park", handle: "@junepark", amountCents: 5_000, pledgedAt: "2026-07-23" },
        { id: "b7", name: "Theo Lindqvist", amountCents: 2_500, pledgedAt: "2026-07-24" },
        { id: "b8", name: "Priya Raman", handle: "@priyaraman", amountCents: 2_500, pledgedAt: "2026-07-25" },
        { id: "b9", name: "Anonymous activist", amountCents: 1_500, pledgedAt: "2026-07-26", isAnonymous: true },
      ],
      updates: [
        {
          id: "u0",
          kind: "news",
          dateLabel: "Jul 16",
          title: "Campaign crossed 300 votes. 38 topics submitted",
        },
        {
          id: "u1",
          kind: "opened",
          dateLabel: "Jul 18",
          title: "Founding pledge: $500 from @rivamakes",
          detail: "The ledger starts here.",
        },
        {
          id: "u2",
          kind: "broadcast",
          dateLabel: "Jul 20",
          title: "Crossed $1,000. Broadcast from dLogos",
          detail: "Milestone card posted on X. 9 backers and climbing.",
        },
      ],
    },
    surging: {
      stateId: "surging",
      totalCents: 2_715_000,
      backers: [
        { id: "b1", name: "Corin Vale", handle: "@corinvale", amountCents: 1_000_000, pledgedAt: "2026-07-16" },
        { id: "b2", name: "Riva Chen", handle: "@rivamakes", amountCents: 500_000, pledgedAt: "2026-07-12", isFounder: true },
        { id: "b3", name: "Anonymous activist", amountCents: 350_000, pledgedAt: "2026-07-17", isAnonymous: true },
        { id: "b4", name: "Dele Adeyemi", handle: "@deleconomics", amountCents: 250_000, pledgedAt: "2026-07-14" },
        { id: "b5", name: "Nadia Osei", handle: "@nadiaosei", amountCents: 150_000, pledgedAt: "2026-07-18" },
        { id: "b6", name: "Marta Kowalski", handle: "@martareads", amountCents: 100_000, pledgedAt: "2026-07-15" },
        { id: "b7", name: "Sam Okafor", handle: "@samokafor", amountCents: 100_000, pledgedAt: "2026-07-19" },
        { id: "b8", name: "June Park", handle: "@junepark", amountCents: 75_000, pledgedAt: "2026-07-20" },
        { id: "b9", name: "Theo Lindqvist", amountCents: 50_000, pledgedAt: "2026-07-21" },
        { id: "b10", name: "Priya Raman", handle: "@priyaraman", amountCents: 40_000, pledgedAt: "2026-07-21" },
        { id: "b11", name: "Anonymous activist", amountCents: 35_000, pledgedAt: "2026-07-22", isAnonymous: true },
        { id: "b12", name: "Lior Ben-David", handle: "@liorbd", amountCents: 25_000, pledgedAt: "2026-07-23" },
        { id: "b13", name: "Grace Mutai", handle: "@gracemutai", amountCents: 15_000, pledgedAt: "2026-07-24" },
        { id: "b14", name: "Owen Sato", amountCents: 12_500, pledgedAt: "2026-07-25" },
        { id: "b15", name: "Anonymous activist", amountCents: 12_000, pledgedAt: "2026-07-26", isAnonymous: true },
      ],
      updates: [
        {
          id: "u0",
          kind: "news",
          dateLabel: "Jul 11",
          title: "Nomination featured on the dLogos homepage",
        },
        {
          id: "u1",
          kind: "opened",
          dateLabel: "Jul 12",
          title: "Founding pledge: $5,000 from @rivamakes",
          detail: "The ledger starts here.",
        },
        {
          id: "u2",
          kind: "broadcast",
          dateLabel: "Jul 13",
          title: "Crossed $1,000. Broadcast from dLogos",
          detail: "Milestone card posted on X.",
        },
        {
          id: "u3",
          kind: "delivered",
          dateLabel: "Jul 17",
          title: "Crossed $10,000. Offer delivered to the show",
          detail:
            "Written offer sent to the show's booking team, Jul 17: book the guest, St. Jude receives the pledges.",
        },
        {
          id: "u4",
          kind: "response",
          dateLabel: "Jul 24",
          title: "Awaiting response. 7 days since delivery",
          detail: "Whatever happens gets posted here. Including silence.",
          pending: true,
        },
      ],
    },
    hundredk: {
      stateId: "hundredk",
      totalCents: 10_450_000,
      backers: [
        { id: "b1", name: "The Joe Rogan Experience", amountCents: 2_500_000, pledgedAt: "2026-06-28", role: "host" },
        { id: "b2", name: "Anonymous activist", amountCents: 2_000_000, pledgedAt: "2026-07-02", isAnonymous: true },
        { id: "b3", name: "Nadia Osei", handle: "@nadiaosei", amountCents: 1_500_000, pledgedAt: "2026-07-05" },
        { id: "b4", name: "Riva Chen", handle: "@rivamakes", amountCents: 1_000_000, pledgedAt: "2026-06-25", isFounder: true },
        { id: "b5", name: "Dele Adeyemi", handle: "@deleconomics", amountCents: 750_000, pledgedAt: "2026-07-01" },
        { id: "b6", name: "Lior Ben-David", handle: "@liorbd", amountCents: 500_000, pledgedAt: "2026-07-08" },
        { id: "b7", name: "Anonymous activist", amountCents: 500_000, pledgedAt: "2026-07-10", isAnonymous: true },
        { id: "b8", name: "Marta Kowalski", handle: "@martareads", amountCents: 350_000, pledgedAt: "2026-07-06" },
        { id: "b9", name: "Sam Okafor", handle: "@samokafor", amountCents: 300_000, pledgedAt: "2026-07-09" },
        { id: "b10", name: "Grace Mutai", handle: "@gracemutai", amountCents: 250_000, pledgedAt: "2026-07-11" },
        { id: "b11", name: "June Park", handle: "@junepark", amountCents: 200_000, pledgedAt: "2026-07-12" },
        { id: "b12", name: "Owen Sato", amountCents: 150_000, pledgedAt: "2026-07-13" },
        { id: "b13", name: "Theo Lindqvist", amountCents: 125_000, pledgedAt: "2026-07-14" },
        { id: "b14", name: "Priya Raman", handle: "@priyaraman", amountCents: 100_000, pledgedAt: "2026-07-15" },
        { id: "b15", name: "Anonymous activist", amountCents: 75_000, pledgedAt: "2026-07-16", isAnonymous: true },
        { id: "b16", name: "Felix Andersen", handle: "@felixandersen", amountCents: 50_000, pledgedAt: "2026-07-18" },
        { id: "b17", name: "Ana Duarte", handle: "@anaduarte", amountCents: 50_000, pledgedAt: "2026-07-19" },
        { id: "b18", name: "Kofi Mensah", amountCents: 25_000, pledgedAt: "2026-07-20" },
        { id: "b19", name: "Yuki Tanaka", handle: "@yukitanaka", amountCents: 15_000, pledgedAt: "2026-07-22" },
        { id: "b20", name: "Anonymous activist", amountCents: 10_000, pledgedAt: "2026-07-24", isAnonymous: true },
      ],
      updates: [
        {
          id: "u1",
          kind: "opened",
          dateLabel: "Jun 25",
          title: "Founding pledge: $10,000 from @rivamakes",
          detail: "The ledger starts here.",
        },
        {
          id: "u2",
          kind: "broadcast",
          dateLabel: "Jun 26",
          title: "Crossed $1,000. Broadcast from dLogos",
        },
        {
          id: "u3",
          kind: "delivered",
          dateLabel: "Jun 30",
          title: "Crossed $10,000. Offer delivered to the show",
          detail: "Written offer sent to the show's booking team, Jun 30.",
        },
        {
          id: "u4",
          kind: "response",
          dateLabel: "Jul 8",
          title: "Show's team acknowledged receipt",
          detail: "“We've passed it along.” Logged verbatim, Jul 8.",
        },
        {
          id: "u4b",
          kind: "milestone",
          dateLabel: "Jul 10",
          title: "The show pledged $25,000",
          detail: "A host pledge from The Joe Rogan Experience. The strongest signal a booking can get.",
        },
        {
          id: "u5",
          kind: "delivered",
          dateLabel: "Jul 12",
          title: "Crossed $50,000. Redelivered with the campaign report",
          detail: "333 votes, 41 topics, 20 champions. Full report attached to the offer.",
        },
        {
          id: "u6",
          kind: "milestone",
          dateLabel: "Jul 21",
          title: "Crossed $100,000",
          detail: "Press push under way. The story writes itself now. Response pending.",
          pending: true,
        },
      ],
    },
  },
};

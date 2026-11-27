import type { TopicData } from "./types";

// Helper: minutes-ago → ISO so the V3ActivityFeed shows "Xm ago" labels.
function minutesAgo(min: number): string {
  return new Date(Date.now() - min * 60 * 1000).toISOString();
}

// One canonical topic for the inner page (`/prototypes/zeitgeist-topics/agi-alignment`).
// Real photos + real podcast cover URLs sourced from the dev API and Wikipedia
// so the prototype reads like the real thing without DB fixtures.
export const topicData: TopicData = {
  id: "agi-alignment",
  question: "Can we align AGI before we even understand what it is?",
  summary:
    "Labs are scaling toward systems they can't yet predict, let alone steer. The alignment debate is no longer hypothetical — it's the policy fight of the decade.",
  tags: ["AI", "Alignment", "Policy"],
  conversationsCountThisWeek: 1247,
  totalFanSignalCount: 18_432,
  // These are summed from nominatedSpeakers / votedPodcasts below; we keep
  // them as flat numbers so the hero doesn't recompute on every render and
  // we can tune the displayed scale independently from the list lengths.
  speakersRequestedCount: 27_080, // sum of nominatedSpeakers votes
  podcastsRequestedCount: 15_409, // sum of votedPodcasts votes
  surfacedAt: "2026-04-12",

  // Speakers already discussing this on recorded podcasts. Image URLs come
  // straight from `reserved_profiles.image_url` in our dev Supabase so they
  // stay in sync with the real speaker records.
  speakersInConvo: [
    {
      id: "ylecun",
      name: "Yann LeCun",
      handle: "@ylecun",
      image:
        "https://pbs.twimg.com/profile_images/1483577865056702469/rWA-3_T7.jpg",
      tagline: "Chief AI Scientist, Meta · open weights are the safety net",
      recentMentionsCount: 14,
      lastPodcastName: "Dwarkesh Podcast",
      lastSeenLabel: "2d ago",
    },
    {
      id: "damodei",
      name: "Dario Amodei",
      handle: "@darioamodei",
      // DB row has a rotated pbs.twimg.com URL that returns 404; Wikipedia
      // serves the same portrait with a stable URL.
      image:
        "https://upload.wikimedia.org/wikipedia/commons/e/e4/Dario_Amodei_at_TechCrunch_Disrupt_2023_01_%28cropped%29.jpg",
      tagline: "CEO, Anthropic · closed deployment first",
      recentMentionsCount: 11,
      lastPodcastName: "Modern Wisdom",
      lastSeenLabel: "5d ago",
    },
    {
      id: "tegmark",
      name: "Max Tegmark",
      handle: "@tegmark",
      image:
        "https://pbs.twimg.com/profile_images/471772020963700736/bYpXSErt.jpeg",
      tagline: "MIT · Future of Life Institute",
      recentMentionsCount: 8,
      lastPodcastName: "Lex Fridman Podcast",
      lastSeenLabel: "1w ago",
    },
    {
      id: "drfeifei",
      name: "Fei-Fei Li",
      handle: "@drfeifei",
      image:
        "https://pbs.twimg.com/profile_images/841385099799085056/R1iX4QGX.jpg",
      tagline: "Stanford HAI co-director · human-centered AI",
      recentMentionsCount: 6,
      lastPodcastName: "Conversations With Coleman",
      lastSeenLabel: "1w ago",
    },
  ],

  // Real podcasts pulled from the dev API. Same IDs as the debate prototype
  // so deep-linking to /podcasts/<slug> works on develop.
  podcastsInConvo: [
    {
      id: "23bc333e-295a-48d9-b873-0e3d5e882f95",
      slug: "the-joe-rogan-experience-684639a4",
      name: "The Joe Rogan Experience",
      host: "Joe Rogan",
      image:
        "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      recentEpisodeTitle: "Yann LeCun on open-source AI safety",
      lastEpisodeLabel: "3d ago",
      episodesOnTopicCount: 4,
    },
    {
      id: "566c00ab-3814-4815-825e-7efee5b482a4",
      slug: "dwarkesh-podcast-9e1ec162",
      name: "Dwarkesh Podcast",
      host: "Dwarkesh Patel",
      image:
        "https://substackcdn.com/feed/podcast/69345/db6ef1755a45c6e0e7a478f6dbe68984.jpg",
      recentEpisodeTitle: "Dario Amodei on Anthropic's safety stack",
      lastEpisodeLabel: "1w ago",
      episodesOnTopicCount: 7,
    },
    {
      id: "67a61ea5-6d39-4e4f-9ec5-546f257c43e9",
      slug: "modern-wisdom-87ba05d4",
      name: "Modern Wisdom",
      host: "Chris Williamson",
      image:
        "https://megaphone.imgix.net/podcasts/a62f84c0-f8b6-11ed-a4fc-fb9e7841d45b/image/76ed638554a4be965517200d1cd5f30d.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      recentEpisodeTitle: "AGI timelines — who's right?",
      lastEpisodeLabel: "5d ago",
      episodesOnTopicCount: 3,
    },
    {
      id: "b2c78225-d3a0-4a48-a09f-9cdcbafc92e6",
      slug: "conversations-with-coleman-72c8a50f",
      name: "Conversations With Coleman",
      host: "Coleman Hughes",
      image:
        "https://megaphone.imgix.net/podcasts/49edd922-2f60-11f0-ad0f-8faaf128c737/image/8905265b454f995dfcb4f99015f09e24.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      recentEpisodeTitle: "Fei-Fei Li on human-centered AI",
      lastEpisodeLabel: "2w ago",
      episodesOnTopicCount: 2,
    },
  ],

  // Fans want to hear these speakers weigh in (sorted by votesCount desc).
  nominatedSpeakers: [
    {
      id: "sama",
      name: "Sam Altman",
      handle: "@sama",
      image:
        "https://pbs.twimg.com/profile_images/1904933748015255552/k43GMz63.jpg",
      tagline: "CEO, OpenAI",
      votesCount: 8472,
      recentNominationLabel: "12m ago",
    },
    {
      id: "demishassabis",
      name: "Demis Hassabis",
      handle: "@demishassabis",
      image:
        "https://pbs.twimg.com/profile_images/1963993428200415232/4uxhiMYX.jpg",
      tagline: "CEO, Google DeepMind",
      votesCount: 6233,
      recentNominationLabel: "1h ago",
    },
    {
      id: "harari_yuval",
      name: "Yuval Noah Harari",
      handle: "@harari_yuval",
      image:
        "https://pbs.twimg.com/profile_images/1034789978444886017/9GqAdkNk.jpg",
      tagline: "Historian, Sapiens / Homo Deus",
      votesCount: 4198,
      recentNominationLabel: "2h ago",
    },
    {
      id: "ilyasut",
      name: "Ilya Sutskever",
      handle: "@ilyasut",
      image:
        "https://pbs.twimg.com/profile_images/1961115716889030656/We74zmE-.jpg",
      tagline: "Co-founder, SSI",
      votesCount: 3417,
      recentNominationLabel: "4h ago",
    },
    {
      id: "geoffreyhinton",
      name: "Geoffrey Hinton",
      handle: "@geoffreyhinton",
      image:
        "https://upload.wikimedia.org/wikipedia/commons/thumb/d/d0/Geoffrey_Hinton_at_UBC_2013.jpg/640px-Geoffrey_Hinton_at_UBC_2013.jpg",
      tagline: "Turing Award · ex-Google Brain",
      votesCount: 2904,
      recentNominationLabel: "6h ago",
    },
    {
      id: "ruchowdh",
      name: "Rumman Chowdhury",
      handle: "@ruchowdh",
      image:
        "https://pbs.twimg.com/profile_images/1701057411226177536/CGZ2YQk2_400x400.jpg",
      tagline: "Founder, Humane Intelligence",
      votesCount: 1856,
      recentNominationLabel: "1d ago",
    },
  ],

  // Fans want these podcasts to cover the topic next.
  // Real podcasts pulled from the develop Supabase: same IDs, slugs, and
  // image_url as the live records so /podcasts/<slug> deep-links work.
  votedPodcasts: [
    {
      id: "fbfc3810-5e79-4ba8-a0da-852faff25c83",
      slug: "lex-fridman-podcast-59df6319",
      name: "Lex Fridman Podcast",
      host: "Lex Fridman",
      image:
        "https://lexfridman.com/wordpress/wp-content/uploads/powerpress/artwork_3000-230.png",
      votesCount: 5642,
      recentVoteLabel: "just now",
    },
    {
      id: "28d9e87e-1e18-40cc-9822-59aac4e90f59",
      slug: "huberman-lab-94fc914a",
      name: "Huberman Lab",
      host: "Andrew Huberman",
      image:
        "https://megaphone.imgix.net/podcasts/042e6144-725e-11ec-a75d-c38f702aecad/image/ee4f0b7b466ca35620792970d9bce2d2.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votesCount: 3812,
      recentVoteLabel: "8m ago",
    },
    {
      id: "12df8153-12ea-4020-870d-090803db6696",
      slug: "making-sense-with-sam-harris-a7a28649",
      name: "Making Sense with Sam Harris",
      host: "Sam Harris",
      image:
        "https://static.libsyn.com/p/assets/0/9/7/e/097e1e1107a7009a/MAKING_SENSE_MASTER.png",
      votesCount: 2473,
      recentVoteLabel: "26m ago",
    },
    {
      id: "24cb6a0b-2889-4ea0-8944-59666ce83408",
      slug: "the-ezra-klein-show-fb515a13",
      name: "The Ezra Klein Show",
      host: "Ezra Klein",
      image:
        "https://image.simplecastcdn.com/images/52528093-7778-44d3-b188-e2a3c58e2a2b/05b8e014-5152-4854-8fcb-c4a9d3da2114/3000x3000/nyt-ezraklein-albumartwork-3000px-2.jpg?aid=rss_feed",
      votesCount: 1928,
      recentVoteLabel: "1h ago",
    },
    {
      id: "3a7195fc-074a-4779-ad4b-a1f1b5886c5d",
      slug: "all-in-podcast-b5acb171",
      name: "All-In Podcast",
      host: "Chamath, Sacks, Friedberg & Calacanis",
      image:
        "https://d3t3ozftmdmh3i.cloudfront.net/production/podcast_uploaded/13471131/13471131-1620684255873-c7101a733c8c9.jpg",
      votesCount: 1554,
      recentVoteLabel: "2h ago",
    },
  ],

  // Recent fans who have nominated / voted / commented on this topic.
  // Randomuser.me CDN URLs — browser-cached. Three are anonymous.
  recentFans: [
    { id: "f1", name: "Jordan Moss", handle: "@jordan_moss", initials: "JM", avatar: "https://randomuser.me/api/portraits/men/32.jpg" },
    { id: "f2", name: "Aisha Khan", handle: "@aishakhan", initials: "AK", avatar: "https://randomuser.me/api/portraits/women/44.jpg" },
    { id: "f3", name: "Anonymous", initials: "?", anonymous: true },
    { id: "f4", name: "Raul Sandoval", handle: "@rsando", initials: "RS", avatar: "https://randomuser.me/api/portraits/men/15.jpg" },
    { id: "f5", name: "Maya Patel", handle: "@mayap", initials: "MP", avatar: "https://randomuser.me/api/portraits/women/22.jpg" },
    { id: "f6", name: "Anonymous", initials: "?", anonymous: true },
    { id: "f7", name: "Eva Volkov", handle: "@eva_v", initials: "EV", avatar: "https://randomuser.me/api/portraits/women/68.jpg" },
    { id: "f8", name: "Theo Reyes", handle: "@theor", initials: "TR", avatar: "https://randomuser.me/api/portraits/men/41.jpg" },
  ],

  activity: [
    { id: "a1", type: "nomination", actorName: "Jordan Moss", actorHandle: "@jordan_moss", actorAvatar: "https://randomuser.me/api/portraits/men/32.jpg", target: "Sam Altman", detail: "to weigh in on AGI alignment", whenLabel: minutesAgo(0) },
    { id: "a2", type: "vote", actorName: "Aisha Khan", actorHandle: "@aishakhan", actorAvatar: "https://randomuser.me/api/portraits/women/44.jpg", target: "Lex Fridman Podcast", detail: "for the next topic episode", whenLabel: minutesAgo(2) },
    { id: "a3", type: "episode_drop", actorName: "Dwarkesh Podcast", target: "Yann LeCun ep", detail: "Dropped a new ep that hits this topic", whenLabel: minutesAgo(6) },
    { id: "a4", type: "comment", actorName: "Raul Sandoval", actorHandle: "@rsando", actorAvatar: "https://randomuser.me/api/portraits/men/15.jpg", target: "the topic thread", detail: "Posted a sharp take in the topic thread", whenLabel: minutesAgo(11) },
    { id: "a5", type: "nomination", actorName: "Eva Volkov", actorHandle: "@eva_v", actorAvatar: "https://randomuser.me/api/portraits/women/68.jpg", target: "Demis Hassabis", detail: "to take the closed-deployment side", whenLabel: minutesAgo(18) },
    { id: "a6", type: "vote", actorName: "Theo Reyes", actorHandle: "@theor", actorAvatar: "https://randomuser.me/api/portraits/men/41.jpg", target: "Huberman Lab", detail: "Voted for Huberman to cover this", whenLabel: minutesAgo(23) },
    { id: "a7", type: "share", actorName: "Maya Patel", actorHandle: "@mayap", actorAvatar: "https://randomuser.me/api/portraits/women/22.jpg", target: "the topic", detail: "Shared the topic with their followers", whenLabel: minutesAgo(31) },
  ],

  faq: [
    {
      q: "How do these speakers + podcasts get on this page?",
      a: "Speakers who've recently covered this topic on a recorded episode show up under 'In the conversation'. Fans pull additional names + shows in by nominating speakers or voting for podcasts on the topic.",
    },
    {
      q: "What happens when a podcast picks up the topic?",
      a: "Once a podcast confirms an episode on this topic, voters who backed that podcast get first access to the episode and an alert when it drops. The topic page surfaces the new ep in 'In the conversation'.",
    },
    {
      q: "Can I add a speaker who isn't here?",
      a: "Yes — hit Nominate at the top of the speakers list and either pick a profile or paste an X handle. The system creates a profile placeholder and the nomination opens for fan votes immediately.",
    },
  ],

  // Mock outlets so the topic feels grounded in actual reporting. When the
  // live data model lands, this will be populated by the topic-generation
  // pipeline (each generated topic already returns a sourceUrl + outlet).
  sources: [
    {
      id: "src-ap",
      outlet: "Associated Press",
      outletShort: "AP",
      headline: "Frontier labs press the Hill on a federal AI safety framework",
      snippet:
        "Anthropic, OpenAI and Google DeepMind jointly briefed senators on staged-deployment commitments — but split on whether weights should be public.",
      url: "https://apnews.com",
      publishedLabel: "3h ago",
    },
    {
      id: "src-reuters",
      outlet: "Reuters",
      outletShort: "Reuters",
      headline: "EU AI Office signals 'systemic risk' thresholds will tighten in Q3",
      snippet:
        "Brussels regulators are weighing tighter compute-based thresholds, citing this year's surge in unsupervised long-horizon agents.",
      url: "https://reuters.com",
      publishedLabel: "8h ago",
    },
    {
      id: "src-nyt",
      outlet: "The New York Times",
      outletShort: "NYT",
      headline: "Inside the standoff between open-weights advocates and the safety camp",
      snippet:
        "LeCun and Hinton — both Turing laureates — are now publicly on opposite sides of a debate the field once treated as theoretical.",
      url: "https://nytimes.com",
      publishedLabel: "1d ago",
    },
    {
      id: "src-bloomberg",
      outlet: "Bloomberg",
      outletShort: "Bloomberg",
      headline: "AI insurance market doubles as alignment incidents pile up",
      snippet:
        "Underwriters are pricing 'unaligned behaviour' as a named peril for the first time, with premiums up 4x year over year.",
      url: "https://bloomberg.com",
      publishedLabel: "1d ago",
    },
    {
      id: "src-wapo",
      outlet: "The Washington Post",
      outletShort: "WaPo",
      headline: "Senate AI working group splits 5-4 on a federal pre-release review",
      snippet:
        "The proposal would require labs above a defined compute threshold to submit safety cases to a federal reviewer before any major model release.",
      url: "https://washingtonpost.com",
      publishedLabel: "2d ago",
    },
    {
      id: "src-economist",
      outlet: "The Economist",
      outletShort: "Economist",
      headline: "The alignment-tax debate is now a policy fight",
      snippet:
        "What was once a research argument over RLHF overhead has become a Beltway argument about who pays for slower deployment.",
      url: "https://economist.com",
      publishedLabel: "3d ago",
    },
  ],
};

// Second canonical topic (`/prototypes/zeitgeist-topics/who-killed-btc`).
// Real BTC-industry photos + verified-real podcast records (ids/slugs/images
// verbatim from the dev API, same as the debate prototype). Adds the two
// optional sections — a Saylor → JRE featured campaign and tiered sponsors.
export const btcTopicData: TopicData = {
  id: "who-killed-btc",
  question: "Who killed BTC?",
  summary:
    "The “Bitcoin is dead” obituary gets written every cycle — but this time the suspects are inside the house. Regulators, the ETF-and-corporate-treasury capture, the quantum scare, the energy backlash, or the memecoin crowd that hollowed out the ethos. So who actually did it?",
  tags: ["Bitcoin", "Crypto", "Macro"],
  conversationsCountThisWeek: 980,
  totalFanSignalCount: 14_200,
  speakersRequestedCount: 23_050, // sum of nominatedSpeakers votes
  podcastsRequestedCount: 11_810, // sum of votedPodcasts votes
  surfacedAt: "2026-05-30",

  // Real BTC figures already on the record about Bitcoin's "death" narrative.
  speakersInConvo: [
    {
      id: "saylor",
      name: "Michael Saylor",
      handle: "@saylor",
      image: "/faces/michael_saylor.png",
      tagline: "Exec Chairman, Strategy · there is no second best",
      recentMentionsCount: 19,
      lastPodcastName: "The Pomp Podcast",
      lastSeenLabel: "2d ago",
    },
    {
      id: "apompliano",
      name: "Anthony Pompliano",
      handle: "@APompliano",
      image: "https://unavatar.io/x/APompliano?fallback=false",
      tagline: "Investor · host, The Pomp Podcast",
      recentMentionsCount: 12,
      lastPodcastName: "The Pomp Podcast",
      lastSeenLabel: "4d ago",
    },
    {
      id: "petermccormack",
      name: "Peter McCormack",
      handle: "@PeterMcCormack",
      image: "https://unavatar.io/x/PeterMcCormack?fallback=false",
      tagline: "Host, What Bitcoin Did · Real Bedford FC",
      recentMentionsCount: 9,
      lastPodcastName: "What Bitcoin Did",
      lastSeenLabel: "5d ago",
    },
    {
      id: "lynalden",
      name: "Lyn Alden",
      handle: "@LynAldenContact",
      image: "https://unavatar.io/x/LynAldenContact?fallback=false",
      tagline: "Macro · sound-money analyst",
      recentMentionsCount: 7,
      lastPodcastName: "What Bitcoin Did",
      lastSeenLabel: "1w ago",
    },
    {
      id: "peterschiff",
      name: "Peter Schiff",
      handle: "@PeterSchiff",
      image: "/faces/peter_schiff.jpg",
      tagline: "Euro Pacific · BTC's loudest bear",
      recentMentionsCount: 6,
      lastPodcastName: "The Joe Rogan Experience",
      lastSeenLabel: "1w ago",
    },
  ],

  // Real podcasts covering BTC. Same ids/slugs/image_url as the live records
  // so /podcasts/<slug> deep-links resolve on develop.
  podcastsInConvo: [
    {
      id: "985ad0c0-e064-484e-a355-7d99d19f0294",
      slug: "what-bitcoin-did-0900af40",
      name: "What Bitcoin Did",
      host: "Peter McCormack",
      image:
        "https://feeds.fountain.fm/UZSKQcrOnhqYS1JopxGg/files/COVER_ART---DEFAULT---0a1f1653-8859-4ba3-8eb9-93d728c8ade0.jpg",
      recentEpisodeTitle: "Is Bitcoin still Bitcoin after the ETFs?",
      lastEpisodeLabel: "3d ago",
      episodesOnTopicCount: 6,
    },
    {
      id: "e51cafa3-0682-4c5f-8582-2f710326347f",
      slug: "the-pomp-podcast-47bf1aab",
      name: "The Pomp Podcast",
      host: "Anthony Pompliano",
      image:
        "https://d3t3ozftmdmh3i.cloudfront.net/staging/podcast_uploaded_nologo/30185540/df06e0231a737cfe.jpeg",
      recentEpisodeTitle: "Saylor: the institutions can't kill Bitcoin",
      lastEpisodeLabel: "6d ago",
      episodesOnTopicCount: 5,
    },
    {
      id: "23bc333e-295a-48d9-b873-0e3d5e882f95",
      slug: "the-joe-rogan-experience-684639a4",
      name: "The Joe Rogan Experience",
      host: "Joe Rogan",
      image:
        "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      recentEpisodeTitle: "Schiff vs. the Bitcoiners, round nine",
      lastEpisodeLabel: "1w ago",
      episodesOnTopicCount: 3,
    },
  ],

  // Fans want to hear these voices settle it (sorted by votesCount desc).
  nominatedSpeakers: [
    {
      id: "saylor",
      name: "Michael Saylor",
      handle: "@saylor",
      image: "/faces/michael_saylor.png",
      tagline: "Exec Chairman, Strategy",
      votesCount: 9120,
      recentNominationLabel: "8m ago",
    },
    {
      id: "peterschiff",
      name: "Peter Schiff",
      handle: "@PeterSchiff",
      image: "/faces/peter_schiff.jpg",
      tagline: "Euro Pacific Capital",
      votesCount: 6740,
      recentNominationLabel: "1h ago",
    },
    {
      id: "lynalden",
      name: "Lyn Alden",
      handle: "@LynAldenContact",
      image: "https://unavatar.io/x/LynAldenContact?fallback=false",
      tagline: "Lyn Alden Investment Strategy",
      votesCount: 4310,
      recentNominationLabel: "3h ago",
    },
    {
      id: "jackmallers",
      name: "Jack Mallers",
      handle: "@jackmallers",
      image: "https://unavatar.io/x/jackmallers?fallback=false",
      tagline: "CEO, Strike",
      votesCount: 2880,
      recentNominationLabel: "5h ago",
    },
  ],

  // Fans want these shows to host the fight next.
  votedPodcasts: [
    {
      id: "fbfc3810-5e79-4ba8-a0da-852faff25c83",
      slug: "lex-fridman-podcast-59df6319",
      name: "Lex Fridman Podcast",
      host: "Lex Fridman",
      image:
        "https://lexfridman.com/wordpress/wp-content/uploads/powerpress/artwork_3000-230.png",
      votesCount: 5210,
      recentVoteLabel: "just now",
    },
    {
      id: "23bc333e-295a-48d9-b873-0e3d5e882f95",
      slug: "the-joe-rogan-experience-684639a4",
      name: "The Joe Rogan Experience",
      host: "Joe Rogan",
      image:
        "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votesCount: 4480,
      recentVoteLabel: "12m ago",
    },
    {
      id: "67a61ea5-6d39-4e4f-9ec5-546f257c43e9",
      slug: "modern-wisdom-87ba05d4",
      name: "Modern Wisdom",
      host: "Chris Williamson",
      image:
        "https://megaphone.imgix.net/podcasts/a62f84c0-f8b6-11ed-a4fc-fb9e7841d45b/image/76ed638554a4be965517200d1cd5f30d.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votesCount: 2120,
      recentVoteLabel: "1h ago",
    },
  ],

  recentFans: [
    { id: "f1", name: "Jordan Moss", handle: "@jordan_moss", initials: "JM", avatar: "https://randomuser.me/api/portraits/men/32.jpg" },
    { id: "f2", name: "Aisha Khan", handle: "@aishakhan", initials: "AK", avatar: "https://randomuser.me/api/portraits/women/44.jpg" },
    { id: "f3", name: "Anonymous", initials: "?", anonymous: true },
    { id: "f4", name: "Raul Sandoval", handle: "@rsando", initials: "RS", avatar: "https://randomuser.me/api/portraits/men/15.jpg" },
    { id: "f5", name: "Maya Patel", handle: "@mayap", initials: "MP", avatar: "https://randomuser.me/api/portraits/women/22.jpg" },
    { id: "f6", name: "Anonymous", initials: "?", anonymous: true },
    { id: "f7", name: "Eva Volkov", handle: "@eva_v", initials: "EV", avatar: "https://randomuser.me/api/portraits/women/68.jpg" },
    { id: "f8", name: "Theo Reyes", handle: "@theor", initials: "TR", avatar: "https://randomuser.me/api/portraits/men/41.jpg" },
  ],

  activity: [
    { id: "a1", type: "nomination", actorName: "Jordan Moss", actorHandle: "@jordan_moss", actorAvatar: "https://randomuser.me/api/portraits/men/32.jpg", target: "Michael Saylor", detail: "to defend Bitcoin on the biggest mic", whenLabel: minutesAgo(0) },
    { id: "a2", type: "vote", actorName: "Aisha Khan", actorHandle: "@aishakhan", actorAvatar: "https://randomuser.me/api/portraits/women/44.jpg", target: "Lex Fridman Podcast", detail: "to host the Saylor vs. Schiff round", whenLabel: minutesAgo(3) },
    { id: "a3", type: "episode_drop", actorName: "What Bitcoin Did", target: "ETF post-mortem ep", detail: "Dropped an ep on whether the ETFs killed the ethos", whenLabel: minutesAgo(7) },
    { id: "a4", type: "comment", actorName: "Raul Sandoval", actorHandle: "@rsando", actorAvatar: "https://randomuser.me/api/portraits/men/15.jpg", target: "the topic thread", detail: "Argued the real killer was self-custody apathy", whenLabel: minutesAgo(14) },
    { id: "a5", type: "nomination", actorName: "Eva Volkov", actorHandle: "@eva_v", actorAvatar: "https://randomuser.me/api/portraits/women/68.jpg", target: "Peter Schiff", detail: "to make the case that it was never alive", whenLabel: minutesAgo(22) },
    { id: "a6", type: "vote", actorName: "Theo Reyes", actorHandle: "@theor", actorAvatar: "https://randomuser.me/api/portraits/men/41.jpg", target: "The Joe Rogan Experience", detail: "Voted for Rogan to referee it", whenLabel: minutesAgo(29) },
    { id: "a7", type: "share", actorName: "Maya Patel", actorHandle: "@mayap", actorAvatar: "https://randomuser.me/api/portraits/women/22.jpg", target: "the topic", detail: "Shared “Who killed BTC?” with their followers", whenLabel: minutesAgo(38) },
  ],

  faq: [
    {
      q: "Is this topic anti-Bitcoin?",
      a: "No — it's a frame, not a verdict. “Who killed BTC?” is the provocation that gets the strongest voices on each side (Saylor, Pomp, Schiff, Lyn Alden) to actually show up and argue it out on the record.",
    },
    {
      q: "How do these speakers + podcasts get on this page?",
      a: "Anyone who's recently covered the topic on a recorded episode shows up under “In the conversation”. Fans pull additional names + shows in by nominating speakers or voting for podcasts on the topic.",
    },
    {
      q: "Can I add a voice who isn't here?",
      a: "Yes — hit Nominate at the top of the speakers list and either pick a profile or paste an X handle. The nomination opens for fan votes immediately.",
    },
  ],

  sources: [
    {
      id: "src-bloomberg-btc",
      outlet: "Bloomberg",
      outletShort: "Bloomberg",
      headline: "Spot-ETF flows now set Bitcoin's price more than the halving does",
      snippet:
        "Wall Street vehicles absorbed more coins this quarter than miners produced — concentrating supply in custodians the cypherpunks warned about.",
      url: "https://bloomberg.com",
      publishedLabel: "5h ago",
    },
    {
      id: "src-reuters-btc",
      outlet: "Reuters",
      outletShort: "Reuters",
      headline: "Corporate treasuries hold a record share of circulating Bitcoin",
      snippet:
        "A handful of public companies now sit on enough BTC to move the market — reviving the centralization debate the asset was built to escape.",
      url: "https://reuters.com",
      publishedLabel: "11h ago",
    },
    {
      id: "src-coindesk-btc",
      outlet: "CoinDesk",
      outletShort: "CoinDesk",
      headline: "On-chain fees collapse as everyday users drift to custodial apps",
      snippet:
        "Self-custody's share of active addresses is at a multi-year low, raising the question of whether convenience quietly killed the original pitch.",
      url: "https://coindesk.com",
      publishedLabel: "1d ago",
    },
    {
      id: "src-wsj-btc",
      outlet: "The Wall Street Journal",
      outletShort: "WSJ",
      headline: "“Quantum risk” language returns to Bitcoin's biggest disclosures",
      snippet:
        "Issuers are once again flagging a long-tail cryptography threat — fuel for the perennial obituary even as the network keeps producing blocks.",
      url: "https://wsj.com",
      publishedLabel: "2d ago",
    },
  ],

  featuredCampaign: {
    eyebrow: "Featured campaign",
    speakerName: "Michael Saylor",
    speakerImage: "/faces/michael_saylor.png",
    speakerInitials: "MS",
    podcastName: "The Joe Rogan Experience",
    podcastImage:
      "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
    podcastInitials: "JRE",
    href: "/podcasts/the-joe-rogan-experience-684639a4/guests/saylor",
    votesCount: 3271,
    caption:
      "The max bull, on the biggest mic. Put “who killed BTC?” to the one person who's never sold a coin.",
  },

  // Reuses the real Saylor-on-Rogan sponsor set + committed /public/logos.
  sponsors: [
    { id: "strike", name: "Strike", tier: "gold", logoUrl: "/logos/sponsors/strike.png", link: "https://strike.me", accentColor: "#0A0A0A", tagline: "Buy, send, and receive Bitcoin instantly. Powered by Lightning.", comment: "Presenting backer — funding $50k of the appearance pot." },
    { id: "casa", name: "Casa", tier: "gold", logoUrl: "/logos/sponsors/casa.png", link: "https://casa.io", accentColor: "#0F1F2E", tagline: "Multi-key self-custody for serious Bitcoiners.", comment: "Funding the pot, plus 1-year custody plans for the top 25 backers." },
    { id: "river", name: "River", tier: "gold", logoUrl: "/logos/sponsors/river.png", link: "https://river.com", accentColor: "#1955FF", tagline: "Bitcoin-only platform for buying, holding, and earning.", comment: "Matching every fan pledge above $100." },
    { id: "swan", name: "Swan Bitcoin", tier: "silver", logoUrl: "/logos/sponsors/swan.png", link: "https://www.swanbitcoin.com", accentColor: "#ECC07A", tagline: "Automatic, recurring Bitcoin accumulation.", comment: "Covers travel and post-show share-card distribution." },
    { id: "unchained", name: "Unchained", tier: "silver", logoUrl: "/logos/sponsors/unchained.png", link: "https://unchained.com", accentColor: "#F5C24A", tagline: "Bitcoin financial services — multisig vaults, IRAs, loans.", comment: "Backing $25k toward the show-day production budget." },
    { id: "bitwise", name: "Bitwise", tier: "bronze", logoUrl: "/logos/sponsors/bitwise.png", link: "https://bitwiseinvestments.com", accentColor: "#7FC6FF", tagline: "The world's largest crypto-focused asset manager.", comment: "Sponsoring the research dossier delivered to the show's team." },
  ],
};

/** Topic id → full TopicData. The detail page resolves the route id here. */
export const topicsById: Record<string, TopicData> = {
  "agi-alignment": topicData,
  "who-killed-btc": btcTopicData,
};

/** Index page mock: a handful of trending topics for the outer grid. */
export const trendingTopicsIndex = [
  {
    id: "who-killed-btc",
    question: btcTopicData.question,
    summary: btcTopicData.summary,
    tags: btcTopicData.tags,
    conversationsCountThisWeek: btcTopicData.conversationsCountThisWeek,
    fanSignalCount: btcTopicData.totalFanSignalCount,
    heroSpeakerImages: btcTopicData.speakersInConvo.slice(0, 3).map((s) => s.image),
  },
  {
    id: "agi-alignment",
    question: topicData.question,
    summary: topicData.summary,
    tags: topicData.tags,
    conversationsCountThisWeek: 1247,
    fanSignalCount: 18_432,
    heroSpeakerImages: topicData.speakersInConvo.slice(0, 3).map((s) => s.image),
  },
  {
    id: "open-vs-closed-source",
    question: "Open vs closed source AI — who decides?",
    summary:
      "The fight over weights has become the fight over who governs the next economy. Labs, regulators, and open-source coalitions are drawing lines.",
    tags: ["AI", "Policy", "Open Source"],
    conversationsCountThisWeek: 894,
    fanSignalCount: 12_780,
    heroSpeakerImages: [
      "https://upload.wikimedia.org/wikipedia/commons/thumb/8/84/Yann_LeCun_at_the_University_of_Minnesota.jpg/640px-Yann_LeCun_at_the_University_of_Minnesota.jpg",
      "https://pbs.twimg.com/profile_images/804990434455887872/BG0Xh7Oa_400x400.jpg",
    ],
  },
  {
    id: "climate-tipping",
    question: "Are we already past the tipping point on climate?",
    summary:
      "Scientists who once hedged are now saying the line is behind us. The conversation is shifting from prevention to triage.",
    tags: ["Climate", "Science"],
    conversationsCountThisWeek: 612,
    fanSignalCount: 9_134,
    heroSpeakerImages: [
      "https://pbs.twimg.com/profile_images/1589339222831382528/xdHXCGPz_400x400.jpg",
      "https://pbs.twimg.com/profile_images/1266398642848509952/XWPX-b3y_400x400.jpg",
    ],
  },
  {
    id: "longevity-economics",
    question: "What does the economy look like at 120-year lifespans?",
    summary:
      "Longevity science is racing ahead of the financial system. If average lifespan jumps 30 years in a decade, retirement, real estate, and family structure all break.",
    tags: ["Longevity", "Economics", "Biotech"],
    conversationsCountThisWeek: 421,
    fanSignalCount: 6_022,
    heroSpeakerImages: [
      "https://pbs.twimg.com/profile_images/1701057411226177536/CGZ2YQk2_400x400.jpg",
      "https://pbs.twimg.com/profile_images/1670468566699106304/CxSnjgwi_400x400.jpg",
    ],
  },
  {
    id: "post-truth-media",
    question: "Can journalism survive the synthetic-media flood?",
    summary:
      "Generative video makes the asymmetry between fabrication and verification untenable. The institutions designed for the old asymmetry are buckling.",
    tags: ["Media", "Trust", "AI"],
    conversationsCountThisWeek: 358,
    fanSignalCount: 4_811,
    heroSpeakerImages: [
      "https://pbs.twimg.com/profile_images/1367170275946397702/qyZ0JEPv_400x400.jpg",
    ],
  },
];

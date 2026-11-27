import type { SponsorBrand } from "@/prototypes/sponsored-nomination/components";
import type { EpisodeData } from "./types";

// ── Sponsors (real Lex Fridman Podcast sponsors; mock placement) ──────────────
const SPONSORS: SponsorBrand[] = [
  {
    id: "eightsleep",
    name: "Eight Sleep",
    tagline: "The Pod: temperature-controlled smart mattress.",
    url: "https://eightsleep.com",
    logoUrl: "/logos/sponsors/eightsleep.png",
    bgColor: "#0A0A0A",
    fgColor: "#FFFFFF",
    accentColor: "#3A6EA5",
    tier: "presenting",
  },
  {
    id: "ag1",
    name: "AG1",
    tagline: "Foundational nutrition in one daily scoop.",
    url: "https://drinkag1.com",
    logoUrl: "/logos/sponsors/ag1.png",
    bgColor: "#0F1A14",
    fgColor: "#DFF5E1",
    accentColor: "#6BBF8A",
    tier: "supporting",
  },
  {
    id: "notion",
    name: "Notion",
    tagline: "The connected workspace, now with AI.",
    url: "https://notion.so",
    logoUrl: "/logos/sponsors/notion.png",
    bgColor: "#FFFFFF",
    fgColor: "#0A0A0A",
    accentColor: "#E3E3E0",
    tier: "supporting",
  },
  {
    id: "expressvpn",
    name: "ExpressVPN",
    tagline: "High-speed, secure, anonymous VPN.",
    url: "https://expressvpn.com",
    logoUrl: "/logos/sponsors/expressvpn.png",
    bgColor: "#DA3940",
    fgColor: "#FFFFFF",
    accentColor: "#B22227",
    tier: "supporting",
  },
];

// Entity mentions reused across transcript segments. Each is the AI-detected
// link from a name in the conversation to its dLogos surface.
const ENT = {
  yann: {
    id: "ent-yann",
    label: "Yann LeCun",
    type: "speaker" as const,
    blurb: "Chief AI Scientist at Meta · open-weights advocate.",
    href: "/podcasts/the-joe-rogan-experience-684639a4/guests/ylecun",
    cta: "Nominate Yann",
    image: "https://pbs.twimg.com/profile_images/1483577865056702469/rWA-3_T7.jpg",
    meta: "892k followers · 3 open campaigns",
  },
  hinton: {
    id: "ent-hinton",
    label: "Geoffrey Hinton",
    type: "speaker" as const,
    blurb: "Turing Award laureate · the 'Godfather of AI'.",
    href: "/podcasts/lex-fridman-podcast-59df6319/guests/geoffreyhinton",
    cta: "Nominate Geoffrey",
    meta: "612k followers · trending on dLogos",
  },
  sama: {
    id: "ent-sama",
    label: "Sam Altman",
    type: "speaker" as const,
    blurb: "CEO of OpenAI.",
    href: "/podcasts/lex-fridman-podcast-59df6319/guests/sama",
    cta: "Nominate Sam",
    image: "https://pbs.twimg.com/profile_images/1904933748015255552/k43GMz63.jpg",
    meta: "3.4M followers",
  },
  dwarkesh: {
    id: "ent-dwarkesh",
    label: "Dwarkesh Podcast",
    type: "podcast" as const,
    blurb: "Deep technical interviews on AI, history, and progress.",
    href: "/podcasts/dwarkesh-podcast-9e1ec162",
    cta: "View podcast",
    meta: "Top AI interview show",
  },
  anthropic: {
    id: "ent-anthropic",
    label: "Anthropic",
    type: "org" as const,
    blurb: "AI safety lab behind Claude. Dario is co-founder & CEO.",
    href: "/podcasts/lex-fridman-podcast-59df6319/guests/darioamodei",
    cta: "Follow",
    meta: "Founded 2021",
  },
  constitutional: {
    id: "ent-constitutional",
    label: "Constitutional AI",
    type: "paper" as const,
    blurb: "Anthropic's method for training models against a set of principles.",
    href: "https://arxiv.org/abs/2212.08073",
    cta: "Read paper",
    meta: "arXiv 2212.08073",
  },
  saylor: {
    id: "ent-saylor",
    label: "Michael Saylor",
    type: "speaker" as const,
    blurb: "Exec Chairman, MicroStrategy. Currently in an open dLogos debate.",
    href: "/prototypes/debate-2",
    cta: "See the debate",
    image: "/faces/michael_saylor.png",
    meta: "Live campaign · 1,487 backers",
  },
};

export const episodeData: EpisodeData = {
  id: "lex-dario-agi",
  episodeNumber: 462,
  title: "Dario Amodei: Anthropic, Claude, and the Race to Safe AGI",
  description:
    "Anthropic CEO Dario Amodei joins Lex for a three-hour conversation on scaling laws, interpretability, AI security, the geopolitics of compute, and what it actually takes to align systems we don't yet fully understand.",
  publishedLabel: "Released May 24, 2026",
  durationLabel: "2h 41m",
  durationSeconds: 9660,
  tags: ["AI", "Alignment", "Anthropic", "Policy"],

  speakers: [
    {
      id: "lex",
      name: "Lex Fridman",
      handle: "@lexfridman",
      image: "/faces/lex_fridman.png",
      role: "host",
      roleLabel: "Host",
      href: "/podcasts/lex-fridman-podcast-59df6319",
      followers: 4_100_000,
    },
    {
      id: "dario",
      name: "Dario Amodei",
      handle: "@DarioAmodei",
      image: "/faces/dario_amodei.jpg",
      role: "guest",
      roleLabel: "CEO, Anthropic",
      href: "/podcasts/lex-fridman-podcast-59df6319/guests/darioamodei",
      followers: 320_000,
    },
  ],

  podcast: {
    id: "fbfc3810-5e79-4ba8-a0da-852faff25c83",
    slug: "lex-fridman-podcast-59df6319",
    name: "Lex Fridman Podcast",
    host: "Lex Fridman",
    image: "https://lexfridman.com/wordpress/wp-content/uploads/powerpress/artwork_3000-230.png",
  },

  shapedBy: {
    fansCount: 4_312,
    votesCount: 12_847,
    questionsSubmitted: 312,
    topicsCount: 18,
    campaignHref: "/prototypes/saylor-on-rogan",
  },

  reactions: {
    plays: 1_284_000,
    fanReactions: 38_900,
    wouldRecommendPct: 96,
  },

  rating: {
    average: 4.8,
    count: 5_204,
  },

  // Fan reactions pinned to the timeline (SoundCloud-style markers).
  timelineComments: [
    { id: "tc1", initials: "JM", avatar: "https://randomuser.me/api/portraits/men/32.jpg", seconds: 1085, text: "Best scaling-laws explainer I've heard." },
    { id: "tc2", initials: "MC", avatar: "https://randomuser.me/api/portraits/women/63.jpg", seconds: 3130, text: "My interpretability question! 🙌" },
    { id: "tc3", initials: "PN", avatar: "https://randomuser.me/api/portraits/women/29.jpg", seconds: 3980, text: "Clearest Constitutional AI breakdown anywhere." },
    { id: "tc4", initials: "BR", avatar: "https://randomuser.me/api/portraits/men/47.jpg", seconds: 5070, text: "Lex said my handle 😭 the SCIF answer is gold." },
    { id: "tc5", initials: "TP", avatar: "https://randomuser.me/api/portraits/men/22.jpg", seconds: 7120, text: "Wish they went deeper on China timelines." },
    { id: "tc6", initials: "EV", avatar: "https://randomuser.me/api/portraits/women/68.jpg", seconds: 8475, text: "'Country of geniuses in a datacenter' gave me chills." },
  ],

  personalAsk: {
    fanHandle: "@brian",
    fanName: "Brian",
    question: "How does Anthropic think about AI security, not just alignment but the model being stolen or weaponized?",
    timestamp: "01:24:30",
    seconds: 5070,
    answerExcerpt:
      "Dario broke AI security into three layers (model weights as the new crown jewels, the insider threat, and nation-state exfiltration) and explained why Anthropic treats the datacenter like a SCIF.",
  },

  tldr:
    "Dario lays out Anthropic's core bet: capabilities and safety scale together, and the only way to steer powerful systems is to understand them mechanistically before they arrive. The conversation moves from scaling laws to interpretability, then into the harder territory of AI security, the compute race with China, and what a 'country of geniuses in a datacenter' does to the economy.",

  insights: [
    { id: "i1", speakerId: "dario", text: "Scaling laws aren't a law of nature. They're an empirical regularity that has held across seven orders of magnitude. The interesting question is what breaks it." },
    { id: "i2", speakerId: "dario", text: "Interpretability is the closest thing we have to an MRI for a model. If we can read the features, we can catch deception before it becomes capable enough to matter." },
    { id: "i3", speakerId: "dario", text: "Model weights are the crown jewels. The security model for a frontier lab should look more like a nuclear facility than a software company." },
    { id: "i4", speakerId: "lex", text: "The scary version of AGI isn't a malevolent system. It's a perfectly obedient one optimizing something subtly wrong." },
    { id: "i5", speakerId: "dario", text: "I'd rather be the lab that ships a little slower and can explain why the model did what it did, than the one that wins the quarter and can't." },
  ],

  askAnswers: [
    { id: "qa1", q: "What did Dario say about interpretability?", a: "He described interpretability as an 'MRI for the model' and said Anthropic can now identify millions of features inside Claude, including ones tied to deception and sycophancy.", timestamp: "00:52:10", seconds: 3130, speakerId: "dario" },
    { id: "qa2", q: "How does Anthropic think about AI security?", a: "Dario broke it into three layers (weight theft, insider risk, and nation-state exfiltration) and said they treat the datacenter like a SCIF. (This was @brian's funded question.)", timestamp: "01:24:30", seconds: 5070, speakerId: "dario" },
    { id: "qa3", q: "Will China catch up on compute?", a: "He said export controls buy time but not a permanent lead, and that the bigger risk is a race that pressures everyone to cut safety corners.", timestamp: "01:58:40", seconds: 7120, speakerId: "dario" },
    { id: "qa4", q: "What are scaling laws?", a: "An empirical regularity where loss falls predictably with compute, data, and parameters, held across seven orders of magnitude, though Dario is careful to call it empirical, not fundamental.", timestamp: "00:18:05", seconds: 1085, speakerId: "dario" },
    { id: "qa5", q: "What is Constitutional AI?", a: "A training method where the model critiques and revises its own outputs against a written set of principles, reducing reliance on human red-teaming for every case.", timestamp: "01:06:20", seconds: 3980, speakerId: "dario" },
  ],

  keyMoments: [
    { id: "m1", title: "Scaling laws and what could break them", timestamp: "00:18:05", seconds: 1085, blurb: "Why loss falls predictably with compute, and the open question of when it stops.", thumbGradient: "from-dld-violet/30 to-indigo-600/20", image: "/faces/dario_amodei.jpg" },
    { id: "m2", title: "Interpretability as an MRI for models", timestamp: "00:52:10", seconds: 3130, blurb: "Reading millions of features inside Claude, including deception circuits.", thumbGradient: "from-violet-500/30 to-purple-600/20", image: "/faces/lex_fridman.png" },
    { id: "m3", title: "Constitutional AI, explained", timestamp: "01:06:20", seconds: 3980, blurb: "Training a model to critique itself against written principles.", thumbGradient: "from-indigo-500/30 to-dld-violet/20", image: "/faces/dario_amodei.jpg" },
    { id: "m4", title: "AI security: weights are the crown jewels", timestamp: "01:24:30", seconds: 5070, blurb: "The three-layer threat model, answering @brian's top-voted question.", thumbGradient: "from-purple-500/30 to-fuchsia-600/20", image: "/faces/dario_amodei.jpg" },
    { id: "m5", title: "The compute race with China", timestamp: "01:58:40", seconds: 7120, blurb: "Why export controls buy time but not a permanent lead.", thumbGradient: "from-blue-500/25 to-indigo-600/20", image: "/faces/lex_fridman.png" },
    { id: "m6", title: "A country of geniuses in a datacenter", timestamp: "02:21:15", seconds: 8475, blurb: "What a million-strong digital workforce does to the economy.", thumbGradient: "from-fuchsia-500/25 to-dld-violet/20", image: "/faces/dario_amodei.jpg" },
  ],

  fanAsks: [
    { id: "ask-brian", fanHandle: "@brian", fanName: "Brian", fanAvatar: "https://randomuser.me/api/portraits/men/47.jpg", question: "How does Anthropic think about AI security: model theft, insider risk, weaponization?", topicLabel: "AI security", status: "addressed", timestamp: "01:24:30", seconds: 5070, resolutionNote: "Dario gave a full three-layer threat model and the SCIF analogy. Directly named in the episode.", backers: 642 },
    { id: "ask-maya", fanHandle: "@maya", fanName: "Maya", fanAvatar: "https://randomuser.me/api/portraits/women/63.jpg", question: "Can we actually interpret what's happening inside these models, or is it hopeless?", topicLabel: "Interpretability", status: "addressed", timestamp: "00:52:10", seconds: 3130, resolutionNote: "Covered in depth: the 'MRI for models' segment with the feature-extraction discussion.", backers: 521 },
    { id: "ask-theo", fanHandle: "@theo", fanName: "Theo", fanAvatar: "https://randomuser.me/api/portraits/men/22.jpg", question: "Is the US-China compute race making everyone less safe?", topicLabel: "Compute & geopolitics", status: "partial", timestamp: "01:58:40", seconds: 7120, resolutionNote: "Addressed the export-control angle but didn't get into specific timelines. A good candidate for a follow-up.", backers: 388 },
    { id: "ask-priya", fanHandle: "@priya", fanName: "Priya", fanAvatar: "https://randomuser.me/api/portraits/women/29.jpg", question: "What does alignment even mean operationally at Anthropic day-to-day?", topicLabel: "Alignment practice", status: "addressed", timestamp: "01:06:20", seconds: 3980, resolutionNote: "Constitutional AI segment grounded this concretely.", backers: 274 },
    { id: "ask-sam", fanHandle: "@samr", fanName: "Sam R.", fanAvatar: "https://randomuser.me/api/portraits/men/76.jpg", question: "Will Dario debate Yann LeCun on open vs closed weights?", topicLabel: "Open vs closed", status: "none", resolutionNote: "Not addressed on-air. We've opened a follow-up campaign for an open-vs-closed debate.", backers: 196 },
  ],

  transcript: [
    { id: "t1", speakerId: "lex", timestamp: "00:00:12", seconds: 12, text: "The following is a conversation with Dario Amodei, CEO of Anthropic, one of the most important labs building frontier AI, and one of the most thoughtful voices on how to do it safely.", entities: [ENT.anthropic] },
    { id: "t2", speakerId: "dario", timestamp: "00:01:40", seconds: 100, text: "Thanks for having me, Lex. I've been looking forward to this one, and I know a lot of the questions today came from your listeners, which is a format I really like." },
    { id: "t3", speakerId: "lex", timestamp: "00:02:05", seconds: 125, text: "That's right. This episode was actually funded and shaped by the dLogos community. Thousands of people pitched in and submitted the questions. We'll get to a bunch of them by name." },
    { id: "t4", speakerId: "dario", timestamp: "00:18:05", seconds: 1085, text: "Scaling laws are this remarkable empirical regularity. As you add compute, data, and parameters, the loss falls in a predictable way. It's held across about seven orders of magnitude. But I want to be careful. It's empirical, not a law of physics.", anchorId: "m1" },
    { id: "t5", speakerId: "lex", timestamp: "00:21:30", seconds: 1290, text: "Do you have a sense of when it breaks? Because everyone from Sam Altman to the folks on the Dwarkesh Podcast seems to have a different intuition about the ceiling.", entities: [ENT.sama, ENT.dwarkesh] },
    { id: "t6", speakerId: "dario", timestamp: "00:22:15", seconds: 1335, text: "Honestly, nobody knows. What I can say is we haven't seen it bend yet at the frontier. The interesting regime is what new capabilities emerge, not just the loss number going down." },
    { id: "t7", speakerId: "dario", timestamp: "00:52:10", seconds: 3130, text: "Interpretability is the closest thing we have to an MRI for a model. We can now identify millions of features inside Claude, and some of them correspond to things like deception, or sycophancy. If you can see the feature, you have a shot at steering it.", anchorId: "m2", fanAttribution: { handle: "@maya", avatar: "https://randomuser.me/api/portraits/women/63.jpg", note: "funded the interpretability topic" } },
    { id: "t8", speakerId: "lex", timestamp: "00:54:02", seconds: 3242, text: "Shout out to dLogos user @maya for that question on interpretability. That was one of the top-voted topics going into this. Can you actually act on what you find?" },
    { id: "t9", speakerId: "dario", timestamp: "01:06:20", seconds: 3980, text: "That's where Constitutional AI comes in. Instead of a human labeling every output, the model critiques and revises its own responses against a written set of principles. It scales oversight in a way pure human feedback can't.", anchorId: "m3", entities: [ENT.constitutional] },
    { id: "t10", speakerId: "dario", timestamp: "01:24:30", seconds: 5070, text: "On security, and I know this came from a listener, the model weights are the crown jewels. There are three layers I worry about: straightforward theft, the insider threat, and a determined nation-state. We treat the datacenter more like a SCIF than a software office.", anchorId: "m4", fanAttribution: { handle: "@brian", avatar: "https://randomuser.me/api/portraits/men/47.jpg", note: "asked the AI-security question" } },
    { id: "t11", speakerId: "lex", timestamp: "01:26:10", seconds: 5170, text: "Shout out to dLogos user @brian for his question on AI security. It was the single most-backed question going into this episode. So the weights themselves are the asset you're defending?" },
    { id: "t12", speakerId: "dario", timestamp: "01:27:00", seconds: 5220, text: "Exactly. If a frontier model's weights leak, you can't un-leak them. That's a different risk profile than almost anything in normal software. Geoffrey Hinton has made a similar point about why this generation is different.", entities: [ENT.hinton] },
    { id: "t13", speakerId: "lex", timestamp: "01:58:40", seconds: 7120, text: "Let's talk geopolitics. Theo asked about the US-China compute race. Is it making everyone less safe?", fanAttribution: { handle: "@theo", avatar: "https://randomuser.me/api/portraits/men/22.jpg", note: "funded the compute/geopolitics topic" } },
    { id: "t14", speakerId: "dario", timestamp: "01:59:55", seconds: 7195, text: "Export controls buy time, but they don't buy a permanent lead. The thing I worry about most is a race dynamic where everyone feels pressure to cut safety corners. That's the failure mode, more than any single actor.", anchorId: "m5" },
    { id: "t15", speakerId: "dario", timestamp: "02:21:15", seconds: 8475, text: "Imagine a country of geniuses in a datacenter, millions of copies of a model as capable as your best researcher, running around the clock. That's the thing to plan for. It reshapes the economy before it reshapes anything else.", anchorId: "m6" },
    { id: "t16", speakerId: "lex", timestamp: "02:38:50", seconds: 9530, text: "Beautifully put. And by the way, for everyone who's pushed for an open-versus-closed debate (Yann LeCun and Dario on the same stage), keep the campaigns coming. That's how this one happened.", entities: [ENT.yann] },
    { id: "t17", speakerId: "dario", timestamp: "02:40:10", seconds: 9610, text: "I'm up for it. Thanks to everyone who funded this. It's a genuinely better conversation when the questions come from the people who care most." },
  ],

  factChecks: [
    { id: "fc1", claim: "Scaling laws have held across roughly seven orders of magnitude of compute.", timestamp: "00:18:05", seconds: 1085, verdict: "verified", explanation: "Consistent with published scaling-law literature (Kaplan et al. 2020; Hoffmann et al. 2022) spanning many orders of magnitude.", source: "arXiv: Scaling Laws for Neural LMs", sourceUrl: "https://arxiv.org/abs/2001.08361" },
    { id: "fc2", claim: "Anthropic can identify millions of interpretable features inside its models.", timestamp: "00:52:10", seconds: 3130, verdict: "context", explanation: "Anthropic's 2024 'Scaling Monosemanticity' work extracted millions of features from a production model, though 'understanding' them fully remains an open research problem.", source: "Anthropic: Scaling Monosemanticity", sourceUrl: "https://transformer-circuits.pub/2024/scaling-monosemanticity/" },
    { id: "fc3", claim: "Leaked model weights cannot be recalled once public.", timestamp: "01:27:00", seconds: 5220, verdict: "verified", explanation: "Accurate. Once weights are distributed they can be copied indefinitely, as seen with prior open-weight releases.", source: "Stanford HAI policy brief", sourceUrl: "https://hai.stanford.edu/" },
  ],

  crossLinks: [
    { id: "cl1", kind: "debate", title: "Saylor vs Schiff: Bitcoin vs gold", note: "Dario referenced reserve-asset thinking. See the open dLogos debate.", href: "/prototypes/debate-2", thumbGradient: "from-dld-violet/30 to-purple-600/20" },
    { id: "cl2", kind: "episode", title: "Yann LeCun on open-source AI safety", note: "The other side of the open-vs-closed debate Dario raised at 02:38.", href: "/podcasts/the-joe-rogan-experience-684639a4", thumbGradient: "from-violet-500/30 to-indigo-600/20" },
    { id: "cl3", kind: "campaign", title: "Open vs closed weights: live campaign", note: "Spawned from @samr's unaddressed ask. 196 fans want it.", href: "/prototypes/saylor-on-rogan", thumbGradient: "from-indigo-500/30 to-dld-violet/20" },
    { id: "cl4", kind: "episode", title: "Dwarkesh × Dario (2024)", note: "Dario's earlier deep-dive on scaling, referenced at 00:21.", href: "/podcasts/dwarkesh-podcast-9e1ec162", thumbGradient: "from-purple-500/30 to-fuchsia-600/20" },
  ],

  followUps: [
    { id: "fu1", guest: "Yann LeCun", handle: "@ylecun", image: "https://pbs.twimg.com/profile_images/1483577865056702469/rWA-3_T7.jpg", pitch: "The open-vs-closed debate Dario said he's up for. Put them on one stage.", interestedCount: 1_842 },
    { id: "fu2", guest: "Geoffrey Hinton", handle: "@geoffreyhinton", image: "https://upload.wikimedia.org/wikipedia/commons/thumb/d/d0/Geoffrey_Hinton_at_UBC_2013.jpg/640px-Geoffrey_Hinton_at_UBC_2013.jpg", pitch: "Go deeper on the 'why this generation is different' argument Dario gestured at.", interestedCount: 1_204 },
    { id: "fu3", guest: "Sam Altman", handle: "@sama", image: "https://pbs.twimg.com/profile_images/1904933748015255552/k43GMz63.jpg", pitch: "The other frontier-lab CEO. Fans want the contrast on safety posture.", interestedCount: 967 },
  ],

  discussion: [
    { id: "d1", author: "Maya Chen", handle: "@maya", avatar: "https://randomuser.me/api/portraits/women/63.jpg", initials: "MC", timestamp: "2h ago", body: "Still can't believe my interpretability question made it in AND got a full segment. This is why I back these campaigns.", likes: 214, rating: 5, atTimestamp: "00:52:10", replies: [ { id: "d1r1", author: "Brian", handle: "@brian", avatar: "https://randomuser.me/api/portraits/men/47.jpg", initials: "BR", timestamp: "1h ago", body: "Same with the security one. Hearing Lex say my handle out loud was surreal.", likes: 88, rating: 5 } ] },
    { id: "d2", author: "Theo Park", handle: "@theo", avatar: "https://randomuser.me/api/portraits/men/22.jpg", initials: "TP", timestamp: "3h ago", body: "Compute/geopolitics answer felt a little rushed. Would love a dedicated follow-up. Already backed the new campaign.", likes: 156, rating: 4, atTimestamp: "01:58:40" },
    { id: "d3", author: "Priya N.", handle: "@priya", avatar: "https://randomuser.me/api/portraits/women/29.jpg", initials: "PN", timestamp: "4h ago", body: "The Constitutional AI explanation is the clearest I've heard anywhere. Sending this timestamp to my whole team.", likes: 132, rating: 5, atTimestamp: "01:06:20" },
    { id: "d4", author: "Anonymous", initials: "?", anonymous: true, timestamp: "5h ago", body: "Fact-check cards are a killer feature. More podcasts need this.", likes: 97, rating: 4 },
    { id: "d5", author: "Sam R.", handle: "@samr", avatar: "https://randomuser.me/api/portraits/men/76.jpg", initials: "SR", timestamp: "6h ago", body: "My open-vs-closed debate ask didn't make it, but they literally opened a campaign for it. That's the whole point of dLogos.", likes: 178, rating: 5 },
  ],

  recentFans: [
    { id: "f1", name: "Brian", handle: "@brian", initials: "BR", avatar: "https://randomuser.me/api/portraits/men/47.jpg" },
    { id: "f2", name: "Maya Chen", handle: "@maya", initials: "MC", avatar: "https://randomuser.me/api/portraits/women/63.jpg" },
    { id: "f3", name: "Theo Park", handle: "@theo", initials: "TP", avatar: "https://randomuser.me/api/portraits/men/22.jpg" },
    { id: "f4", name: "Anonymous", initials: "?", anonymous: true },
    { id: "f5", name: "Priya N.", handle: "@priya", initials: "PN", avatar: "https://randomuser.me/api/portraits/women/29.jpg" },
    { id: "f6", name: "Sam R.", handle: "@samr", initials: "SR", avatar: "https://randomuser.me/api/portraits/men/76.jpg" },
    { id: "f7", name: "Eva Volkov", handle: "@eva_v", initials: "EV", avatar: "https://randomuser.me/api/portraits/women/68.jpg" },
    { id: "f8", name: "Anonymous", initials: "?", anonymous: true },
    { id: "f9", name: "Niko Hartwig", handle: "@nikoh", initials: "NH", avatar: "https://randomuser.me/api/portraits/men/8.jpg" },
    { id: "f10", name: "Quentin Nguyen", handle: "@qnguyen", initials: "QN", avatar: "https://randomuser.me/api/portraits/men/56.jpg" },
  ],

  sponsors: SPONSORS,

  // 64 engagement samples (0..1) across the 2h41m. Peaks line up with moments.
  heatmap: [
    0.30, 0.34, 0.38, 0.42, 0.40, 0.46, 0.52, 0.58, 0.55, 0.50,
    0.62, 0.70, 0.66, 0.60, 0.56, 0.58, 0.64, 0.72, 0.78, 0.74,
    0.68, 0.62, 0.60, 0.66, 0.74, 0.82, 0.88, 0.84, 0.76, 0.70,
    0.66, 0.72, 0.80, 0.90, 0.96, 0.92, 0.84, 0.76, 0.70, 0.68,
    0.72, 0.78, 0.86, 0.94, 1.00, 0.95, 0.86, 0.78, 0.72, 0.70,
    0.74, 0.80, 0.84, 0.82, 0.78, 0.74, 0.80, 0.88, 0.92, 0.86,
    0.78, 0.70, 0.62, 0.54,
  ],
};

import type { V3Section } from "./types";
import type { SpotlightEpisodeData } from "./V3SpotlightEpisode";

// --- Section Navigation ---
export const v3Sections: V3Section[] = [
  { id: "hero",                 label: "Overview" },
  { id: "spotlight",            label: "Featured" },
  { id: "community_highlights", label: "Highlights" },
  { id: "nominations",          label: "Guests" },
  { id: "topics",               label: "Topics" },
  { id: "episodes",             label: "Episodes" },
  { id: "top_fans",             label: "Top Fans" },
  { id: "dive-deeper",          label: "Dive Deeper" },
];

// --- Spotlight Episode ---
export const v3SpotlightEpisode: SpotlightEpisodeData = {
  title: "Elon Musk – In 36 months, the cheapest place to put AI will be space",
  guestName: "Elon Musk",
  date: "Feb 2026",
  duration: "1h 42m",
  youtubeUrl: "https://www.youtube.com/watch?v=BYXbuik3dgA",
  insights: [
    {
      text: "No atmosphere + no night cycle makes space solar ~5x more efficient. Drop battery costs and orbital AI compute is 10x cheaper than Earth within 3 years.",
      tags: ["Space AI", "Energy"],
    },
    {
      text: "330K GB300s need ~1 GW when you count cooling, networking, and margins. The real bottleneck isn't chips — it's power generation.",
      tags: ["AI Compute", "Infrastructure"],
    },
    {
      text: "Only 3 companies on Earth cast gas turbine blades, all backlogged to 2030. This single supply chain choke point caps how fast anyone can build data centers.",
      tags: ["Supply Chain", "Manufacturing"],
    },
    {
      text: "xAI's play for digital workers uses Tesla's self-driving playbook — same data/algorithm loop, just 'driving a screen' instead of a car.",
      tags: ["xAI", "Digital Workers"],
    },
    {
      text: "For orbital compute, memory is the harder constraint than logic chips. DDR production can't scale as fast as the logic path, making it the true bottleneck.",
      tags: ["TeraFab", "Chips"],
    },
  ],
  unansweredQuestions: [
    { text: "How does xAI prevent reward hacking when AI designs physical systems humans can't verify?" },
    { text: "How does Optimus close the sim-to-real gap without mass deployment of broken units?" },
    { text: "What's TeraFab's path to 100 GW/year when TSMC and Samsung are already maxed out?" },
    { text: "If space compute is 10x cheaper, who controls the orbital spectrum and launch priority?" },
    { text: "Can Starship hit the reuse cadence needed to make orbital data centers economical?" },
    { text: "What happens to Earth-based data centers if the space thesis works — stranded assets?" },
  ],
};


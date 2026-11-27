import type { Comment } from "@/types/ui/comment";

export const mockComments: Comment[] = [
  {
    id: "1",
    author: {
      name: "Rohan Paul",
      handle: "@rohanpaul_ai",
      image: "/faces/rohan_paul.jpg",
      profileUrl: "/profile/rohanpaul_ai"
    },
    content: "@dlogosxyz My vote goes to Johnson and Altman.",
    timestamp: "Sep 16",
    mentions: ["@dlogosxyz"],
    podcastUrl: "/podcasts/this-past-weekend"
  },
  {
    id: "2", 
    author: {
      name: "poppunk",
      handle: "@PopPunk",
      image: "/faces/poppunk.png",
      profileUrl: "/profile/poppunk"
    },
    content: "@dLogos Oh yeah, it'd be awesome to hear a convo between Slavoj Žižek and Sam Altman. I'm totally voting for that combo!",
    timestamp: "Sep 16",
    mentions: ["@dLogos"],
    podcastUrl: "/podcasts/this-past-weekend"
  },
  {
    id: "3",
    author: {
      name: "Sarah Chen",
      handle: "@sarahchen_ai",
      image: "/faces/whitney.PNG", 
      profileUrl: "/profile/sarahchen_ai"
    },
    content: "@dLogos This would be an incredible conversation! Both are brilliant minds in their fields.",
    timestamp: "Sep 15",
    mentions: ["@dLogos"],
    podcastUrl: "/podcasts/lex-fridman-podcast"
  },
  {
    id: "4",
    author: {
      name: "Alex Johnson",
      handle: "@alexjtech",
      image: "/faces/jonathan.jpg",
      profileUrl: "/profile/alexjtech"
    },
    content: "@dLogos Can't wait to see this happen! The combination of philosophy and AI would be fascinating.",
    timestamp: "Sep 15",
    mentions: ["@dLogos"],
    podcastUrl: "/podcasts/this-past-weekend"
  },
  {
    id: "5",
    author: {
      name: "Emma Roberts",
      handle: "@emmaroberts",
      image: "/faces/melinda.jpg",
      profileUrl: "/profile/emmaroberts"
    },
    content: "@dLogos This is exactly the kind of cross-disciplinary dialogue we need more of!",
    timestamp: "Sep 14",
    mentions: ["@dLogos"],
    podcastUrl: "/podcasts/huberman-lab"
  }
];

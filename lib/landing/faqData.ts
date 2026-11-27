/**
 * The questions a first-time reader actually arrives with, answered in the
 * house register (docs/german-copy.md): mechanism over mood, one idea per
 * sentence, numerals with units, no hype and no em dashes.
 *
 * Content is grounded in the dLogos blog rather than invented. The two cited
 * figures come from posts on dlogos.xyz/blog and carry their source in the
 * sentence, so a reader who checks finds the same number.
 *
 * Pledging is deliberately absent. It exists in the product but is not
 * discussed here, so nothing on this page promises money mechanics that the
 * rest of the page does not show.
 */
export interface FaqItem {
  id: string;
  question: string;
  answer: string[];
}

export const FAQ_ITEMS: FaqItem[] = [
  {
    id: "what",
    question: "What is dLogos?",
    answer: [
      "A public record of which conversations people want to hear. You nominate a guest for a specific show, other fans vote, and the count sits on a page anyone can read, including the host.",
    ],
  },
  {
    id: "vote",
    question: "How does a vote work?",
    answer: [
      "Open the show's page, then add your vote to a nomination that already exists or start one yourself.",
      "Every vote is public, timestamped, and attached to a real person and a real show. One account counts once per guest per show.",
    ],
  },
  {
    id: "account",
    question: "Do I need an account?",
    answer: [
      "An email address is enough to vote and to comment. Signing in with X or Google is required to start a nomination or to edit something you posted.",
    ],
  },
  {
    id: "host",
    question: "Does the host see any of this?",
    answer: [
      "Every podcast has a page whether or not the host has claimed it, and demand accumulates either way. If a host is not watching today, the record is still there when they are ready.",
      "Hosts who claim their show see the data first.",
    ],
  },
  {
    id: "no-x",
    question: "Can I nominate someone who is not on X?",
    answer: [
      "Yes. An X handle is optional. A guest with no account is nominated by name and gets the same page, the same vote count, and the same questions as anyone else.",
    ],
  },
  {
    id: "beyond-votes",
    question: "What can I do besides vote?",
    answer: [
      "Suggest topics and questions, and upvote the ones already on the page. Then share it, because a nomination moves when people who care about that guest find it.",
      "A host ends up with both halves: who the audience wants, and what they want asked.",
    ],
  },
  {
    id: "booking",
    question: "Will my vote get the episode booked?",
    answer: [
      "Booking stays with the host. What changes is what they decide on.",
      "Buzzsprout's 2026 survey of 271 podcasters found that 69.7% source guests through their personal network. A ranked page of named people and the questions they submitted is evidence a host can check.",
      "No episode has aired through dLogos yet.",
    ],
  },
  {
    id: "audience-driven",
    question: "What does audience-driven podcasting mean?",
    answer: [
      "It names one change: who decides which question comes next. Long, unscripted, question-driven conversation already survives in podcasting. dLogos moves the choice of guest and question to the people listening.",
      "Edison Research put monthly podcast listening at 58% of Americans age 12 and up in 2026, about 167 million people. Almost none of them have a structured way to tell a host who they want to hear.",
    ],
  },
  {
    id: "cost",
    question: "Does it cost anything?",
    answer: ["No. Nominating, voting, suggesting questions, and sharing are free."],
  },
];

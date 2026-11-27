/**
 * Onboarding's words, shared by the flow (`OnboardingFlow`) and the get-started page (`/start`), so
 * the two tell the fan the same reason for picking favorites.
 */

/** The welcome question, in two tones: the lead, then the muted rest. */
export const WELCOME_QUESTION = { lead: "Which conversation", rest: "should be happening right now?" } as const;

export const WELCOME_LINE =
  "Pick your shows. Pick your guests. We'll find the episode fans are already pushing for, and you'll cast the vote that moves it.";

/** What the next minute holds, in order: the three numbered lines on the welcome. */
export const ONBOARDING_STEPS = [
  { n: "01", text: "Pick 3 podcasts you actually listen to", tone: "violet" },
  { n: "02", text: "Choose the guests you'd want on them", tone: "gold" },
  { n: "03", text: "Vote for your match and push it over the line", tone: "teal" },
] as const;

export const PODCAST_STEP = {
  title: "Pick 3 podcasts you actually listen to.",
  line: "We use this to find guests your shows' fans are asking for.",
  more: "Show more podcasts",
  end: "That's every show with a nomination so far. Search for yours above.",
} as const;

export const SPEAKER_STEP = {
  title: "Who do you want to hear on them?",
  line: "Ranked by how often fans of your shows ask for them. Pick as many as you like.",
  more: "Show more speakers",
  end: "That's everyone with a nomination so far. Search for anyone above.",
} as const;

export const VOTE_STEP = {
  title: "Vote for your match and push it over the line.",
  line: "Swipe right to vote, left to skip. Tap a card to see why fans want it.",
} as const;

/**
 * The favorites pickers alone (the sidebar's "+", nominate's Favorites tab, the live panel's "Pick favorites"):
 * the same grids, saying what a tap does rather than why we ask, and ending on Done.
 */
export const FAVORITES_PICKER = {
  podcasts: {
    title: "Pick your favorite podcasts.",
    line: "Tap a show to add it to your favorites. Tap it again to remove it.",
  },
  speakers: {
    title: "Pick your favorite speakers.",
    line: "Tap a person to add them to your favorites. Tap again to remove them.",
  },
  done: "Done",
} as const;

/** The "pick your favorites" prompt on /explore, /speakers, /podcasts and the fan's own profile. */
export const FAVORITES_PROMPT = {
  eyebrow: "Your favorites",
  title: "Pick the podcasts you actually listen to.",
  line: "We'll find the guests their fans are asking for, and the nominations your vote can move.",
  cta: "Pick your favorites",
} as const;

/** The name step, before the three: the name is shown with the fan's votes and comments. */
export const NAME_STEP = {
  title: "What should we call you?",
  line: "Your first name shows next to your votes. You can change it later.",
  placeholder: "First name",
  skip: "Skip for now",
} as const;

/** The podcaster door: find the show, then book the call that claims it. */
export const PODCASTER_STEP = {
  label: "For hosts",
  findTitle: "Find your podcast",
  findLine: "Search for your show, then book a call with Brian to claim its page.",
  notListed: "Don't see it?",
  bookAnyway: "Book a call anyway",
  claimTitle: (show?: string | null) => (show ? `Claim ${show}` : "Claim your podcast"),
  claimLine: "Book 30 minutes with Brian. He'll confirm the show is yours and set up your page with you.",
  call: "Book a call with Brian",
  callMeta: "Co-founder of dLogos · 30 minutes",
  listener: "Continue as a listener",
} as const;

/** `/start`, the get-started link: the greeting comes from `?name=` (`./start`). */
export const START_PAGE = {
  line: "Three steps, about a minute.",
  cta: "Let's get started",
  sending: "Sending the code...",
  fine: "We'll email you a 6-digit code. No password needed.",
  codeTitle: "Check your email.",
  codeLine: (email: string) => `We sent a 6-digit code to ${email}.`,
  checking: "Checking the code...",
  resend: "Send a new code",
  changeEmail: "Use a different email",
  missingEmail: "Enter your email to continue.",
} as const;

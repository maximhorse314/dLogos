export const BASE_CHAIN_ID = 8453;
export const BASE_SEPOLIA_CHAIN_ID = 84532;

export const MUX_HOME_PAGE_URL =
  "https://mux.com?utm_source=create-next-app&utm_medium=with-mux-video&utm_campaign=create-next-app";

export enum Topic {
  All = "All",
  AI = "A.I.",
  Politics = "Politics",
  Climate = "Climate",
  Web3 = "Web3",
  News = "News",
  Philosophy = "Philosophy",
  Random = "Random",
  Economics = "Economics",
}

export const EmojiByTopicMap: Record<Topic, string> = {
  [Topic.AI]: "🤖",
  [Topic.Politics]: "🏛️",
  [Topic.Climate]: "🌎",
  [Topic.Web3]: "🌐",
  [Topic.News]: "📰",
  [Topic.Philosophy]: "🧠",
  [Topic.Random]: "🎲",
  [Topic.All]: "🌈",
  [Topic.Economics]: "💰",
};

export const Topics = [
  Topic.AI,
  Topic.Politics,
  Topic.Climate,
  Topic.Web3,
  Topic.News,
  Topic.Philosophy,
  Topic.Random,
  Topic.Economics,
];

// Authentication Dialog  for podcast
export const AUTH_DIALOG_CONTENT_FOR_PODCAST = {
  favorite: {
    title: "Sign in to favorite podcasts",
    description: "Create an account or sign in to save your favorite podcasts and get personalized recommendations.",
    successMessage: "You can now favorite podcasts and get personalized recommendations."
  },
  nominate: {
    title: "Sign up to submit your vote",
    description: "Sign up now to save your vote and move to the next step.",
    successMessage: "Vote saved! Taking you to the next step..."
  },
  vote: {
    title: "Sign in to vote",
    description: "Create an account or sign in to vote for podcast guest nominations and help decide who should appear on the show.",
    successMessage: "You can now vote for podcast guest nominations and help decide who should appear on the show."
  },
  ask: {
    title: "Sign in to contribute",
    description: "Create an account or sign in to upvote topics, ask questions, and help shape the conversation.",
    successMessage: "You can now upvote topics, ask questions, and help shape the dialogue."
  }
} as const;

export const ONE_MINUTE_IN_SECS = 60;
export const ONE_HOUR_IN_SECS = ONE_MINUTE_IN_SECS * 60;
export const ONE_DAY_IN_SECS = ONE_HOUR_IN_SECS * 24;

export const PERCENTAGE_SCALE = 1000000;

export const SPEAKER_ACCEPT_DECLINE_COUNT_LIMIT = 5;

// Authentication Actions
export const AUTH_ACTIONS = {
  SHALLOW_TO_DEEP_X: "shallow_to_deep_x",
  DEEP_LOGIN_X: "deep_login_x",
  DEEP_LOGIN_GOOGLE: "deep_login_google",
  SHALLOW_LOGIN_EMAIL: "shallow_login_email",
  DEEP_LOGIN_EMAIL: "deep_login_email"
} as const;

// Web3 Authentication Actions
export const WEB3_AUTH_ACTIONS = {
  DEEP_LOGIN_WALLET: "deep_login_wallet",
  ADD_EMAIL: "add_email",
  ADD_WALLET: "add_wallet"
} as const;

// Decide if a profile is a "kol" or a "fan" based on the number of x followers
// - x_follower_count >= NODE_TYPE_THRESHOLD is a "kol"
// - x_follower_count < NODE_TYPE_THRESHOLD is a "fan"
export const NODE_TYPE_THRESHOLD = 10000;

export const NODE_TYPE_FAN = "fan";
export const NODE_TYPE_KOL = "kol";
export const NODE_TYPE_ORG = "org";

export const USER_ACTIVITY_TYPE_PLEDGE = "pledge";
export const USER_ACTIVITY_TYPE_PETITION_SIGNING = "petition_signing";
export const USER_ACTIVITY_TYPE_REFERRAL = "referral";
export const USER_ACTIVITY_TYPE_PODCAST_FAVORITE = "podcast_favorite";
export const USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE = "podcast_nomination_vote";
export const USER_ACTIVITY_TYPE_SPEAKER_FAVORITE = "speaker_favorite";
export const USER_ACTIVITY_TYPE_NOMINATION_SHARE = "nomination_share";
export const USER_ACTIVITY_TYPE_TOPIC_CREATION = "topic_creation";
export const USER_ACTIVITY_TYPE_TOPIC_UPVOTE = "topic_upvote";
export const USER_ACTIVITY_TYPE_TOPIC_SHARE = "topic_share";
export const USER_ACTIVITY_TYPE_TOPIC_COMMENT = "topic_comment";
export const USER_ACTIVITY_TYPE_VIDEO_TESTIMONIAL = "video_testimonial";

// Internal API constants
export const INTERNAL_API_IDENTIFIER = "dLogos-Internal-API";
export const INTERNAL_API_USER_AGENT = `${INTERNAL_API_IDENTIFIER}/1.0 (Internal Server Request)`;

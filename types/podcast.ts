// Podcast related types
export interface NomineeData {
  src: string;
  alt: string;
  name: string;
}

export interface CommentAvatarData {
  src: string;
  alt: string;
  name: string;
}

export interface PodcastData {
  id: string;
  title: string;
  subtitle?: string;
  imageUrl: string;
  imageAlt?: string;
  nominees: NomineeData[];
  comments: CommentAvatarData[];
  commentsCount: number;
  votesCount: number;
  progressValue: number;
  progressVariant: "default" | "gold" | "purple";
  buttonText: string;
}

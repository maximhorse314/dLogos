// Comment system types
export interface CommentAuthor {
  name: string;
  handle: string;
  image: string;
  profileUrl: string;
}

export interface Comment {
  id: string;
  author: CommentAuthor;
  content: string;
  timestamp: string;
  mentions?: string[];
  podcastUrl?: string;
}

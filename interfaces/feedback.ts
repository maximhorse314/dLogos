export interface UserDetails {
  email?: string;
  firstName?: string;
  lastName?: string;
  userId?: string;
};

export interface FeedbackData {
  rating: number;
  comment: string;
  pageUrl?: string;
  userAgent?: string;
  userDetails?: UserDetails | null;
};

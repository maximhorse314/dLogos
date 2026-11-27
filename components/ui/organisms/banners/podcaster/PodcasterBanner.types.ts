export interface PodcasterBannerButton {
  text: string;
  url: string;
  variant?: "primaryDark" | "secondary";
  openInNewTab?: boolean;
}

export interface PodcasterBannerProps {
  kicker?: string;
  title: string | React.ReactNode;
  description: string | React.ReactNode;
  primaryButton: PodcasterBannerButton;
  secondaryButton?: PodcasterBannerButton;
  className?: string;
}


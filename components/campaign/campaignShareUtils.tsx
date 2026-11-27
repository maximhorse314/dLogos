import { MessageCircle, Share2 } from "lucide-react";

// Platform type
export type SharePlatform = "text" | "native" | "instagram" | "threads" | "whatsapp" | "x" | null;

// Tone type - 3 tones only
export type ToneId = "direct" | "rally" | "callout";

// Share message interface (matches database schema)
export interface CampaignShareMessage {
  platform: "x" | "whatsapp" | "threads" | "sms";
  message: string;
}

// Generic message templates using {{title}} and {{url}} placeholders
export const DEFAULT_SHARE_TEMPLATES: Record<ToneId, string> = {
  direct: "I signed \"{{title}}\" - Join me in demanding this conversation: {{url}}",
  rally: "I just joined others demanding coverage of {{title}}. When enough of us speak up, it becomes unavoidable: {{url}}",
  callout: "{{title}} deserves more attention.\n\nI'm calling on podcasts and voices to address this. Silence is a choice.\n\nWho are you calling out? {{url}}",
};

// Helper to generate message from template
export const generateMessageFromTemplate = (template: string, title: string, url: string): string => {
  return template.replace(/\{\{title\}\}/g, title).replace(/\{\{url\}\}/g, url);
};

// Message variants for random selection (generic templates)
export const TONE_MESSAGE_VARIANTS: Record<ToneId, ((url: string, title?: string) => string)[]> = {
  direct: [
    (url, title = "this petition") =>
      `I signed "${title}" - Join me in demanding this conversation: ${url}`,
  ],
  rally: [
    (url, title = "this petition") =>
      `I just joined others demanding coverage of ${title}. When enough of us speak up, it becomes unavoidable: ${url}`,
  ],
  callout: [
    (url, title = "this petition") =>
      `${title} deserves more attention.\n\nI'm calling on podcasts and voices to address this. Silence is a choice.\n\nWho are you calling out? ${url}`,
  ],
};

// Powerful message variants for final share modal (call-to-action focused)
export const FINAL_SHARE_MESSAGE_VARIANTS: Record<ToneId, ((url: string, title?: string) => string)[]> = {
  direct: [
    (url, title = "this petition") =>
      `I signed "${title}" - Join me in demanding this conversation: ${url}`,
  ],
  rally: [
    (url, title = "this petition") =>
      `I just joined others demanding coverage of ${title}. When enough of us speak up, it becomes unavoidable: ${url}`,
  ],
  callout: [
    (url, title = "this petition") =>
      `${title} deserves more attention.\n\nI'm calling on podcasts and voices to address this. Silence is a choice.\n\nWho are you calling out? ${url}`,
  ],
};

// Helper to get random message for final share modal
export const getFinalShareMessage = (toneId: ToneId, url: string, title?: string): string => {
  const variants = FINAL_SHARE_MESSAGE_VARIANTS[toneId];
  const randomIndex = Math.floor(Math.random() * variants.length);
  return variants[randomIndex](url, title);
};

// Helper to get random message for tone
export const getRandomMessage = (toneId: ToneId, url: string, title?: string): string => {
  const variants = TONE_MESSAGE_VARIANTS[toneId];
  const randomIndex = Math.floor(Math.random() * variants.length);
  return variants[randomIndex](url, title);
};

// Tone options for UI rendering (3 tones only)
export const TONE_OPTIONS: { id: ToneId; label: string; emoji: string }[] = [
  { id: "direct", label: "Direct", emoji: "📢" },
  { id: "rally", label: "Rally", emoji: "✊" },
  { id: "callout", label: "Callout", emoji: "🎯" },
];

// Icon components
export const TextIcon = () => (
  <MessageCircle className="w-5 h-5" />
);

export const ShareIcon = () => (
  <Share2 className="w-5 h-5" />
);

export const InstagramIcon = ({ className = "w-5 h-5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor">
    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
  </svg>
);

export const ThreadsIcon = ({ className = "w-5 h-5" }: { className?: string }) => (
  <svg viewBox="0 0 192 192" className={className} fill="currentColor">
    <path d="M141.537 88.9883C140.71 88.5919 139.87 88.2104 139.019 87.8451C137.537 60.5382 122.616 44.905 97.5619 44.745C97.4484 44.7443 97.3355 44.7443 97.222 44.7443C82.2364 44.7443 69.7731 51.1409 62.102 62.7807L75.881 72.2328C81.6116 63.5383 90.6052 61.6848 97.2286 61.6848C97.3051 61.6848 97.3819 61.6848 97.4576 61.6855C105.707 61.7381 111.932 64.1366 115.961 68.814C118.893 72.2193 120.854 76.925 121.825 82.8638C114.511 81.6207 106.601 81.2385 98.145 81.7233C74.3247 83.0954 59.0111 96.9879 60.0396 116.292C60.5615 126.084 65.4397 134.508 73.775 140.011C80.8224 144.663 89.899 146.938 99.3323 146.423C111.79 145.74 121.563 140.987 128.381 132.296C133.559 125.696 136.834 117.143 138.28 106.366C144.217 109.949 148.617 114.664 151.047 120.332C155.179 129.967 155.42 145.8 142.501 158.708C131.182 170.016 117.576 174.908 97.0135 175.059C74.2042 174.89 56.9538 167.575 45.7381 153.317C35.2355 139.966 29.8077 120.682 29.6052 96C29.8077 71.3178 35.2355 52.0336 45.7381 38.6827C56.9538 24.4249 74.2039 17.11 97.0132 16.9405C119.988 17.1113 137.539 24.4614 149.184 38.788C154.894 45.8136 159.199 54.6488 162.037 64.9503L178.184 60.6422C174.744 47.9622 169.331 37.0357 161.965 27.974C147.036 9.60668 125.202 0.195148 97.0695 0H96.9569C68.8816 0.19447 47.2921 9.6418 32.7883 28.0793C19.8819 44.4864 13.2244 67.3157 13.0007 95.9325L13 96L13.0007 96.0675C13.2244 124.684 19.8819 147.514 32.7883 163.921C47.2921 182.358 68.8816 191.806 96.9569 192H97.0695C122.03 191.827 139.624 185.292 154.118 170.811C173.081 151.866 172.51 128.119 166.26 113.541C161.776 103.087 153.227 94.5962 141.537 88.9883ZM98.4405 129.507C88.0005 130.095 77.1544 125.409 76.6196 115.372C76.2232 107.93 81.9158 99.626 99.0812 98.6368C101.047 98.5234 102.976 98.468 104.871 98.468C111.106 98.468 116.939 99.0737 122.242 100.233C120.264 124.935 108.662 128.946 98.4405 129.507Z" />
  </svg>
);

export const WhatsAppIcon = ({ className = "w-5 h-5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M17.415 14.382c-.298-.149-1.759-.867-2.031-.967-.272-.099-.47-.148-.669.15-.198.296-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.1-.198.05-.371-.025-.52-.074-.149-.669-1.612-.916-2.207-.241-.579-.486-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.57-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0011.992 0C5.438 0 .102 5.335.1 11.892c-.001 2.096.546 4.142 1.588 5.945L0 24l6.304-1.654a11.882 11.882 0 005.684 1.448h.005c6.554 0 11.89-5.335 11.892-11.893a11.821 11.821 0 00-3.48-8.413z"
    />
  </svg>
);

export const XIcon = ({ className = "w-5 h-5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);

// Share platforms config
export const SHARE_PLATFORMS = [
  {
    id: "whatsapp" as SharePlatform,
    label: "WhatsApp",
    icon: WhatsAppIcon,
    color: "text-green-500",
    bgHover: "hover:bg-green-50 dark:hover:bg-green-950/30",
    bgColor: "bg-green-50 dark:bg-green-950/30",
  },
  {
    id: "text" as SharePlatform,
    label: "Text",
    icon: TextIcon,
    color: "text-blue-600 dark:text-blue-400",
    bgHover: "hover:bg-blue-50 dark:hover:bg-blue-950/30",
    bgColor: "bg-blue-50 dark:bg-blue-950/30",
  },
  {
    id: "x" as SharePlatform,
    label: "X",
    icon: XIcon,
    color: "text-gray-900 dark:text-white",
    bgHover: "hover:bg-gray-100 dark:hover:bg-gray-800",
    bgColor: "bg-gray-100 dark:bg-gray-800",
  },
  {
    id: "threads" as SharePlatform,
    label: "Threads",
    icon: ThreadsIcon,
    color: "text-gray-900 dark:text-white",
    bgHover: "hover:bg-gray-100 dark:hover:bg-gray-800",
    bgColor: "bg-gray-100 dark:bg-gray-800",
  },
  {
    id: "instagram" as SharePlatform,
    label: "Instagram",
    icon: InstagramIcon,
    color: "text-pink-600 dark:text-pink-400",
    bgHover: "hover:bg-pink-50 dark:hover:bg-pink-950/30",
    bgColor: "bg-pink-50 dark:bg-pink-950/30",
  },
  {
    id: "native" as SharePlatform,
    label: "More",
    icon: ShareIcon,
    color: "text-purple-600 dark:text-purple-400",
    bgHover: "hover:bg-purple-50 dark:hover:bg-purple-950/30",
    bgColor: "bg-purple-50 dark:bg-purple-950/30",
  },
];

// Generate share text based on platform and tone
export const getShareText = (
  platform: SharePlatform,
  toneId: ToneId,
  shareUrl: string,
  title?: string
): string => {
  const baseMessage = getRandomMessage(toneId, shareUrl, title);

  switch (platform) {
    case "x":
      return `${baseMessage}\n\nPowered by @dlogosxyz`;
    case "instagram":
      // Remove URL from Instagram (can't click links) and add hashtags
      const instagramMessage = getRandomMessage(toneId, "", title).replace(/: $/, "");
      return `${instagramMessage}\n\nLink in bio or search "dLogos"\n\n#JusticeForAll #Petition #Accountability\n\nPowered by @dlogosxyz`;
    case "threads":
      return `${baseMessage}\n\nPowered by @dlogosxyz`;
    case "text":
    case "whatsapp":
    case "native":
    default:
      return baseMessage;
  }
};

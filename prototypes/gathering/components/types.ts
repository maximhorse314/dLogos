export type Guest = "A" | "B";

export type TopicTarget = Guest | "both";

export interface GatheringSpeaker {
  name: string;
  shortName: string;
  image: string; // public-path image
  /** One-line role/framing under the hero avatar. */
  roleLine: string;
  perspectiveKicker: string;
  perspective: string[];
}

export interface GatheringTopic {
  id: string;
  type: "topic" | "question";
  text: string;
  votes: number;
  target: TopicTarget;
}

export interface GatheringAttendee {
  id: string;
  name: string;
  handle: string; // includes leading "@"
  initials: string;
  avatar?: string;
  /** Where they're traveling from, shown as a chip. */
  from?: string;
  comment?: string;
  whenLabel: string;
  /** Seat number, when they claimed one (vs. livestream). */
  seat?: number;
  livestream?: boolean;
}

export interface ScheduleStop {
  time: string;
  title: string;
  body: string;
}

export interface GatheringDetail {
  label: string;
  value: string;
}

export interface RelatedGathering {
  id: string;
  nameA: string;
  imageA: string;
  nameB: string;
  imageB: string;
  locationLine: string;
  topicLine: string;
  seatsText: string;
}

export interface GatheringData {
  id: string;
  eyebrow: string;
  /** "Speaker A × Speaker B" for share copy. */
  title: string;
  contextLine: string;
  dateLabel: string;
  timeLabel: string;
  capacity: number;
  seatsClaimed: number;
  livestreamCount: number;
  venue: {
    name: string;
    area: string;
    city: string;
    address: string;
    station: string;
    mapsQuery: string;
  };
  heroImage: string;
  settingImages: {
    grove: string;
    pavilion: string;
  };
  hook: string;
  settingParagraphs: string[];
  details: GatheringDetail[];
  schedule: ScheduleStop[];
  speakerA: GatheringSpeaker;
  speakerB: GatheringSpeaker;
  topics: GatheringTopic[];
  attendees: GatheringAttendee[];
  related: RelatedGathering[];
}

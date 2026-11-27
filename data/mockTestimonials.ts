export interface TestimonialData {
  id: string;
  avatar: string;
  name: string;
  title: string;
  quote: string;
}

export const mockTestimonials: TestimonialData[] = [
  {
    id: "1",
    avatar: "https://randomuser.me/api/portraits/men/32.jpg",
    name: "MARCUS WILLIAM",
    title: "The Startup Chronicles",
    quote: "dLogos completely changed how I think about audience engagement. My fans aren't just listeners anymore - they're co-creators.",
  },
  {
    id: "2",
    avatar: "https://randomuser.me/api/portraits/men/55.jpg",
    name: "DAVID PARK",
    title: "The Creative Economy",
    quote: "The engagement metrics we're seeing are incredible. Our community is more active and invested than ever before.",
  },
  {
    id: "3",
    avatar: "https://randomuser.me/api/portraits/women/44.jpg",
    name: "SARAH CHEN",
    title: "Culture Conversations Pod",
    quote: "Every nomination creates a ripple effect. Fans share, debate, rally - before the episode even exists.",
  },
];


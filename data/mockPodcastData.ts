import type { PodcastData, NomineeData, CommentAvatarData } from "@/types/podcast";

export const mockPodcastData: PodcastData[] = [
  {
    id: "1",
    title: "Tech Leadership Panel Discussion",
    subtitle: "Join leading tech executives for an insightful conversation",
    imageUrl: "/podcasts/this_past_weekend.webp",
    imageAlt: "Tech Leadership Panel",
    nominees: [
      {
        src: "/faces/sam_altman.jpg",
        alt: "Sam Altman",
        name: "Sam Altman"
      },
      {
        src: "/faces/obama.jpg",
        alt: "Obama", 
        name: "Obama"
      },
      {
        src: "/faces/gates.jpg",
        alt: "Bill Gates",
        name: "Bill Gates"
      },
      {
        src: "/faces/vitalik.jpg",
        alt: "Vitalik",
        name: "Vitalik"
      }
    ],
    comments: [
      {
        src: "/faces/fans_1.png",
        alt: "Commenter 1",
        name: "Commenter 1"
      },
      {
        src: "/faces/fans_2.png", 
        alt: "Commenter 2",
        name: "Commenter 2"
      },
      {
        src: "/faces/fans_3.png",
        alt: "Commenter 3", 
        name: "Commenter 3"
      },
      {
        src: "/faces/fans_4.png",
        alt: "Commenter 4",
        name: "Commenter 4"
      },
      {
        src: "/faces/fans_5.png",
        alt: "Commenter 5",
        name: "Commenter 5"
      },
    ],
    commentsCount: 729,
    votesCount: 3654,
    progressValue: 100,
    progressVariant: "gold",
    buttonText: "Vote Now"
  },
  {
    id: "2",
    title: "Climate Action Initiative",
    subtitle: "Join us in pushing for sustainable environmental policies",
    imageUrl: "/podcasts/the_daily.webp",
    imageAlt: "Climate Action Initiative",
    nominees: [
      {
        src: "/faces/greta.jpg",
        alt: "Greta Thunberg",
        name: "Greta Thunberg"
      },
      {
        src: "/faces/obama.jpg",
        alt: "Obama", 
        name: "Obama"
      },
      {
        src: "/faces/gates.jpg",
        alt: "Bill Gates",
        name: "Bill Gates"
      }
    ],
    comments: [
      {
        src: "/faces/john.jpg",
        alt: "John Doe",
        name: "John Doe"
      },
      {
        src: "/faces/beyonce.jpg", 
        alt: "Beyonce",
        name: "Beyonce"
      },
      {
        src: "/faces/michael.JPG",
        alt: "Michael", 
        name: "Michael"
      },
      {
        src: "/faces/bill.jpg",
        alt: "Bill",
        name: "Bill"
      }
    ],
    commentsCount: 456,
    votesCount: 2890,
    progressValue: 67,
    progressVariant: "gold",
    buttonText: "Join Discussion"
  },
  {
    id: "3",
    title: "AI and the Future of Work",
    subtitle: "Exploring how artificial intelligence will reshape our work lives",
    imageUrl: "/podcasts/lex_fridman_podcast.webp",
    imageAlt: "AI and the Future of Work",
    nominees: [
      {
        src: "/faces/sam_altman.jpg",
        alt: "Sam Altman",
        name: "Sam Altman"
      },
      {
        src: "/faces/gates.jpg",
        alt: "Bill Gates",
        name: "Bill Gates"
      },
      {
        src: "/faces/vitalik.jpg",
        alt: "Vitalik",
        name: "Vitalik"
      },
      {
        src: "/faces/obama.jpg",
        alt: "Obama", 
        name: "Obama"
      },
      {
        src: "/faces/greta.jpg",
        alt: "Greta Thunberg",
        name: "Greta Thunberg"
      }
    ],
    comments: [
      {
        src: "/faces/john.jpg",
        alt: "John Doe",
        name: "John Doe"
      },
      {
        src: "/faces/beyonce.jpg", 
        alt: "Beyonce",
        name: "Beyonce"
      },
      {
        src: "/faces/michael.JPG",
        alt: "Michael", 
        name: "Michael"
      },
      {
        src: "/faces/bill.jpg",
        alt: "Bill",
        name: "Bill"
      },
      {
        src: "/faces/obama.jpg",
        alt: "Obama",
        name: "Obama"
      },
      {
        src: "/faces/gates.jpg",
        alt: "Gates",
        name: "Gates"
      }
    ],
    commentsCount: 1203,
    votesCount: 5420,
    progressValue: 92,
    progressVariant: "gold",
    buttonText: "Participate"
  }
];

// Helper function to get podcast by ID
export const getPodcastById = (id: string): PodcastData | undefined => {
  return mockPodcastData.find(podcast => podcast.id === id);
};

// Helper function to get all podcasts
export const getAllPodcasts = (): PodcastData[] => {
  return mockPodcastData;
};

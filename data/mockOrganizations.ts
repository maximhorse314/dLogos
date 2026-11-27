export interface Organization {
  id: number;
  name: string;
  slug: string;
  tagline: string;
  description: string;
  logo: string;
  category: string;
  website: string;
  followers: number;
  activeCampaigns: number;
  totalImpact: string;
  founded: string;
  mission: string;
  recentCampaigns: Array<{
    id: number;
    title: string;
    description: string;
    supporters: number;
    goal: number;
    image?: string;
  }>;
  stats: {
    petitionsSupported: number;
    totalRaised: string;
    communitiesReached: number;
  };
}

export const mockOrganizations: Organization[] = [
  {
    id: 1,
    name: "Amnesty International",
    slug: "amnesty-international",
    tagline: "Fighting for human rights worldwide",
    description: "A global movement of more than 10 million people who campaign for a world where human rights are enjoyed by all.",
    logo: "/orgs/amnesty.png",
    category: "Human Rights",
    website: "https://www.amnesty.org",
    followers: 45230,
    activeCampaigns: 12,
    totalImpact: "$2.4M",
    founded: "1961",
    mission: "Amnesty International is a global movement of more than 10 million people in over 150 countries and territories who campaign to end abuses of human rights. We investigate and expose abuses, educate and mobilize the public, and help transform societies to create a safer, more just world.",
    recentCampaigns: [
      {
        id: 1,
        title: "End Unjust Detention",
        description: "Support prisoners of conscience worldwide",
        supporters: 15420,
        goal: 25000,
      },
      {
        id: 2,
        title: "Climate Justice Now",
        description: "Demanding action on climate change as a human rights issue",
        supporters: 23100,
        goal: 30000,
      },
    ],
    stats: {
      petitionsSupported: 127,
      totalRaised: "$2.4M",
      communitiesReached: 89,
    },
  },
  {
    id: 2,
    name: "Greenpeace",
    slug: "greenpeace",
    tagline: "Defending the natural world",
    description: "Independent campaigning organization that uses peaceful protest and creative communication to expose global environmental problems.",
    logo: "/orgs/greenpeace.jpg",
    category: "Environment",
    website: "https://www.greenpeace.org",
    followers: 52890,
    activeCampaigns: 18,
    totalImpact: "$3.8M",
    founded: "1971",
    mission: "Greenpeace is a global network of independent campaigning organizations that use peaceful protest and creative communication to expose global environmental problems and promote solutions that are essential to a green and peaceful future.",
    recentCampaigns: [
      {
        id: 3,
        title: "Protect Our Oceans",
        description: "Creating ocean sanctuaries to protect marine life",
        supporters: 34200,
        goal: 50000,
      },
      {
        id: 4,
        title: "Stop Deforestation",
        description: "End forest destruction for palm oil production",
        supporters: 28900,
        goal: 40000,
      },
    ],
    stats: {
      petitionsSupported: 203,
      totalRaised: "$3.8M",
      communitiesReached: 142,
    },
  },
  {
    id: 3,
    name: "Doctors Without Borders",
    slug: "doctors-without-borders",
    tagline: "Medical care where it's needed most",
    description: "International humanitarian organization providing medical assistance to people affected by conflict, epidemics, disasters, or exclusion from healthcare.",
    logo: "/orgs/doctors-without-borders.jpg",
    category: "Healthcare",
    website: "https://www.doctorswithoutborders.org",
    followers: 38450,
    activeCampaigns: 8,
    totalImpact: "$5.2M",
    founded: "1971",
    mission: "Doctors Without Borders/Médecins Sans Frontières (MSF) provides medical humanitarian assistance to people affected by conflict, epidemics, disasters, or exclusion from healthcare in over 70 countries.",
    recentCampaigns: [
      {
        id: 5,
        title: "Emergency Medical Relief",
        description: "Providing critical healthcare in crisis zones",
        supporters: 42100,
        goal: 60000,
      },
      {
        id: 6,
        title: "Vaccine Access Initiative",
        description: "Ensuring equitable access to life-saving vaccines",
        supporters: 31200,
        goal: 45000,
      },
    ],
    stats: {
      petitionsSupported: 89,
      totalRaised: "$5.2M",
      communitiesReached: 156,
    },
  },
  {
    id: 4,
    name: "Patagonia",
    slug: "patagonia",
    tagline: "We're in business to save our home planet",
    description: "Outdoor clothing company committed to environmental activism and sustainable business practices.",
    logo: "/orgs/patagonia.jpg",
    category: "Sustainability",
    website: "https://www.patagonia.com",
    followers: 67120,
    activeCampaigns: 15,
    totalImpact: "$4.5M",
    founded: "1973",
    mission: "Patagonia is in business to save our home planet. We aim to use the resources we have—our business, our investments, our voice and our imaginations—to do something about the climate crisis.",
    recentCampaigns: [
      {
        id: 7,
        title: "Protect Public Lands",
        description: "Defending national monuments and wilderness areas",
        supporters: 45600,
        goal: 60000,
      },
      {
        id: 8,
        title: "Regenerative Agriculture",
        description: "Supporting farmers who restore soil health",
        supporters: 28300,
        goal: 35000,
      },
    ],
    stats: {
      petitionsSupported: 167,
      totalRaised: "$4.5M",
      communitiesReached: 98,
    },
  },
  {
    id: 5,
    name: "TOMS",
    slug: "toms",
    tagline: "Improving lives through business",
    description: "Social enterprise committed to creating positive change through business, giving shoes, sight, water, safe birth, and kindness.",
    logo: "/orgs/toms.jpg",
    category: "Social Enterprise",
    website: "https://www.toms.com",
    followers: 34280,
    activeCampaigns: 10,
    totalImpact: "$3.1M",
    founded: "2006",
    mission: "TOMS is a social enterprise committed to creating positive change. With every product purchased, TOMS helps a person in need through giving partnerships.",
    recentCampaigns: [
      {
        id: 9,
        title: "Shoes for Better Tomorrows",
        description: "Providing shoes to children in need",
        supporters: 23400,
        goal: 30000,
      },
      {
        id: 10,
        title: "Clean Water Access",
        description: "Building water systems in underserved communities",
        supporters: 19800,
        goal: 25000,
      },
    ],
    stats: {
      petitionsSupported: 94,
      totalRaised: "$3.1M",
      communitiesReached: 67,
    },
  },
  {
    id: 6,
    name: "Center for Humane Technology",
    slug: "center-humane-technology",
    tagline: "Realigning technology with humanity",
    description: "Working to drive a comprehensive shift toward humane technology that supports our well-being, democracy, and shared information environment.",
    logo: "/orgs/center-humane-tech.jpg",
    category: "Technology Ethics",
    website: "https://www.humanetech.com",
    followers: 28950,
    activeCampaigns: 7,
    totalImpact: "$1.8M",
    founded: "2018",
    mission: "The Center for Humane Technology is dedicated to radically reimagining the digital infrastructure. Our mission is to drive a comprehensive shift toward humane technology that supports our well-being, democracy, and shared information environment.",
    recentCampaigns: [
      {
        id: 11,
        title: "Protect Kids Online",
        description: "Advocating for child safety in digital spaces",
        supporters: 32100,
        goal: 45000,
      },
      {
        id: 12,
        title: "Digital Wellness Education",
        description: "Teaching healthy technology habits in schools",
        supporters: 18700,
        goal: 25000,
      },
    ],
    stats: {
      petitionsSupported: 56,
      totalRaised: "$1.8M",
      communitiesReached: 43,
    },
  },
];

export const organizationCategories = [
  "All",
  "Human Rights",
  "Environment",
  "Healthcare",
  "Sustainability",
  "Social Enterprise",
  "Technology Ethics",
  "Education",
  "Animal Welfare",
];


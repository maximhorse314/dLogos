export interface BeneficiaryOrg {
  id: string;
  name: string;
  logo: string;
  category: string;
  mission: string;
  totalRaised: number;
}

export interface Pledge {
  id: string;
  amount: number;
  userId: string;
  userDisplayName: string;
  userAvatar: string;
  podcastId: string;
  podcastName: string;
  nominationId: string;
  nominationName: string;
  beneficiaries: Array<{
    orgId: string;
    orgName: string;
    allocation: number;
    amount: number;
  }>;
  message?: string;
  isPublic: boolean;
  createdAt: string;
}

export const formatCurrencyDetailed = (amount: number): string => {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
};

export const mockBeneficiaryOrgs: BeneficiaryOrg[] = [
  {
    id: "1",
    name: "Tech Education Alliance",
    logo: "https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=100&h=100&fit=crop&crop=face",
    category: "Education",
    mission: "Providing coding education to underserved communities worldwide",
    totalRaised: 250000
  },
  {
    id: "2", 
    name: "AI Safety Institute",
    logo: "https://images.unsplash.com/photo-1677442136019-21780ecad995?w=100&h=100&fit=crop",
    category: "Research",
    mission: "Advancing research in AI alignment and safety for humanity's benefit",
    totalRaised: 180000
  },
  {
    id: "3",
    name: "Digital Literacy Foundation",
    logo: "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=100&h=100&fit=crop",
    category: "Education", 
    mission: "Bridging the digital divide through technology access and training",
    totalRaised: 120000
  },
  {
    id: "4",
    name: "Open Source Collective",
    logo: "https://images.unsplash.com/photo-1556075798-4825dfaaf498?w=100&h=100&fit=crop",
    category: "Technology",
    mission: "Supporting open source projects and maintainer sustainability",
    totalRaised: 95000
  },
  {
    id: "5",
    name: "Youth Tech Mentorship",
    logo: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=100&h=100&fit=crop&crop=face",
    category: "Mentorship",
    mission: "Connecting young people with tech industry mentors and opportunities",
    totalRaised: 75000
  }
]; 

import React, { useState } from "react";
import { useRouter } from "next/router";
import Text from "@/components/ui/atoms/typography/Text";
import { Grid } from "@/components/ui/atoms/grid/Grid";
import { Avatar } from "@/components/ui/atoms/avatars/Avatar";
import { Tag } from "@/components/ui/atoms/tag/Tag";
import { Link } from "@/components/ui/atoms/typography/Link";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { mockOrganizations } from "@/data/mockOrganizations";
import Icon from "@/components/ui/atoms/icons/Icon";
import {
  Heart,
  Share,
  ExternalLink,
  Users,
  Target,
  DollarSign,
  Globe,
  Calendar,
  TrendingUp,
  ArrowLeft,
  Headphones,
  Sparkles,
} from "lucide-react";

const CampaignCard = ({ campaign, orgName }: { campaign: any; orgName: string }) => {
  const progress = (campaign.supporters / campaign.goal) * 100;

  return (
    <Card className="hover:border-purple-300 dark:hover:border-purple-600 transition-all cursor-pointer">
      <CardContent className="p-6">
        <div className="mb-4">
          <Text variant="h6" className="text-gray-900 dark:text-white mb-2">
            {campaign.title}
          </Text>
          <Text variant="bodyS" className="text-gray-600 dark:text-[#a89dba] line-clamp-2">
            {campaign.description}
          </Text>
        </div>

        <div className="space-y-3">
          <div className="flex justify-between items-center">
            <div>
              <Text variant="bodyM" className="text-gray-900 dark:text-white font-semibold">
                {campaign.supporters.toLocaleString()}
              </Text>
              <Text variant="caption" className="text-gray-500 dark:text-[#7e7287]">
                supporters
              </Text>
            </div>
            <div className="text-right">
              <Text variant="bodyM" className="text-gray-900 dark:text-white font-semibold">
                {campaign.goal.toLocaleString()}
              </Text>
              <Text variant="caption" className="text-gray-500 dark:text-[#7e7287]">
                goal
              </Text>
            </div>
          </div>

          <div className="w-full bg-gray-200 dark:bg-[#251d3a] rounded-full h-2.5">
            <div
              className="bg-purple-600 h-2.5 rounded-full transition-all"
              style={{ width: `${Math.min(progress, 100)}%` }}
            />
          </div>

          <div className="flex gap-2">
            <Button size="sm" className="flex-1 bg-purple-600 hover:bg-purple-700">
              Support
            </Button>
            <Button size="sm" variant="outline" className="flex-1">
              Share
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

const RecentActivityItem = ({ activity }: { activity: any }) => (
  <div className="flex items-start gap-3 pb-4 border-b border-gray-200 dark:border-[#251d3a] last:border-0">
    <Avatar
      src={activity.avatar}
      alt={activity.user}
      size="sm"
      variant="hexagon"
    />
    <div className="flex-1 min-w-0">
      <div className="mb-1">
        <Text variant="bodyS" className="text-gray-700 dark:text-[#a89dba]">
          <span className="font-semibold">{activity.user}</span>{" "}
          <span className="text-gray-500 dark:text-[#7e7287]">{activity.action}</span>
        </Text>
        <Text variant="bodyS" className="text-purple-600 dark:text-purple-400">
          {activity.target}
        </Text>
      </div>
      <Text variant="caption" className="text-gray-400 dark:text-[#635a6e]">
        {activity.time}
      </Text>
    </div>
  </div>
);

// Mock top supporters data
const mockTopSupporters = [
  {
    id: "supporter-1",
    name: "Sarah Chen",
    avatar: "/faces/fans_1.png",
    badge: "Top Contributor",
    totalContributions: 15,
    totalAmount: 8900
  },
  {
    id: "supporter-2",
    name: "Michael Rodriguez",
    avatar: "/faces/fans_2.png",
    badge: "Super Supporter",
    totalContributions: 12,
    totalAmount: 6700
  },
  {
    id: "supporter-3",
    name: "Emma Wilson",
    avatar: "/faces/fans_3.png",
    badge: "Top Advocate",
    totalContributions: 10,
    totalAmount: 5400
  },
  {
    id: "supporter-4",
    name: "James Kim",
    avatar: "/faces/fans_4.png",
    badge: "Most Active",
    totalContributions: 9,
    totalAmount: 4200
  },
  {
    id: "supporter-5",
    name: "Lisa Anderson",
    avatar: "/faces/fans_5.png",
    badge: "Community Leader",
    totalContributions: 8,
    totalAmount: 3800
  }
];

const formatNumber = (num: number) => {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toString();
};

export default function OrganizationDetailPage() {
  const router = useRouter();
  const { slug } = router.query;

  // Find organization by slug
  const organization = mockOrganizations.find((org) => org.slug === slug) || mockOrganizations[0];

  const [isFollowing, setIsFollowing] = useState(false);
  const [showAllSupporters, setShowAllSupporters] = useState(false);

  // Mock recent activity
  const recentActivity = [
    {
      id: 1,
      user: "Sarah Chen",
      action: "supported",
      target: organization.recentCampaigns[0]?.title || "a campaign",
      time: "2 hours ago",
      avatar: "/faces/fans_2.png",
    },
    {
      id: 2,
      user: "Mike Johnson",
      action: "shared",
      target: organization.recentCampaigns[1]?.title || "a campaign",
      time: "5 hours ago",
      avatar: "/faces/fans_3.png",
    },
    {
      id: 3,
      user: "Emma Wilson",
      action: "followed",
      target: organization.name,
      time: "1 day ago",
      avatar: "/faces/fans_4.png",
    },
  ];

  // Mock related organizations
  const relatedOrgs = mockOrganizations
    .filter((org) => org.category === organization.category && org.id !== organization.id)
    .slice(0, 3);

  return (
    <div className="min-h-screen">
      <Grid width="contained" className="py-8 gap-6">
        {/* Back Button */}
        <div className="col-span-12 mt-8">
          <Link href="/prototypes/organizations" variant="linkL" textClassName="text-gray-600 dark:text-[#a89dba] hover:text-purple-600 dark:hover:text-purple-400">
            <div className="flex items-center gap-2">
              <ArrowLeft className="w-4 h-4" />
              Back to Organizations
            </div>
          </Link>
        </div>

        {/* Organization Header */}
        <section className="col-span-12">
          <Card>
            <CardContent className="p-8">
              <div className="flex flex-col md:flex-row gap-6">
                <Avatar
                  src={organization.logo}
                  alt={organization.name}
                  size="xl"
                  variant="rounded"
                  className="rounded-xl mx-auto md:mx-0 w-24 h-24"
                />

                <div className="flex-1 space-y-4">
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-4 mb-2">
                      <div className="flex-1">
                        <Text variant="h3" className="text-gray-900 dark:text-white mb-2">
                          {organization.name}
                        </Text>
                        <Text variant="bodyL" className="text-gray-600 dark:text-[#a89dba]">
                          {organization.tagline}
                        </Text>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          variant={isFollowing ? "outline" : "default"}
                          onClick={() => setIsFollowing(!isFollowing)}
                          className="min-w-[120px]"
                        >
                          {isFollowing ? (
                            <>
                              <Heart className="w-4 h-4 mr-2 fill-current" />
                              Following
                            </>
                          ) : (
                            <>
                              <Heart className="w-4 h-4 mr-2" />
                              Follow
                            </>
                          )}
                        </Button>
                        <Button variant="outline" size="icon">
                          <Share className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 mb-4">
                      <Tag label={organization.category} variant="default" size="sm" />
                      <Badge className="bg-gray-100 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba] border-0 hover:bg-gray-100 dark:hover:bg-[#251d3a]">
                        <Calendar className="w-3 h-3 mr-1" />
                        Founded {organization.founded}
                      </Badge>
                    </div>

                    <Text variant="bodyM" className="text-gray-700 dark:text-[#a89dba] mb-4">
                      {organization.description}
                    </Text>

                    <a
                      href={organization.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 text-sm"
                    >
                      <Globe className="w-4 h-4" />
                      Visit Website
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  {/* Stats */}
                  <div className="grid grid-cols-3 gap-4 pt-4 border-t border-gray-200 dark:border-[#251d3a]">
                    <div className="text-center">
                      <Text variant="h5" className="text-gray-900 dark:text-white">
                        {organization.followers.toLocaleString()}
                      </Text>
                      <Text variant="caption" className="text-gray-500 dark:text-[#7e7287]">
                        Followers
                      </Text>
                    </div>
                    <div className="text-center">
                      <Text variant="h5" className="text-gray-900 dark:text-white">
                        {organization.activeCampaigns}
                      </Text>
                      <Text variant="caption" className="text-gray-500 dark:text-[#7e7287]">
                        Active Campaigns
                      </Text>
                    </div>
                    <div className="text-center">
                      <Text variant="h5" className="text-purple-600 dark:text-purple-400">
                        {organization.totalImpact}
                      </Text>
                      <Text variant="caption" className="text-gray-500 dark:text-[#7e7287]">
                        Total Impact
                      </Text>
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* Main Content */}
        <main className="col-span-12 lg:col-span-8 space-y-6">
          {/* Impact Stats */}
          <section>
            <Text variant="h5" className="text-gray-900 dark:text-white mb-4">
              Impact Metrics
            </Text>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card className="hover:border-purple-300 dark:hover:border-purple-600 transition-all">
                <CardContent className="p-6 text-center">
                  <div className="flex justify-center mb-2">
                    <div className="p-3 bg-purple-100 dark:bg-purple-950/30 rounded-full">
                      <Target className="w-6 h-6 text-purple-600 dark:text-purple-400" />
                    </div>
                  </div>
                  <Text variant="h5" className="text-gray-900 dark:text-white mb-1">
                    {organization.stats.petitionsSupported}
                  </Text>
                  <Text variant="bodyS" className="text-gray-500 dark:text-[#7e7287]">
                    Projects Completed
                  </Text>
                </CardContent>
              </Card>

              <Card className="hover:border-purple-300 dark:hover:border-purple-600 transition-all">
                <CardContent className="p-6 text-center">
                  <div className="flex justify-center mb-2">
                    <div className="p-3 bg-green-100 dark:bg-green-950/30 rounded-full">
                      <DollarSign className="w-6 h-6 text-green-600 dark:text-green-400" />
                    </div>
                  </div>
                  <Text variant="h5" className="text-gray-900 dark:text-white mb-1">
                    {organization.stats.totalRaised}
                  </Text>
                  <Text variant="bodyS" className="text-gray-500 dark:text-[#7e7287]">
                    Total Raised
                  </Text>
                </CardContent>
              </Card>

              <Card className="hover:border-purple-300 dark:hover:border-purple-600 transition-all">
                <CardContent className="p-6 text-center">
                  <div className="flex justify-center mb-2">
                    <div className="p-3 bg-blue-100 dark:bg-blue-950/30 rounded-full">
                      <Headphones className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                    </div>
                  </div>
                  <Text variant="h5" className="text-gray-900 dark:text-white mb-1">
                    {organization.stats.communitiesReached}
                  </Text>
                  <Text variant="bodyS" className="text-gray-500 dark:text-[#7e7287]">
                    Podcasts Sponsored
                  </Text>
                </CardContent>
              </Card>
            </div>
          </section>

          {/* Active Campaigns */}
          <section>
            <div className="flex items-center justify-between mb-4">
              <Text variant="h5" className="text-gray-900 dark:text-white">
                Active Campaigns
              </Text>
              <Link href="#" variant="linkS" textClassName="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300">
                View All →
              </Link>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {organization.recentCampaigns.map((campaign) => (
                <CampaignCard
                  key={campaign.id}
                  campaign={campaign}
                  orgName={organization.name}
                />
              ))}
            </div>
          </section>

          {/* About */}
          <section>
            <Card>
              <CardContent className="p-6">
                <Text variant="h5" className="text-gray-900 dark:text-white mb-4">
                  About {organization.name}
                </Text>
                <Text variant="bodyM" className="text-gray-700 dark:text-[#a89dba] leading-relaxed">
                  {organization.mission}
                </Text>
              </CardContent>
            </Card>
          </section>

          {/* Related Organizations */}
          {relatedOrgs.length > 0 && (
            <section>
              <Text variant="h5" className="text-gray-900 dark:text-white mb-4">
                Similar Organizations
              </Text>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {relatedOrgs.map((org) => (
                  <Link key={org.id} href={`/prototypes/organization-detail?slug=${org.slug}`}>
                    <Card className="hover:border-purple-300 dark:hover:border-purple-600 transition-all cursor-pointer h-full">
                      <CardContent className="p-4">
                        <div className="flex items-center gap-3 mb-2">
                          <Avatar
                            src={org.logo}
                            alt={org.name}
                            size="md"
                            variant="rounded"
                            className="rounded"
                          />
                          <div className="flex-1 min-w-0">
                            <Text variant="bodyM" className="text-gray-900 dark:text-white font-semibold truncate">
                              {org.name}
                            </Text>
                            <Text variant="caption" className="text-gray-500 dark:text-[#7e7287] truncate">
                              {org.followers.toLocaleString()} followers
                            </Text>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </main>

        {/* Right Sidebar */}
        <aside className="col-span-12 lg:col-span-4 space-y-6">
          {/* Top Supporters */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                Top Supporters
              </CardTitle>
        
            </CardHeader>
            <CardContent className="space-y-3">
              {(showAllSupporters ? mockTopSupporters : mockTopSupporters.slice(0, 3)).map((supporter) => (
                <div key={supporter.id} className="flex items-center gap-3 p-2 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
                  <Avatar
                    src={supporter.avatar}
                    alt={supporter.name}
                    size="md"
                    variant="hexagon"
                  />
                  <div className="flex-1 min-w-0">
                    <Text variant="bodyS" className="text-gray-900 dark:text-white font-semibold">
                      {supporter.name}
                    </Text>
                    <Text variant="caption" className="text-gray-600 dark:text-[#a89dba]">
                      {supporter.totalContributions} contributions • ${formatNumber(supporter.totalAmount)}
                    </Text>
                  </div>
                  <Badge variant="secondary" className="text-xs">
                    {supporter.badge}
                  </Badge>
                </div>
              ))}
              {mockTopSupporters.length > 3 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300"
                  onClick={() => setShowAllSupporters(!showAllSupporters)}
                >
                  {showAllSupporters ? "Show Less" : `View All (${mockTopSupporters.length})`}
                </Button>
              )}
            </CardContent>
          </Card>

          {/* Recent Activity */}
          <Card>
            <CardContent className="p-6">
              <Text variant="h6" className="text-gray-900 dark:text-white mb-4">
                Recent Activity
              </Text>
              <div className="space-y-4">
                {recentActivity.map((activity) => (
                  <RecentActivityItem key={activity.id} activity={activity} />
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Quick Actions */}
          {/* <Card>
            <CardContent className="p-6 space-y-3">
              <Text variant="h6" className="text-gray-900 dark:text-white mb-4">
                Get Involved
              </Text>
              <Button className="w-full justify-start" variant="outline">
                <Target className="w-4 h-4 mr-2" />
                Start a Campaign
              </Button>
              <Button className="w-full justify-start" variant="outline">
                <Users className="w-4 h-4 mr-2" />
                Join Community
              </Button>
              <Button className="w-full justify-start" variant="outline">
                <Share className="w-4 h-4 mr-2" />
                Share Organization
              </Button>
            </CardContent>
          </Card> */}
        </aside>
      </Grid>
    </div>
  );
}


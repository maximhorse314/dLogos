import React, { useState } from "react";
import { useRouter } from "next/router";
import Text from "@/components/ui/atoms/typography/Text";
import { Grid } from "@/components/ui/atoms/grid/Grid";
import { Avatar } from "@/components/ui/atoms/avatars/Avatar";
import { Tag } from "@/components/ui/atoms/tag/Tag";
import { Link } from "@/components/ui/atoms/typography/Link";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TooltipProvider } from "@/components/ui/tooltip";
import { FavoriteButton } from "@/components/FavoriteButton";
import { mockOrganizations, organizationCategories } from "@/data/mockOrganizations";
import Icon from "@/components/ui/atoms/icons/Icon";
import { Search, Users, TrendingUp, Heart } from "lucide-react";

const OrganizationCard = ({ org }: { org: typeof mockOrganizations[0] }) => {
  const router = useRouter();
  const [isFollowing, setIsFollowing] = useState(false);
  const [isFavorited, setIsFavorited] = useState(false);

  const handleFavoriteClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsFavorited(!isFavorited);
  };

  const handleCardClick = () => {
    router.push(`/prototypes/organization-detail?slug=${org.slug}`);
  };

  return (
    <Card 
      className="hover:border-purple-300 dark:hover:border-purple-600 transition-all cursor-pointer h-full flex flex-col relative"
      onClick={handleCardClick}
    >
      <CardContent className="p-6 flex flex-col flex-1">
        <div className="absolute top-4 right-4 z-10">
          <TooltipProvider delayDuration={0}>
            <FavoriteButton
              handleClick={handleFavoriteClick}
              isLoading={false}
              isFavorited={isFavorited}
            />
          </TooltipProvider>
        </div>
        <div className="flex items-start gap-4 mb-4">
          <Avatar
            src={org.logo}
            alt={org.name}
            size="lg"
            variant="rounded"
            className="rounded-lg"
          />
          <div className="flex-1 min-w-0">
            <Text variant="h6" className="text-gray-900 dark:text-white mb-1 truncate">
              {org.name}
            </Text>
            <Text variant="bodyS" className="text-gray-500 dark:text-[#7e7287] mb-2">
              {org.tagline}
            </Text>
            <Tag label={org.category} variant="default" size="sm" />
          </div>
        </div>

        <Text variant="bodyS" className="text-gray-600 dark:text-[#a89dba] mb-4 line-clamp-2">
          {org.description}
        </Text>

        <div className="grid grid-cols-3 gap-3 mb-6 flex-1">
          <div className="text-center">
            <Text variant="bodyM" className="text-gray-900 dark:text-white font-semibold">
              {org.followers.toLocaleString()}
            </Text>
            <Text variant="caption" className="text-gray-500 dark:text-[#7e7287]">
              Followers
            </Text>
          </div>
          <div className="text-center">
            <Text variant="bodyM" className="text-gray-900 dark:text-white font-semibold">
              {org.activeCampaigns}
            </Text>
            <Text variant="caption" className="text-gray-500 dark:text-[#7e7287]">
              Campaigns
            </Text>
          </div>
          <div className="text-center">
            <Text variant="bodyM" className="text-purple-600 dark:text-purple-400 font-semibold">
              {org.totalImpact}
            </Text>
            <Text variant="caption" className="text-gray-500 dark:text-[#7e7287]">
              Impact
            </Text>
          </div>
        </div>

        <div className="flex gap-3 mt-auto">
          <Button 
            className="w-full flex-1" 
            variant="outline"
            onClick={(e) => {
              e.stopPropagation();
              handleCardClick();
            }}
          >
            View
          </Button>
          <Button
            className="flex-1 bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-500 hover:to-yellow-600 text-gray-900 font-semibold"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            Pledge
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

const FeaturedCampaignCard = ({ campaign, orgName, orgLogo }: { campaign: any; orgName: string; orgLogo: string }) => {
  const progress = (campaign.supporters / campaign.goal) * 100;

  return (
    <Card className="hover:border-purple-300 dark:hover:border-purple-600 transition-all cursor-pointer">
      <CardContent className="p-6">
        <div className="flex items-start gap-3 mb-4">
          <Avatar
            src={orgLogo}
            alt={orgName}
            size="sm"
            variant="rounded"
            className="rounded"
          />
          <div className="flex-1 min-w-0">
            <Text variant="bodyS" className="text-gray-500 dark:text-[#7e7287] mb-1">
              {orgName}
            </Text>
            <Text variant="h6" className="text-gray-900 dark:text-white mb-2">
              {campaign.title}
            </Text>
            <Text variant="bodyS" className="text-gray-600 dark:text-[#a89dba] line-clamp-2">
              {campaign.description}
            </Text>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex justify-between items-center">
            <Text variant="bodyS" className="text-gray-900 dark:text-white font-semibold">
              {campaign.supporters.toLocaleString()} supporters
            </Text>
            <Text variant="bodyS" className="text-gray-500 dark:text-[#7e7287]">
              Goal: {campaign.goal.toLocaleString()}
            </Text>
          </div>
          <div className="w-full bg-gray-200 dark:bg-[#251d3a] rounded-full h-2">
            <div
              className="bg-purple-600 h-2 rounded-full transition-all"
              style={{ width: `${Math.min(progress, 100)}%` }}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default function OrganizationsPage() {
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");

  const filteredOrganizations = mockOrganizations.filter((org) => {
    const matchesCategory = selectedCategory === "All" || org.category === selectedCategory;
    const matchesSearch = org.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         org.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const featuredCampaigns = mockOrganizations
    .flatMap((org) =>
      org.recentCampaigns.map((campaign) => ({
        ...campaign,
        orgName: org.name,
        orgLogo: org.logo,
      }))
    )
    .sort((a, b) => b.supporters - a.supporters)
    .slice(0, 3);

  const statsData = [
    { label: "Organizations", value: mockOrganizations.length.toString(), icon: "briefcase" },
    { label: "Total Followers", value: `${Math.round(mockOrganizations.reduce((sum, org) => sum + org.followers, 0) / 1000)}K`, icon: "users" },
    { label: "Active Campaigns", value: mockOrganizations.reduce((sum, org) => sum + org.activeCampaigns, 0).toString(), icon: "trending-up" },
    { label: "Total Impact", value: "$20.8M", icon: "heart" },
  ];

  return (
    <div className="min-h-screen">
      <Grid width="contained" className="py-8 gap-6">
        {/* Hero Section */}
        <header className="col-span-12 text-center space-y-6 py-16 px-4">
          <Text variant="h2" className="text-gray-900 dark:text-white max-w-2xl mx-auto">
          Leading organizations turning dialogue into real-world impact
          </Text>
          <Text variant="bodyL" className="text-gray-600 dark:text-[#a89dba] max-w-2xl mx-auto">
            Support verified partners who make dialogue have real impact. Follow organizations, join campaigns, and be part of meaningful change.
          </Text>
        </header>

        {/* Stats Section */}
        <section className="col-span-12 grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {statsData.map((stat, index) => (
            <Card key={index} className="hover:border-purple-300 dark:hover:border-purple-600 transition-all">
              <CardContent className="p-6 text-center">
                <Text variant="h4" className="text-gray-900 dark:text-white mb-1">
                  {stat.value}
                </Text>
                <Text variant="bodyS" className="text-gray-500 dark:text-[#7e7287]">
                  {stat.label}
                </Text>
              </CardContent>
            </Card>
          ))}
        </section>

        {/* Search and Filter */}
        <section className="col-span-12 space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
            <Input
              placeholder="Search organizations..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>

          <div className="flex gap-2 overflow-x-auto pb-2">
            {organizationCategories.map((category) => (
              <button
                key={category}
                onClick={() => setSelectedCategory(category)}
                className={`px-4 py-2 rounded-full text-sm font-medium transition-all whitespace-nowrap ${
                  selectedCategory === category
                    ? "bg-purple-600 hover:bg-purple-700 text-white"
                    : "bg-white dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba] hover:bg-gray-100 dark:hover:bg-[#3a3152] border border-gray-200 dark:border-[#3a3152]"
                }`}
              >
                {category}
              </button>
            ))}
          </div>
        </section>

        {/* Featured Campaigns */}
        <section className="col-span-12 space-y-4">
          <div className="flex items-center justify-between">
            <Text variant="h4" className="text-gray-900 dark:text-white">
              Featured Campaigns
            </Text>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {featuredCampaigns.map((campaign) => (
              <FeaturedCampaignCard
                key={campaign.id}
                campaign={campaign}
                orgName={campaign.orgName}
                orgLogo={campaign.orgLogo}
              />
            ))}
          </div>
        </section>

        {/* Organizations Grid */}
        <section className="col-span-12 space-y-4">
          <div className="flex items-center justify-between">
            <Text variant="h4" className="text-gray-900 dark:text-white">
              {selectedCategory === "All" ? "All Organizations" : `${selectedCategory} Organizations`}
            </Text>
            <Text variant="bodyS" className="text-gray-500 dark:text-[#7e7287]">
              {filteredOrganizations.length} {filteredOrganizations.length === 1 ? "organization" : "organizations"}
            </Text>
          </div>

          {filteredOrganizations.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredOrganizations.map((org) => (
                <div key={org.id}>
                  <OrganizationCard org={org} />
                </div>
              ))}
            </div>
          ) : (
            <Card>
              <CardContent className="p-12 text-center">
                <Text variant="bodyL" className="text-gray-500 dark:text-[#7e7287]">
                  No organizations found matching your criteria.
                </Text>
              </CardContent>
            </Card>
          )}
        </section>

        {/* Call to Action */}
        <section className="col-span-12 mt-8">
          <Card className="bg-gradient-to-r from-purple-50 to-indigo-50 dark:from-purple-950/20 dark:to-indigo-950/20 border-purple-200 dark:border-purple-800">
            <CardContent className="p-12 text-center">
              <Text variant="h4" className="text-gray-900 dark:text-white mb-4">
                Don&apos;t see your organization?
              </Text>
              <Text variant="bodyL" className="text-gray-600 dark:text-[#a89dba] mb-6 max-w-2xl mx-auto">
                Help us expand our directory. Submit your organization to connect with supporters and amplify your impact.
              </Text>
              <Button size="lg" className="bg-purple-600 hover:bg-purple-700">
                Submit Organization
              </Button>
            </CardContent>
          </Card>
        </section>
      </Grid>
    </div>
  );
}


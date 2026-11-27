import React, { useState, useEffect } from "react";
import Head from "next/head";
import { useRouter } from "next/router";
import { useMetrics } from "@/hooks/useMetrics";
import { NorthStarMetric } from "@/components/metrics/NorthStarMetric";
import { TopPetitionsTable } from "@/components/metrics/TopPetitionsTable";
import { StatsOverview } from "@/components/metrics/StatsOverview";
import { SignaturesChart } from "@/components/metrics/SignaturesChart";
import { ReloadIcon } from "@radix-ui/react-icons";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { frontendAuthService } from "@/services/frontendAuthService";
import { isDLogosEmail } from "@/utils/utils";

export default function MetricsPage() {
  const { metrics, isLoading: isAutoLoading, isError, refresh } = useMetrics();
  const [isManuallyRefreshing, setIsManuallyRefreshing] = useState(false);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const router = useRouter();
  
  // Check if user is authorized to view this page
  useEffect(() => {
    const checkAuth = async () => {
      try {
        setIsCheckingAuth(true);
        const { data } = await frontendAuthService.getSession();
        const isAuthorized = isDLogosEmail(data.session?.user?.email);
        
        if (!isAuthorized) {
          router.push("/");
        } else {
          setIsAuthorized(true);
        }
      } catch (error) {
        console.error("Error checking authorization:", error);
        router.push("/");
      } finally {
        setIsCheckingAuth(false);
      }
    };
    
    checkAuth();
  }, [router]);
  
  // Combine both loading states
  const isLoading = isAutoLoading || isManuallyRefreshing;

  const handleRefresh = async () => {
    try {
      setIsManuallyRefreshing(true);
      await refresh();
    } catch (error) {
      console.error("Error refreshing metrics:", error);
    } finally {
      setIsManuallyRefreshing(false);
    }
  };

  if (isCheckingAuth) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen">
        <ReloadIcon className="h-10 w-10 animate-spin mb-4" />
        <p className="text-muted-foreground">Checking authorization...</p>
      </div>
    );
  }

  if (!isAuthorized) {
    return null; // Will redirect in useEffect
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen">
        <div className="text-center">
          <h2 className="text-2xl font-bold mb-4 text-red-500">Error Loading Metrics</h2>
          <p className="text-muted-foreground mb-6">
            There was a problem loading the analytics data.
          </p>
          <Button onClick={handleRefresh}>Try Again</Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <Head>
        <title> Metrics Dashboard</title>
        <meta name="robots" content="noindex,nofollow" />
      </Head>

      <div className="container mx-auto py-8 px-4">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-bold">dLogos Analytics Dashboard</h1>
          <Button 
            variant="outline" 
            size="sm" 
            onClick={handleRefresh} 
            disabled={isLoading}
          >
            {isLoading ? (
              <>
                <ReloadIcon className="mr-2 h-4 w-4 animate-spin" />
                Updating...
              </>
            ) : (
              <>
                <RefreshCw className="mr-2 h-4 w-4" />
                Refresh
              </>
            )}
          </Button>
        </div>

        {isLoading && !metrics ? (
          <div className="flex flex-col items-center justify-center min-h-[60vh]">
            <ReloadIcon className="h-10 w-10 animate-spin mb-4" />
            <p className="text-muted-foreground">Loading analytics data...</p>
          </div>
        ) : metrics ? (
          <div className="space-y-8">
            {/* North Star Metric */}
            <div className="max-w-3xl mx-auto">
              <NorthStarMetric
                current={metrics.totalSignatures}
                target={metrics.targetSignatures}
              />
            </div>

            {/* Stats Overview */}
            <div>
              <h2 className="text-2xl font-bold mb-4">Platform Overview</h2>
              <StatsOverview
                totalUsers={metrics.totalUsers}
                uniqueSigners={metrics.uniqueSigners}
                totalPetitions={metrics.totalPetitions}
                profileVisits={metrics.profileVisits}
                totalAmount={metrics.totalAmount}
              />
            </div>

            {/* Charts and Tables */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {/* Signatures Chart */}
              <SignaturesChart data={metrics.chartData} />

              {/* Top Petitions Table */}
              <TopPetitionsTable petitions={metrics.topPetitions} />
            </div>

            {/* Last updated timestamp */}
            <div className="text-sm text-muted-foreground text-right">
              Last updated: {new Date(metrics.lastUpdated).toLocaleString()}
            </div>
          </div>
        ) : null}
      </div>
    </>
  );
} 

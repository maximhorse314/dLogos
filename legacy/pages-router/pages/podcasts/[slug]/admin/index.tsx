import React, { useState, useEffect } from "react";
import { GetStaticProps, GetStaticPaths } from "next";
import { useRouter } from "next/router";
import Head from "next/head";
import { loadPodcastBySlug } from "@/lib/load-podcasts";
import { Podcast } from "@/interfaces/podcast";
import { sanitizeForSerialization } from "@/utils/utils";
import { HostDashboard } from "@/components/podcast/HostDashboard";
import { Button } from "@/components/ui/atoms/button/Button";
import { Input } from "@/components/ui/input";
import { Lock } from "lucide-react";

const ADMIN_PASSWORD = "AGI2032";

interface PodcastAdminPageProps {
  initialPodcast: Podcast;
}

export default function PodcastAdminPage({ initialPodcast }: PodcastAdminPageProps) {
  const router = useRouter();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  // Check for password in URL or sessionStorage on mount
  useEffect(() => {
    // Check URL query param first
    const urlPassword = router.query.password as string;
    if (urlPassword === ADMIN_PASSWORD) {
      setIsAuthenticated(true);
      // Store in sessionStorage so it persists during session
      sessionStorage.setItem("podcast_admin_auth", "true");
      // Remove password from URL for security
      const { password: _, ...restQuery } = router.query;
      router.replace({ pathname: router.pathname, query: restQuery }, undefined, { shallow: true });
    } else {
      // Check sessionStorage
      const storedAuth = sessionStorage.getItem("podcast_admin_auth");
      if (storedAuth === "true") {
        setIsAuthenticated(true);
      }
    }
    setIsLoading(false);
  }, [router.query.password]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password === ADMIN_PASSWORD) {
      setIsAuthenticated(true);
      sessionStorage.setItem("podcast_admin_auth", "true");
      setError("");
    } else {
      setError("Incorrect password");
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-white dark:bg-[#0A0A0A] flex items-center justify-center">
        <div className="animate-pulse text-gray-500">Loading...</div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <Head>
          <title>Host Dashboard - {initialPodcast.name}</title>
          <meta name="robots" content="noindex, nofollow" />
        </Head>
        <div className="min-h-screen bg-white dark:bg-[#0A0A0A] flex items-center justify-center px-4">
          <div className="w-full max-w-sm">
            <div className="text-center mb-8">
              <div className="w-16 h-16 rounded-2xl bg-gray-100 dark:bg-gray-800 flex items-center justify-center mx-auto mb-4">
                <Lock className="w-8 h-8 text-gray-400" />
              </div>
              <h1 className="text-2xl font-semibold text-gray-900 dark:text-white mb-2">
                Host Dashboard
              </h1>
              <p className="text-gray-500 dark:text-gray-400">
                Enter password to access the dashboard for {initialPodcast.name}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full h-12 text-center text-lg"
                  autoFocus
                />
                {error && (
                  <p className="text-sm text-red-500 mt-2 text-center">{error}</p>
                )}
              </div>
              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="w-full"
              >
                Access Dashboard
              </Button>
            </form>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <Head>
        <title>Host Dashboard - {initialPodcast.name}</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <HostDashboard podcast={initialPodcast} />
    </>
  );
}

export const getStaticProps: GetStaticProps = async ({ params }) => {
  const { slug } = params || {};

  try {
    const podcast = await loadPodcastBySlug(slug as string);

    if (!podcast || !podcast.name) {
      return {
        notFound: true,
      };
    }

    const sanitizedPodcast = sanitizeForSerialization(podcast);

    return {
      props: {
        initialPodcast: sanitizedPodcast,
      },
      revalidate: 300,
    };
  } catch (error) {
    console.error("Error in getStaticProps for admin page:", error);
    return {
      notFound: true,
    };
  }
};

export const getStaticPaths: GetStaticPaths = async () => {
  // Don't pre-render any admin pages - generate on demand
  return {
    paths: [],
    fallback: "blocking",
  };
};

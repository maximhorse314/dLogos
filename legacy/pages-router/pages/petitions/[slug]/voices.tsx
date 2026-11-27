import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Petition } from "@/interfaces/petition";
import { MediaGrid } from "@/components/petition/MediaGrid";
import { CrowdsourceMedia } from "@/components/petition/CrowdsourceMedia";
import { loadPetitionBySlug } from "@/lib/load-petitions";
import { createBackendSupabaseClient } from "@/services/backendAuthService";

// Add GetStaticProps to fetch petition data on the server
export const getStaticProps = async ({ params }: { params: { slug: string } }) => {
  const { slug } = params || {};

  try {
    const petition = await loadPetitionBySlug(slug);

    // If no petition found or missing required fields, return 404
    if (!petition || !petition.title || !petition.description) {
      return {
        notFound: true, // This will show the 404 page
      };
    }

    return {
      props: {
        petition,
      },
      revalidate: 60, // Revalidate every 60 seconds
    };
  } catch (error) {
    console.error("Error in getStaticProps:", error);
    return {
      notFound: true,
    };
  }
};

// Add getStaticPaths to pre-render popular petitions
export const getStaticPaths = async () => {
  try {
    const supabase = createBackendSupabaseClient();

    const { data: petitions, error } = await supabase
      .from("petitions")
      .select("slug")
      .is("deleted_at", null)
      .order("created_at", { ascending: false });

    if (error || !petitions) {
      console.error("Error fetching petitions:", error);
      return {
        paths: [],
        fallback: "blocking", // Generate page on-demand if not pre-rendered
      };
    }

    // Convert the petition slugs to paths for Next.js
    const paths = petitions
      .filter(petition => petition.slug) // Filter out any petitions without slugs
      .map((petition) => ({
        params: { slug: petition.slug },
      }));

    return {
      paths,
      fallback: "blocking", // Generate page on-demand if not pre-rendered
    };
  } catch (error) {
    console.error("Error in getStaticPaths:", error);
    return {
      paths: [],
      fallback: "blocking", // Generate page on-demand if not pre-rendered
    };
  }
};

export default function PetitionVoicesPage({ petition }: { petition: Petition }) {
  if (!petition) {
    return (
      <div className="min-h-screen">
        <div className="container mx-auto px-4 py-8">
          <div className="text-center">
            <h1 className="text-2xl font-bold mb-4">Petition not found</h1>
            <p className="text-muted-foreground mb-6">
              The petition you&apos;re looking for doesn&apos;t exist or has been removed.
            </p>
            <Link href="/petitions">
              <Button>Back to Petitions</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <div className="container mx-auto px-4 py-8 max-w-7xl">
        {/* Header */}
        <div className="mb-8">
          <Link href={`/petitions/${petition.slug}`}>
            <Button variant="ghost" className="mb-4 -ml-4">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Petition
            </Button>
          </Link>

          <div className="space-y-4">
            <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
              <div className="flex-1">
                <h1 className="text-3xl md:text-4xl font-bold mb-4">
                  Voices Supporting &ldquo;{petition.title}&rdquo;
                </h1>
                <p className="text-lg text-muted-foreground max-w-3xl">
                  Explore all the media content, discussions, and voices that support this petition.
                  From videos to social media posts, see what the people are saying!
                </p>
              </div>
              {/* Desktop: Show button in top right */}
              <div className="hidden md:block">
                <CrowdsourceMedia
                  petitionSlug={petition.slug}
                  petitionTitle={petition.title}
                />
              </div>
            </div>
            {/* Mobile: Show button below text */}
            <div className="md:hidden">
              <CrowdsourceMedia
                petitionSlug={petition.slug}
                petitionTitle={petition.title}
                className="w-full"
              />
            </div>
          </div>
        </div>

        {/* Media Grid - Using MediaGrid with masonry layout for exactly 3 columns */}
        <div className="w-full max-w-none">
          {petition.media && petition.media.length > 0 ? (
            <MediaGrid
              media={petition.media}
              petitionSlug={petition.slug}
              maxColumns={3}
              useMasonry={true}
              showDiveDeeper={false}
            />
          ) : (
            <Card className="p-12 text-center">
              <h2 className="text-xl font-semibold mb-2">No media content yet</h2>
              <p className="text-muted-foreground">
                This petition doesn&apos;t have any media content to display yet.
              </p>
            </Card>
          )}
        </div>

        {/* Footer */}
        {/* <div className="mt-16 text-center">
          <Link href={`/petitions/${id}`}>
            <Button size="lg">
              Join the Conversation
            </Button>
          </Link>
        </div> */}
      </div>
    </div>
  );
} 

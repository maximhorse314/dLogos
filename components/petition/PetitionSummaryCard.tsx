import React from "react";
import Image from "next/image";
import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Calendar } from "lucide-react";
import { PetitionSummary } from "@/interfaces/petition";

interface PetitionSummaryCardProps {
  petition: PetitionSummary;
}

export const PetitionSummaryCard: React.FC<PetitionSummaryCardProps> = ({ petition }) => {
  if (!petition || !petition.slug) {
    console.error("Invalid petition data:", petition);
    return null;
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col h-full">
        <div className="relative h-32 w-full">
          {petition.image_url ? (
            <Image
              src={petition.image_url}
              alt={petition.title || "Untitled Petition"}
              fill
              className="object-cover"
              sizes="(max-width: 768px) 100vw, 33vw"
            />
          ) : (
            <div className="bg-muted h-full w-full flex items-center justify-center">
              <span className="text-muted-foreground">No image</span>
            </div>
          )}
        </div>

        <CardContent className="p-4 flex-1 flex flex-col">
          <h3 className="font-semibold line-clamp-2 mb-2">{petition.title || "Untitled Petition"}</h3>

          <p className="text-sm text-muted-foreground line-clamp-2 mb-3">
            {petition.hook || "No description available"}
          </p>

          <div className="flex items-center text-xs text-muted-foreground mt-auto">
            <Calendar className="h-3 w-3 mr-1" />
            <span>
              {petition.created_at && !isNaN(new Date(petition.created_at).getTime())
                ? formatDistanceToNow(new Date(petition.created_at), { addSuffix: true })
                : petition.signed_at && !isNaN(new Date(petition.signed_at).getTime())
                ? formatDistanceToNow(new Date(petition.signed_at), { addSuffix: true })
                : "Date unknown"}
            </span>
          </div>

          <Button
            asChild
            variant="outline"
            className="mt-3"
            size="sm"
          >
            <Link href={`/petitions/${petition.slug}`}>View Petition</Link>
          </Button>
        </CardContent>
      </div>
    </Card>
  );
}; 

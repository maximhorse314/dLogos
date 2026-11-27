"use client";

import React from "react";
import { Map, MapPin, Plane, TrainFront } from "lucide-react";
import type { GatheringData } from "./types";
import { SectionShell } from "./SectionShell";

interface GettingThereSectionProps {
  data: GatheringData;
}

const TILES = [
  {
    icon: TrainFront,
    title: "By train",
    body: "JR Sagano Line to Saga-Arashiyama, 15 minutes from Kyoto Station. The grove's north gate is a 10-minute walk.",
  },
  {
    icon: Plane,
    title: "Flying in",
    body: "KIX to Kyoto Station is 75 minutes on the Haruka Express. Come the night before; the morning starts early.",
  },
  {
    icon: MapPin,
    title: "On the morning",
    body: "Look for the gold dLogos lanterns at the north gate from 7:30. Bring the QR from your seat confirmation.",
  },
] as const;

export function GettingThereSection({ data }: GettingThereSectionProps) {
  const openMaps = () => {
    window.open(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(data.venue.mapsQuery)}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  return (
    <SectionShell
      id="travel"
      kicker="Logistics"
      title="Getting There"
      subtitle={`${data.venue.address} · ${data.venue.station}`}
      rightContent={
        <button
          type="button"
          onClick={openMaps}
          className="flex items-center gap-2 rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 dark:border-dld-white/10 dark:text-gray-200 dark:hover:bg-dld-white/[0.05]"
        >
          <Map className="h-4 w-4" aria-hidden />
          Open in Maps
        </button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-3">
        {TILES.map((tile) => (
          <div
            key={tile.title}
            className="rounded-xl border border-gray-200 bg-white p-5 dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-dld-gold2/10 text-dld-gold2">
              <tile.icon className="h-4 w-4" aria-hidden />
            </div>
            <div className="font-author mt-3 text-base font-bold text-gray-900 dark:text-white">
              {tile.title}
            </div>
            <p className="font-dm-sans mt-1.5 text-sm leading-relaxed text-gray-600 dark:text-gray-400">
              {tile.body}
            </p>
          </div>
        ))}
      </div>
    </SectionShell>
  );
}

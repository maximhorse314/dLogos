"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Users, ThumbsUp } from "lucide-react";
import useSWR from "swr";
import { imageUrlOr } from "@/lib/images/renderable";
import { V3SectionHeader } from "./V3SectionHeader";
import { AdminHiddenSectionNotice } from "@/components/admin/AdminHiddenSectionNotice";
import type { SimilarPod } from "@/interfaces/podcast";

interface V3SimilarPodsProps {
  pods: SimilarPod[];
  podcastName?: string;
  /** Only reachable with pods.length===0 when true — the caller already hides
   *  the whole wrapping section for non-admins with nothing to show. */
  isAdmin?: boolean;
}

const fetcher = (url: string) => fetch(url).then((r) => r.json());

function formatCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toString();
}

interface PodStats {
  id: string;
  nominations: number;
  votes: number;
}

function SimilarPodCard({ pod, stats }: { pod: SimilarPod; stats?: PodStats }) {
  return (
    <Link
      href={`/podcasts/${pod.slug}`}
      className="group flex flex-row rounded-xl border border-gray-200 dark:border-white/[0.06] bg-white dark:bg-dld-white/[0.02] hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] hover:border-dld-violet/20 hover:shadow-md dark:hover:shadow-none transition-all duration-300 overflow-hidden"
    >
      <div className="relative shrink-0 self-stretch aspect-square">
        <Image
          src={imageUrlOr(pod.image_url, "/images/podcast-placeholder.png")}
          alt={pod.name}
          fill
          className="object-contain group-hover:scale-[1.03] transition-transform duration-500"
          sizes="120px"
          unoptimized
        />
      </div>
      <div className="p-3 flex flex-col flex-1 min-w-0">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white leading-tight group-hover:text-dld-violet transition-colors">
          {pod.name}
        </h3>
        <p className="text-[10px] text-gray-400 dark:text-gray-600 mt-0.5 uppercase tracking-wide">Host: {pod.host}</p>
        <p className="text-xs text-gray-600 dark:text-gray-300 mt-1.5 leading-relaxed line-clamp-3">{pod.description}</p>
        <div className="flex items-center gap-3 mt-2">
          <span className="flex items-center gap-1 text-[10px] text-gray-400 dark:text-gray-500">
            <Users className="w-3 h-3 shrink-0" />
            <span>{formatCount(stats?.nominations ?? 0)} nominees</span>
          </span>
          <span className="flex items-center gap-1 text-[10px] text-gray-400 dark:text-gray-500">
            <ThumbsUp className="w-3 h-3 shrink-0" />
            <span>{formatCount(stats?.votes ?? 0)} votes</span>
          </span>
        </div>
        <div className="flex items-center gap-1 mt-1.5 text-xs text-dld-violet/70 group-hover:text-dld-violet transition-colors">
          <span>View podcast</span>
          <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
        </div>
      </div>
    </Link>
  );
}

export function V3SimilarPods({ pods, podcastName, isAdmin }: V3SimilarPodsProps) {
  // Single batch request for all similar pod stats
  const slugsParam = pods.map((p) => p.slug).join(",");
  const { data: batchData } = useSWR(
    slugsParam ? `/api/v2/podcasts/batch-stats?slugs=${encodeURIComponent(slugsParam)}` : null,
    fetcher,
    { revalidateOnFocus: false, revalidateOnReconnect: false }
  );
  const statsMap: Record<string, PodStats> = batchData?.data?.stats ?? {};

  return (
    <V3SectionHeader
      title="You Might Also Like"
      subtitle={podcastName ? `If you like ${podcastName}, you may also enjoy these pods` : "If you like this podcast, you may also enjoy these pods"}
    >
      {pods.length === 0 ? (
        <div className="space-y-3">
          {isAdmin && <AdminHiddenSectionNotice label="similar podcasts" />}
          <div className="flex flex-col items-center justify-center py-12 rounded-xl border border-dashed border-gray-200 dark:border-white/[0.06] text-center gap-2">
            <Users className="w-5 h-5 text-gray-400 dark:text-gray-600" />
            <p className="text-sm text-gray-400 dark:text-gray-600">No similar podcasts added yet</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {pods.map((pod) => (
            <SimilarPodCard key={pod.slug} pod={pod} stats={statsMap[pod.slug]} />
          ))}
        </div>
      )}
    </V3SectionHeader>
  );
}

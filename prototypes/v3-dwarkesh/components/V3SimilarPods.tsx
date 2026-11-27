"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { V3SectionHeader } from "./V3SectionHeader";
import type { SimilarPod } from "./data";

interface V3SimilarPodsProps {
  pods: SimilarPod[];
}

export function V3SimilarPods({ pods }: V3SimilarPodsProps) {
  return (
    <V3SectionHeader
      title="Similar Pods"
      subtitle="If you like Dwarkesh, you'll love these"
    >
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        {pods.map((pod) => (
          <Link
            key={pod.slug}
            href={`/podcasts/${pod.slug}`}
            className="group flex flex-col rounded-xl border border-gray-200 dark:border-white/[0.06] bg-white dark:bg-dld-white/[0.02] hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] hover:border-dld-violet/20 hover:shadow-md dark:hover:shadow-none transition-all duration-300"
          >
            <div className="relative w-full aspect-square rounded-t-xl overflow-hidden">
              <Image
                src={pod.imageUrl}
                alt={pod.name}
                fill
                className="object-cover group-hover:scale-[1.03] transition-transform duration-500"
                sizes="(max-width: 640px) 100vw, 33vw"
                unoptimized
              />
            </div>
            <div className="p-4 flex flex-col flex-1">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white leading-tight group-hover:text-dld-violet transition-colors">
                {pod.name}
              </h3>
              <p className="text-xs text-gray-500 mt-1">{pod.host}</p>
              <p className="text-xs text-gray-500 dark:text-gray-600 mt-2 leading-relaxed line-clamp-2">{pod.description}</p>
              <div className="flex items-center gap-1 mt-3 text-[11px] text-dld-violet/70 group-hover:text-dld-violet transition-colors">
                <span>View podcast</span>
                <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </div>
          </Link>
        ))}
      </div>
    </V3SectionHeader>
  );
}

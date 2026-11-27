"use client";

import dynamic from "next/dynamic";
import type { ComponentProps, ReactNode } from "react";
import { Deferred } from "@/app/_shared/islands/Deferred";

/*
 * The landing's below-the-fold islands, each loaded late through `Deferred`: the server passes its
 * first state as `children` and the island's props; the island's code is a separate chunk fetched
 * when the region nears the viewport or the visitor reaches into it.
 */

const UseCasesLive = dynamic(() => import("./UseCases").then((m) => m.UseCases));
const SignalFeedLive = dynamic(() => import("./SignalFeed").then((m) => m.SignalFeed));
const OmniDemandLive = dynamic(() => import("./WhyDemos").then((m) => m.OmniDemandDemo));
const ActionsLive = dynamic(() => import("./WhyDemos").then((m) => m.ActionsDemo));
const OrbitLive = dynamic(() => import("./WhyDemos").then((m) => m.OrbitDemo));

export function LazyUseCases({ children, ...props }: ComponentProps<typeof UseCasesLive> & { children: ReactNode }) {
  return <Deferred live={<UseCasesLive {...props} />}>{children}</Deferred>;
}

export function LazySignalFeed({ children, ...props }: ComponentProps<typeof SignalFeedLive> & { children: ReactNode }) {
  return <Deferred live={<SignalFeedLive {...props} />}>{children}</Deferred>;
}

export function LazyOmniDemand({ children, ...props }: ComponentProps<typeof OmniDemandLive> & { children: ReactNode }) {
  return <Deferred live={<OmniDemandLive {...props} />}>{children}</Deferred>;
}

export function LazyActions({ children }: { children: ReactNode }) {
  return <Deferred live={<ActionsLive />}>{children}</Deferred>;
}

export function LazyOrbit({ children, ...props }: ComponentProps<typeof OrbitLive> & { children: ReactNode }) {
  return <Deferred live={<OrbitLive {...props} />}>{children}</Deferred>;
}

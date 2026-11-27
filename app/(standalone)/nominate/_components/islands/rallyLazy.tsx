"use client";

import dynamic from "next/dynamic";
import { RallyCatalystsPulse, RallyDeckPulse, RallyPlatformsPulse } from "./rallyPulses";

/*
 * RALLY'S LAZY PARTS, ONE CHUNK (`RallyParts.tsx`): the card deck (the carousel and its image
 * loading), the amount choice, the catalyst row and the platform buttons. Called from this client
 * module so `next/dynamic` splits them (see `lazy.tsx`). Server-rendered (`ssr` on): each draws its
 * pulse until the step's data is there; `loading` draws the same pulse while the chunk loads on a
 * client navigation. Every part has a `loading`: without one a client navigation into the step waits
 * for the chunk before it commits (`next/dynamic` adds no Suspense boundary then), and the tap shows
 * the progress bar.
 */
export const RallyDeck = dynamic(() => import("./RallyParts").then((m) => m.RallyDeck), { loading: () => <RallyDeckPulse /> });
// Nothing until the data says the fan has money in the URL (the frame draws none), so nothing while it loads.
export const RallyAmountChoice = dynamic(() => import("./RallyParts").then((m) => m.RallyAmountChoice), { loading: () => null });
export const RallyCatalysts = dynamic(() => import("./RallyParts").then((m) => m.RallyCatalysts), { loading: () => <RallyCatalystsPulse /> });
export const RallyPlatforms = dynamic(() => import("./RallyParts").then((m) => m.RallyPlatforms), { loading: () => <RallyPlatformsPulse /> });

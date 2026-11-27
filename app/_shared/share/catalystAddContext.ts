"use client";

import { createContext } from "react";

/** The share step's add (by bare handle), for the + its server gate renders; null outside a step. */
export const CatalystAddContext = createContext<((handle: string) => void) | null>(null);

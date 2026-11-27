"use client";

import dynamic from "next/dynamic";

/** The + in its own chunk: only a viewer the gate lets through downloads it (islands/lazy.tsx says why it is split here). */
export const AddCatalystButton = dynamic(() => import("./AddCatalyst").then((m) => m.AddCatalystButton));

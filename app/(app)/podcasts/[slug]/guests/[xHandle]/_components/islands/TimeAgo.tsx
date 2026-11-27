"use client";

/** The shared relative-time atom uses hooks without the directive; this marks it a client leaf
 *  so a server component can render it (migration playbook §18). */
export { TimeAgoDisplay } from "@/components/ui/atoms/TimeAgoDisplay";

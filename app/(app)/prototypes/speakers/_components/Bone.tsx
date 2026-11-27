import { cn } from "@/utils/utils";
import s from "./endgame.module.css";

/** A shimmering placeholder shaped by its class. Every section skeleton is built from these. */
export function Bone({ className }: { className?: string }) {
  return <span className={cn(s.bone, className)} aria-hidden />;
}

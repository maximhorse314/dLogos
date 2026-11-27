import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import Image from "next/image";
import { Avatar } from "@/components/ui/atoms/avatars/Avatar";
import { Loader2, Pencil } from "lucide-react";
import { updateUserInfo, getUserInfo } from "@/utils/userStorage";
import { frontendAuthService } from "@/services/frontendAuthService";
import { profileService } from "@/services/profileService";
import { useAuthState } from "@/hooks/useAuthState";
import { useKOLs } from "@/hooks/useKOLs";
import { useKOLFavorites, KOL_FAVORITES_UPDATED_EVENT } from "@/hooks/useKOLFavorites";
import { KOLSearch, KOLSearchRef } from "@/components/KOLSearch";
import { PodcastSearch, PodcastSearchRef } from "@/components/PodcastSearch";
import { usePodcasts } from "@/hooks/usePodcasts";
import { usePodcastFavorites, PODCAST_FAVORITES_UPDATED_EVENT } from "@/hooks/usePodcastFavorites";
import { useToast } from "@/components/ui/use-toast";
import { getFEAccessToken } from "@/utils/auth";
import {
  generateDisplayName,
  formatCompactNumber,
  getAvatarImageUrl,
  cn,
} from "@/utils/utils";
import { KOL } from "@/interfaces/kol";
import { Podcast } from "@/interfaces/podcast";
import { Profile } from "@/interfaces/petition";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { NominationSuggestionDeck } from "@/components/engage/NominationSuggestionDeck";
import { useRecommendedNominations } from "@/hooks/queries/useRecommendedNominations";
import type { HottestNomination } from "@/hooks/useHottestNominees";
import { useRouter } from "next/router";
import { motion, AnimatePresence } from "framer-motion";

// ─── Types ────────────────────────────────────────────────────────────────────

interface OnboardingFlowProps {
  email: string;
  onComplete: () => void;
  className?: string;
}

// Numbered renders are legacy positions: 2 = podcasts, 3 = speakers, 4 = name.
// Ordering is by explicit goToStep() calls, not the numeric value — the flow now
// runs welcome(0) → name(4) → podcasts(2) → speakers(3) → aha, and "aha" is the
// terminal payoff that replaced the old confetti "all set" step.
type StepId = 0 | 1 | 2 | 3 | 4 | "aha" | "P1" | "P2";

// ─── Constants ────────────────────────────────────────────────────────────────

const INTEREST_CATEGORIES = [
  { id: "Technology", label: "Technology", emoji: "🎯" },
  { id: "Politics", label: "Politics", emoji: "🏛️" },
  { id: "Business", label: "Business", emoji: "💼" },
  { id: "Science", label: "Science", emoji: "🔬" },
  { id: "Society & Culture", label: "Culture", emoji: "🎭" },
  { id: "Health & Fitness", label: "Health", emoji: "💪" },
  { id: "History", label: "History", emoji: "📚" },
  { id: "Entertainment", label: "Entertainment", emoji: "🎬" },
  { id: "Finance", label: "Finance", emoji: "💰" },
  { id: "Artificial Intelligence", label: "AI & ML", emoji: "🤖" },
  { id: "Sports", label: "Sports", emoji: "🏀" },
  { id: "Education", label: "Education", emoji: "📖" },
] as const;

const MAIN_STEP_COUNT = 4; // name, podcasts, speakers, aha

const WELCOME_ITEMS = [
  { src: "/faces/sam_altman.jpg", name: "Sam Altman", type: "speaker" as const },
  { src: "/podcasts/the_joe_rogan_experience.webp", name: "Joe Rogan Experience", type: "podcast" as const },
  { src: "/faces/obama.jpg", name: "Obama", type: "speaker" as const },
  { src: "/podcasts/lex_fridman_podcast.webp", name: "Lex Fridman Podcast", type: "podcast" as const },
  { src: "/faces/vitalik.jpg", name: "Vitalik", type: "speaker" as const },
  { src: "/podcasts/all_in.jpg", name: "All-In Podcast", type: "podcast" as const },
  { src: "/faces/beyonce.jpg", name: "Beyonce", type: "speaker" as const },
  { src: "/podcasts/huberman_lab.jpg", name: "Huberman Lab", type: "podcast" as const },
  { src: "/faces/lebron.jpeg", name: "LeBron", type: "speaker" as const },
  { src: "/podcasts/smartless.webp", name: "SmartLess", type: "podcast" as const },
  { src: "/faces/jordan_peterson.jpg", name: "Jordan Peterson", type: "speaker" as const },
  { src: "/podcasts/call_her_daddy.jpg", name: "Call Her Daddy", type: "podcast" as const },
  { src: "/faces/mark_cuban.jpg", name: "Mark Cuban", type: "speaker" as const },
  { src: "/podcasts/bankless.png", name: "Bankless", type: "podcast" as const },
  { src: "/faces/aoc.jpg", name: "AOC", type: "speaker" as const },
  { src: "/faces/greta.jpg", name: "Greta", type: "speaker" as const },
  { src: "/faces/neil.JPG", name: "Neil deGrasse Tyson", type: "speaker" as const },
  { src: "/faces/drake.PNG", name: "Drake", type: "speaker" as const },
] as const;

// ─── Animation Variants ──────────────────────────────────────────────────────

const stepVariants = {
  enter: (direction: number) => ({
    opacity: 0,
    y: direction > 0 ? 40 : -40,
    scale: 0.98,
  }),
  center: {
    opacity: 1,
    y: 0,
    scale: 1,
  },
  exit: (direction: number) => ({
    opacity: 0,
    y: direction > 0 ? -40 : 40,
    scale: 0.98,
  }),
};

const stepTransition = {
  type: "spring" as const,
  stiffness: 200,
  damping: 30,
  mass: 1.2,
};

const cardStagger = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.04 },
  },
};

const cardItem = {
  hidden: { opacity: 0, y: 16, scale: 0.96 },
  show: { opacity: 1, y: 0, scale: 1, transition: { type: "spring" as const, stiffness: 300, damping: 24 } },
};

// ─── Shared Sub-components ───────────────────────────────────────────────────

function ProgressDots({ current, total }: { current: number; total: number }) {
  return (
    <div className="w-full max-w-full mb-4 flex gap-1.5">
      {Array.from({ length: total }).map((_, i) => (
        <div
          key={i}
          className="flex-1 h-1 rounded-full overflow-hidden bg-dld-violet/10"
        >
          <div
            className={cn(
              "h-full rounded-full transition-all duration-500 ease-out",
              i < current
                ? "w-full bg-gradient-to-r from-dld-violet via-purple-400 to-dld-violet/60 shadow-[0_0_8px_rgba(130,107,255,0.5)]"
                : "w-0"
            )}
          />
        </div>
      ))}
    </div>
  );
}

// Physics constants for mouse repulsion
const REPEL_RADIUS = 120;
const REPEL_STRENGTH = 800;
const PHYSICS_DAMPING = 0.92;
const RETURN_STIFFNESS = 0.015;

function FloatingAvatars() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mouseRef = useRef({ x: -9999, y: -9999 });
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);
  const physicsRef = useRef<{ vx: number; vy: number; dx: number; dy: number; entered: boolean }[]>([]);
  const rafRef = useRef<number>(0);

  const items = useMemo(() => {
    return WELCOME_ITEMS.map((item, i) => {
      const angle = (i / WELCOME_ITEMS.length) * Math.PI * 2;
      const rx = 34 + (i % 3) * 4;
      const ry = 32 + (i % 3) * 4;
      // Clamp so items + size + float never exceed viewport bounds
      const rawX = 50 + Math.cos(angle) * rx;
      const rawY = 50 + Math.sin(angle) * ry;
      return {
        ...item,
        xPct: Math.max(5, Math.min(95, rawX)),
        yPct: Math.max(5, Math.min(95, rawY)),
        size: i < 6 ? 56 : i < 12 ? 48 : 42,
        delay: i * 0.1,
        ampX: 6 + (i % 4) * 2,
        ampY: 5 + (i % 3) * 3,
        speed: 0.8 + (i % 3) * 0.24,
        phase: (i / WELCOME_ITEMS.length) * Math.PI * 2,
      };
    });
  }, []);

  // Nomination links — dashed, blinking arrows connecting a few speaker→podcast
  // pairs so the constellation reads as "these voices get nominated onto these
  // shows" rather than as abstract decoration. Anchored to each item's base
  // position (the ±few-px idle float isn't tracked; at this fidelity it reads fine).
  const links = useMemo(() => {
    const pairs: [number, number][] = [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [10, 11], [12, 13]];
    return pairs
      .filter(([a, b]) => items[a] && items[b])
      .map(([a, b], i) => ({
        x1: items[a].xPct,
        y1: items[a].yPct,
        x2: items[b].xPct,
        y2: items[b].yPct,
        delay: i * 0.35,
      }));
  }, [items]);

  // Init physics state
  useEffect(() => {
    physicsRef.current = items.map(() => ({ vx: 0, vy: 0, dx: 0, dy: 0, entered: false }));
  }, [items]);

  // Mouse tracking
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onMove = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      mouseRef.current = { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onLeave = () => { mouseRef.current = { x: -9999, y: -9999 }; };
    el.addEventListener("mousemove", onMove);
    el.addEventListener("mouseleave", onLeave);
    return () => { el.removeEventListener("mousemove", onMove); el.removeEventListener("mouseleave", onLeave); };
  }, []);

  // rAF loop — direct DOM writes, zero React re-renders
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let start = 0;

    const tick = (ts: number) => {
      if (!start) start = ts;
      const t = (ts - start) * 0.001; // seconds
      const rect = el.getBoundingClientRect();
      const mouse = mouseRef.current;
      const phys = physicsRef.current;

      for (let i = 0; i < items.length; i++) {
        const node = itemRefs.current[i];
        if (!node) continue;
        const it = items[i];
        const p = phys[i];

        // Staggered entrance
        if (!p.entered) {
          if (t < it.delay) { node.style.opacity = "0"; node.style.transform = "translate(-50%, -50%) scale(0)"; continue; }
          const prog = Math.min((t - it.delay) / 0.5, 1);
          const ease = 1 - (1 - prog) * (1 - prog) * (1 - prog);
          if (prog < 1) { node.style.opacity = String(0.7 * ease); node.style.transform = `translate(-50%, -50%) scale(${ease})`; continue; }
          p.entered = true;
        }

        // Idle float
        const fx = Math.sin(t * it.speed + it.phase) * it.ampX;
        const fy = Math.cos(t * it.speed * 0.77 + it.phase) * it.ampY;

        // Base pos in px
        const bx = (it.xPct * 0.01) * rect.width;
        const by = (it.yPct * 0.01) * rect.height;

        // Mouse repulsion
        const wx = bx + fx + p.dx;
        const wy = by + fy + p.dy;
        const ddx = wx - mouse.x;
        const ddy = wy - mouse.y;
        const dist = Math.sqrt(ddx * ddx + ddy * ddy);

        if (dist < REPEL_RADIUS && dist > 0.1) {
          const f = (REPEL_RADIUS - dist) / REPEL_RADIUS;
          const s = REPEL_STRENGTH * f * f * 0.016;
          p.vx += (ddx / dist) * s;
          p.vy += (ddy / dist) * s;
        }

        // Spring return + damping
        p.vx -= p.dx * RETURN_STIFFNESS;
        p.vy -= p.dy * RETURN_STIFFNESS;
        p.vx *= PHYSICS_DAMPING;
        p.vy *= PHYSICS_DAMPING;
        p.dx += p.vx * 0.016;
        p.dy += p.vy * 0.016;

        node.style.opacity = "0.7";
        node.style.transform = `translate(calc(-50% + ${fx + p.dx}px), calc(-50% + ${fy + p.dy}px))`;
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [items]);

  return (
    <div ref={containerRef} className="absolute inset-0 overflow-hidden" aria-hidden="true">
      {/* Nomination link arrows (behind the avatars) */}
      <svg className="absolute inset-0 w-full h-full pointer-events-none">
        <defs>
          <marker id="onb-link-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
            <path d="M0,0 L6,3 L0,6 Z" fill="rgba(167,139,250,0.55)" />
          </marker>
        </defs>
        {links.map((l, i) => (
          <line
            key={i}
            x1={`${l.x1}%`}
            y1={`${l.y1}%`}
            x2={`${l.x2}%`}
            y2={`${l.y2}%`}
            stroke="rgba(167,139,250,0.35)"
            strokeWidth="1"
            strokeDasharray="4 5"
            markerEnd="url(#onb-link-arrow)"
            className="animate-pulse"
            style={{ animationDelay: `${l.delay}s`, animationDuration: "2.4s" }}
          />
        ))}
      </svg>

      {items.map((item, i) => (
        <div
          key={i}
          ref={el => { itemRefs.current[i] = el; }}
          className="absolute pointer-events-none"
          style={{
            left: `${item.xPct}%`,
            top: `${item.yPct}%`,
            opacity: 0,
            transform: "translate(-50%, -50%) scale(0)",
            willChange: "transform, opacity",
          }}
        >
          {item.type === "speaker" ? (
            <div
              className="rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] shadow-[0_0_20px_rgba(255,204,95,0.2)]"
              style={{ width: item.size, height: item.size }}
            >
              <div className="w-full h-full rounded-full bg-[#09090b] p-[1px]">
                <div className="w-full h-full rounded-full overflow-hidden">
                  <Image src={item.src} alt={item.name} width={item.size} height={item.size} className="w-full h-full object-cover" />
                </div>
              </div>
            </div>
          ) : (
            <div
              className="rounded-xl p-[2px] shadow-lg shadow-dld-violet/10"
              style={{ width: item.size, height: item.size, background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
            >
              <div className="w-full h-full rounded-[10px] p-[1px] bg-[#09090b]">
                <div className="w-full h-full rounded-[9px] overflow-hidden">
                  <Image src={item.src} alt={item.name} width={item.size} height={item.size} className="w-full h-full object-cover" />
                </div>
              </div>
            </div>
          )}
        </div>
      ))}

      {/* Legend — teaches the metaphor: ● speaker → nomination → ▢ podcast */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-3 text-[10px] uppercase tracking-[0.15em] text-white/30 pointer-events-none whitespace-nowrap">
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full border border-dld-gold2/70" /> Speaker</span>
        <span className="text-white/25">→ nomination</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-[3px] border border-dld-violet/70" /> Podcast</span>
      </div>
    </div>
  );
}

function GlassCard({ children, wide, className: cls }: { children: React.ReactNode; wide?: boolean; className?: string }) {
  return (
    <div
      className={cn(
        "bg-white/[0.03] backdrop-blur-xl border border-white/[0.08] rounded-2xl shadow-[0_0_80px_-20px_rgba(139,92,246,0.15)] p-6 md:p-8 w-full",
        wide ? "max-w-3xl" : "max-w-md",
        cls
      )}
    >
      {children}
    </div>
  );
}

function GlassInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        "w-full bg-white/[0.05] border border-white/[0.12] rounded-xl px-4 h-12 text-white placeholder:text-white/30 text-sm",
        "focus:outline-none focus:border-dld-violet focus:shadow-[0_0_20px_rgba(139,92,246,0.2)] transition-all duration-200",
        props.className
      )}
    />
  );
}

function PrimaryButton({ children, disabled, className: cls, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      disabled={disabled}
      className={cn(
        "relative overflow-hidden h-12 px-8 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-all duration-200 group",
        disabled
          ? "bg-white/10 text-white/30 cursor-not-allowed"
          : "bg-gradient-to-r from-dld-violet via-[#9b7aff] to-dld-violet text-white shadow-[0_2px_12px_rgba(139,92,246,0.4)] hover:shadow-[0_4px_20px_rgba(139,92,246,0.6)] hover:scale-[1.02] active:scale-[0.98]",
        cls
      )}
    >
      <span className="relative z-10 flex items-center gap-2">{children}</span>
      {!disabled && (
        <>
          <span className="absolute inset-0 z-0 overflow-hidden rounded-xl">
            <span className="absolute top-0 left-[-100%] w-[60%] h-full bg-gradient-to-r from-transparent via-white/25 to-transparent skew-x-[-20deg] group-hover:left-[150%] transition-all duration-700 ease-out" />
          </span>
          <span className="absolute inset-[1px] rounded-[11px] bg-gradient-to-b from-white/20 via-transparent to-transparent pointer-events-none" />
        </>
      )}
    </button>
  );
}

// ─── Entity Card Components ──────────────────────────────────────────────────

function CategoryCard({ category, selected, onToggle }: {
  category: typeof INTEREST_CATEGORIES[number];
  selected: boolean;
  onToggle: () => void;
}) {
  return (
    <motion.button
      variants={cardItem}
      whileTap={{ scale: 0.97 }}
      animate={selected ? { scale: [1, 1.05, 1] } : {}}
      transition={{ duration: 0.25 }}
      onClick={onToggle}
      className={cn(
        "flex flex-col items-center justify-center gap-2 p-5 rounded-xl border cursor-pointer transition-all duration-200 min-h-[100px]",
        selected
          ? "border-dld-violet bg-dld-violet/15 shadow-[0_0_20px_rgba(139,92,246,0.25)]"
          : "bg-white/[0.04] border-white/[0.1] hover:border-white/20 hover:bg-white/[0.06]"
      )}
    >
      <span className="text-2xl">{category.emoji}</span>
      <span className="text-sm font-medium text-white/90">{category.label}</span>
    </motion.button>
  );
}

function OnboardingPodcastCard({ podcast, selected, onToggle }: {
  podcast: Podcast;
  selected: boolean;
  onToggle: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring" as const, stiffness: 300, damping: 24 }}
      layout
    >
      <button
        onClick={onToggle}
        className={cn(
          "w-full flex flex-col items-center p-4 rounded-xl border cursor-pointer transition-all duration-200 min-h-[160px] text-center",
          selected
            ? "border-dld-violet bg-dld-violet/15 shadow-[0_0_20px_rgba(139,92,246,0.25)]"
            : "bg-white/[0.04] border-white/[0.1] hover:border-white/20 hover:bg-white/[0.06]"
        )}
      >
        <div className="w-16 h-16 rounded-lg overflow-hidden flex-shrink-0 mb-3">
          {podcast.image_url ? (
            <Image
              src={podcast.image_url}
              alt={podcast.name || "Podcast"}
              width={64}
              height={64}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-white/10 flex items-center justify-center text-2xl">🎙️</div>
          )}
        </div>
        <span className="text-sm font-medium text-white/90 line-clamp-2 leading-tight">
          {podcast.name || "Unnamed Podcast"}
        </span>
        {(!!podcast.nominations_count || !!podcast.votes_count) && (
          <div className="mt-2 flex items-center justify-center gap-3 text-[10px] text-white/40">
            {!!podcast.nominations_count && (
              <span>
                <strong className="text-white/70 font-semibold">
                  {formatCompactNumber(podcast.nominations_count)}
                </strong>{" "}
                {podcast.nominations_count === 1 ? "nomination" : "nominations"}
              </span>
            )}
            {!!podcast.votes_count && (
              <span>
                <strong className="text-white/70 font-semibold">
                  {formatCompactNumber(podcast.votes_count)}
                </strong>{" "}
                {podcast.votes_count === 1 ? "vote" : "votes"}
              </span>
            )}
          </div>
        )}
      </button>
    </motion.div>
  );
}

function OnboardingSpeakerCard({ kol, selected, onToggle }: {
  kol: KOL;
  selected: boolean;
  onToggle: () => void;
}) {
  const displayName = generateDisplayName(kol);
  const avatarSrc = getAvatarImageUrl(kol.image_url || "");
  return (
    <motion.div
      initial={{ opacity: 0, y: 16, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring" as const, stiffness: 300, damping: 24 }}
      layout
    >
      <button
        onClick={onToggle}
        className={cn(
          "w-full flex flex-col items-center p-4 rounded-xl border cursor-pointer transition-all duration-200 min-h-[160px] text-center",
          selected
            ? "border-dld-violet bg-dld-violet/15 shadow-[0_0_20px_rgba(139,92,246,0.25)]"
            : "bg-white/[0.04] border-white/[0.1] hover:border-white/20 hover:bg-white/[0.06]"
        )}
      >
        {avatarSrc ? (
          <Avatar
            src={avatarSrc}
            alt={displayName}
            size="size-[64px]"
            variant="circle"
          />
        ) : (
          <div className="w-16 h-16 rounded-full bg-white/10 flex items-center justify-center text-white/50 text-xl flex-shrink-0">
            {(displayName?.[0] || kol.x_handle?.[0] || "?").toUpperCase()}
          </div>
        )}
        <span className="text-sm font-medium text-white/90 mt-3 line-clamp-1">
          {displayName || kol.x_handle || "Speaker"}
        </span>
        {kol.x_handle && (
          <span className="text-xs text-white/40 mt-0.5 truncate w-full">
            {kol.x_handle}
          </span>
        )}
        {(!!kol.podcasts_count || !!kol.votes_count) && (
          <div className="mt-2 grid grid-cols-2 gap-2 w-full">
            {!!kol.podcasts_count && (
              <div className="flex flex-col items-center">
                <span className="text-sm font-semibold text-white/85 leading-none">
                  {formatCompactNumber(kol.podcasts_count)}
                </span>
                <span className="text-[9px] uppercase tracking-wider text-white/40 mt-1">
                  Active Nom.
                </span>
              </div>
            )}
            {!!kol.votes_count && (
              <div className="flex flex-col items-center">
                <span className="text-sm font-semibold text-white/85 leading-none">
                  {formatCompactNumber(kol.votes_count)}
                </span>
                <span className="text-[9px] uppercase tracking-wider text-white/40 mt-1">
                  Total Votes
                </span>
              </div>
            )}
          </div>
        )}
      </button>
    </motion.div>
  );
}

// ─── Main Component ──────────────────────────────────────────────────────────

export function OnboardingFlow({
  email,
  onComplete,
  className = ""
}: OnboardingFlowProps) {
  const router = useRouter();
  const { userInfo, userSignedIn } = useAuthState();
  const { toast } = useToast();

  // ── Visibility (initialize synchronously from URL to avoid page flash) ──
  const [showOnboarding, setShowOnboarding] = useState(() => {
    if (typeof window === "undefined") return false;
    const params = new URLSearchParams(window.location.search);
    const authParam = params.get("auth");
    if (!authParam) return false;
    // Onboarding is a post-auth flow. Never open it for a signed-out visitor:
    // the old prod landing linked "Sign in" to /?auth=signin, which dropped
    // anonymous users in here where every favorite silently rolls back
    // (no token), so the podcast step looked frozen. See BLD-2453.
    if (!getUserInfo()) return false;
    // Don't show on campaign or podcast detail pages
    const path = window.location.pathname;
    if (path.startsWith("/campaigns/")) return false;
    if (/^\/podcasts\/[^/]+\/?$/.test(path)) return false;
    return true;
  });

  // ── Navigation ──
  const [currentStep, setCurrentStep] = useState<StepId>(0);
  const [direction, setDirection] = useState(1);

  // ── Step 1: Interests ──
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);

  // ── Step 2 & 3: Optimistic favorites ──
  // optimistic* hold items added this session (before the server list catches up);
  // removed* hold items unfavorited this session (before the server list drops them).
  // Both feed the favoritedPodcastIds/favoritedSpeakerHandles memos so the count and
  // the Continue button update instantly on every toggle.
  const [optimisticPodcasts, setOptimisticPodcasts] = useState<Podcast[]>([]);
  const [optimisticSpeakers, setOptimisticSpeakers] = useState<KOL[]>([]);
  const [removedPodcastIds, setRemovedPodcastIds] = useState<Set<string>>(new Set());
  const [removedSpeakerHandles, setRemovedSpeakerHandles] = useState<Set<string>>(new Set());

  // ── Step 4: Profile ──
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // ── Podcaster branch ──
  const [claimPodcast, setClaimPodcast] = useState<Podcast | null>(null);
  const [claimEmail, setClaimEmail] = useState("");
  const [claimSubmitted, setClaimSubmitted] = useState(false);
  const [claimSubmitting, setClaimSubmitting] = useState(false);

  // ── Refs ──
  const supabase = frontendAuthService.getClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const kolSearchRef = useRef<KOLSearchRef>(null);
  const podcastSearchRef = useRef<PodcastSearchRef>(null);
  const autoRedirectRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set true the moment onboarding is finished/closed, so the trigger effect
  // doesn't re-open the overlay off the still-stale `?auth` param before the
  // navigation clears it (the "Explore your feed reloads the aha page" bug).
  const completingRef = useRef(false);

  // ── Helpers ──
  const goToStep = useCallback((step: StepId, dir: number = 1) => {
    setDirection(dir);
    setCurrentStep(step);
  }, []);

  // ── Trigger mechanism (preserved from v1) ──

  const checkAndTriggerOnboarding = useCallback(() => {
    const currentPath = typeof window !== "undefined" ? window.location.pathname : router.asPath;
    const urlParams = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
    const authParam = router.query.auth as string || urlParams.get("auth");

    // Just finished onboarding — don't re-open off a stale `auth` param. Strip it
    // from router.query (history.replaceState alone leaves router.query stale), and
    // reset the guard once the param is actually gone.
    if (completingRef.current) {
      if (!authParam) {
        completingRef.current = false;
      } else {
        const newQuery = { ...router.query };
        delete newQuery.auth;
        router.replace({ pathname: router.pathname, query: newQuery }, undefined, { shallow: true });
      }
      return;
    }

    // Campaign signer skip
    const skipOnboarding = localStorage.getItem("campaignSignerSkipOnboarding");
    if (skipOnboarding === "true") {
      localStorage.removeItem("campaignSignerSkipOnboarding");
      if (authParam) {
        const newQuery = { ...router.query };
        delete newQuery.auth;
        router.replace({ pathname: router.pathname, query: newQuery }, undefined, { shallow: true });
      }
      return;
    }

    // Auto-skip on campaign pages
    if (currentPath.startsWith("/campaigns/")) {
      if (showOnboarding) setShowOnboarding(false);
      if (authParam) {
        const newQuery = { ...router.query };
        delete newQuery.auth;
        router.replace({ pathname: router.pathname, query: newQuery }, undefined, { shallow: true });
      }
      return;
    }

    // Auto-skip on podcast detail pages
    const isPodcastDetailPage = /^\/podcasts\/[^/]+\/?$/.test(currentPath);
    if (isPodcastDetailPage) {
      if (showOnboarding) setShowOnboarding(false);
      if (authParam) {
        const newQuery = { ...router.query };
        delete newQuery.auth;
        router.replace({ pathname: router.pathname, query: newQuery }, undefined, { shallow: true });
      }
      return;
    }

    // Same signed-out guard as the initial-state check above (BLD-2453)
    if (!!authParam && !showOnboarding && userSignedIn) {
      setShowOnboarding(true);
      // For X/Google auth, prefill profile and mark profile step as skippable
      // (handled later in prefill effect)
    }
  }, [router.query.auth, router.pathname, router.query, router, showOnboarding, userSignedIn]);

  useEffect(() => {
    checkAndTriggerOnboarding();
  }, [checkAndTriggerOnboarding]);

  useEffect(() => {
    const handleTriggerCheck = () => checkAndTriggerOnboarding();
    window.addEventListener("trigger_onboarding_check", handleTriggerCheck);
    return () => window.removeEventListener("trigger_onboarding_check", handleTriggerCheck);
  }, [checkAndTriggerOnboarding]);

  // Open the flow directly (signed-in entry points like the sidebar "+").
  // Skips the welcome step and lands on podcasts.
  useEffect(() => {
    const handleOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ step?: StepId }>).detail;
      setDirection(1);
      setCurrentStep(detail?.step ?? 2);
      setShowOnboarding(true);
    };
    window.addEventListener("open_onboarding_flow", handleOpen as EventListener);
    return () => window.removeEventListener("open_onboarding_flow", handleOpen as EventListener);
  }, []);

  // ── Body scroll lock ──
  useEffect(() => {
    if (!showOnboarding) return;
    const origBody = document.body.style.overflow;
    const origHtml = document.documentElement.style.overflow;
    const origPos = document.body.style.position;

    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    document.body.style.position = "fixed";
    document.body.style.width = "100%";
    document.body.style.height = "100%";

    return () => {
      document.body.style.overflow = origBody || "";
      document.documentElement.style.overflow = origHtml || "";
      document.body.style.position = origPos || "";
      document.body.style.width = "";
      document.body.style.height = "";
    };
  }, [showOnboarding]);

  // ── Restore state after X auth redirect ──
  useEffect(() => {
    const storedState = localStorage.getItem("onboardingState");
    if (storedState && userInfo?.x_handle) {
      try {
        const state = JSON.parse(storedState);
        setFirstName(state.firstName || "");
        setLastName(state.lastName || "");
        setAvatarUrl(state.avatarUrl || null);
        if (state.selectedInterests) setSelectedInterests(state.selectedInterests);
        setCurrentStep(state.currentStep || 0);
        localStorage.removeItem("onboardingState");
        setShowOnboarding(true);
      } catch (error) {
        console.error("Error restoring onboarding state:", error);
      }
    }
  }, [userInfo?.x_handle]);

  // ── Prefill profile from auth data ──
  useEffect(() => {
    if (!showOnboarding || !userInfo) return;
    if (!firstName && userInfo.first_name) setFirstName(userInfo.first_name);
    if (!lastName && userInfo.last_name) setLastName(userInfo.last_name);
    if (!avatarUrl && userInfo.image_url) setAvatarUrl(userInfo.image_url);
  }, [showOnboarding, userInfo, firstName, lastName, avatarUrl]);

  // ── Should skip profile step? ──
  const shouldSkipProfile = useMemo(() => {
    if (!userInfo) return false;
    const urlParams = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
    const authParam = router.query.auth as string || urlParams.get("auth");
    const isSocialAuth = authParam === "x" || authParam === "google";
    return isSocialAuth && !!userInfo.first_name && !!userInfo.image_url;
  }, [userInfo, router.query.auth]);

  // ── Data: Podcasts (Step 2) ──
  const ITEMS_PER_PAGE = 18;

  const {
    podcasts: initialPodcasts,
    isLoading: loadingPodcasts,
  } = usePodcasts({ limit: ITEMS_PER_PAGE, sortBy: "popularity", enabled: showOnboarding });

  const [extraPodcasts, setExtraPodcasts] = useState<Podcast[]>([]);
  const [podcastPage, setPodcastPage] = useState(1);
  const [loadingMorePodcasts, setLoadingMorePodcasts] = useState(false);
  const [hasMorePodcasts, setHasMorePodcasts] = useState(true);

  const allPodcasts = useMemo(() => {
    if (!initialPodcasts) return extraPodcasts;
    const ids = new Set(initialPodcasts.map(p => p.id));
    return [...initialPodcasts, ...extraPodcasts.filter(p => !ids.has(p.id))];
  }, [initialPodcasts, extraPodcasts]);

  const loadMorePodcasts = useCallback(async () => {
    if (loadingMorePodcasts) return;
    setLoadingMorePodcasts(true);
    try {
      const nextPage = podcastPage + 1;
      const res = await fetch(`/api/v2/podcasts?sort_by=popularity&limit=${ITEMS_PER_PAGE}&page=${nextPage}`);
      const json = await res.json();
      const more: Podcast[] = json?.data?.podcasts || [];
      if (more.length === 0) setHasMorePodcasts(false);
      setExtraPodcasts(prev => [...prev, ...more]);
      setPodcastPage(nextPage);
    } catch (error) {
      console.error("Error loading more podcasts:", error);
    } finally {
      setLoadingMorePodcasts(false);
    }
  }, [podcastPage, loadingMorePodcasts]);

  const filteredPodcasts = useMemo(() => {
    if (!allPodcasts.length) return [];
    const filtered = allPodcasts.filter(p =>
      p.categories?.some(cat =>
        selectedInterests.some(interest =>
          cat.toLowerCase().includes(interest.toLowerCase()) ||
          interest.toLowerCase().includes(cat.toLowerCase())
        )
      )
    );
    return filtered.length >= 6 ? filtered : allPodcasts;
  }, [allPodcasts, selectedInterests]);

  const displayPodcasts = useMemo(() => {
    const podcastIds = new Set(filteredPodcasts.map(p => p.id));
    const uniqueOptimistic = optimisticPodcasts.filter(p => !podcastIds.has(p.id));
    return [...uniqueOptimistic, ...filteredPodcasts];
  }, [filteredPodcasts, optimisticPodcasts]);

  // ── Category tags (Step 2 filter pills) ──
  // Derived from the actual loaded podcasts' `categories` so a pill never filters
  // to an empty grid; the most common categories surface first. null = "All".
  const [podcastCategory, setPodcastCategory] = useState<string | null>(null);

  const podcastCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const podcast of allPodcasts) {
      for (const category of podcast.categories ?? []) {
        if (!category) continue;
        counts.set(category, (counts.get(category) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([category]) => category);
  }, [allPodcasts]);

  const visiblePodcasts = useMemo(() => {
    if (!podcastCategory) return displayPodcasts;
    const matched = displayPodcasts.filter((p) =>
      p.categories?.some((cat) => cat.toLowerCase() === podcastCategory.toLowerCase()),
    );
    // Fall back to the full list so a tag never filters the grid to empty.
    return matched.length ? matched : displayPodcasts;
  }, [displayPodcasts, podcastCategory]);

  // ── Data: Speakers (Step 3) ──
  const {
    kols: initialSpeakers,
    loading: loadingSpeakers,
  } = useKOLs("popularity", ITEMS_PER_PAGE, undefined, showOnboarding);

  const [extraSpeakers, setExtraSpeakers] = useState<KOL[]>([]);
  const [speakerPage, setSpeakerPage] = useState(1);
  const [loadingMoreSpeakers, setLoadingMoreSpeakers] = useState(false);
  const [hasMoreSpeakers, setHasMoreSpeakers] = useState(true);

  const topSpeakers = useMemo(() => {
    const handles = new Set(initialSpeakers.map(s => s.x_handle));
    return [...initialSpeakers, ...extraSpeakers.filter(s => !handles.has(s.x_handle))];
  }, [initialSpeakers, extraSpeakers]);

  const loadMoreSpeakers = useCallback(async () => {
    if (loadingMoreSpeakers) return;
    setLoadingMoreSpeakers(true);
    try {
      const nextPage = speakerPage + 1;
      const res = await fetch(`/api/v2/kols?sort_by=popularity&limit=${ITEMS_PER_PAGE}&page=${nextPage}`);
      const json = await res.json();
      const more: KOL[] = json?.data?.kols || [];
      if (more.length < ITEMS_PER_PAGE) setHasMoreSpeakers(false);
      setExtraSpeakers(prev => [...prev, ...more]);
      setSpeakerPage(nextPage);
    } catch (error) {
      console.error("Error loading more speakers:", error);
    } finally {
      setLoadingMoreSpeakers(false);
    }
  }, [speakerPage, loadingMoreSpeakers]);

  const displaySpeakers = useMemo(() => {
    const speakerHandles = new Set(topSpeakers.map(s => s.x_handle));
    const uniqueOptimistic = optimisticSpeakers.filter(s => !speakerHandles.has(s.x_handle));
    // Follows are keyed on x_handle, so an X-less speaker (e.g. Narendra Modi, a
    // reserved profile with no handle) can't be selected — hide them from the grid
    // rather than render an unselectable card.
    return [...uniqueOptimistic, ...topSpeakers].filter(s => !!s.x_handle);
  }, [topSpeakers, optimisticSpeakers]);

  // ── Favorites tracking ──
  const { favorites: favoritedSpeakers } = useKOLFavorites();
  const { favorites: favoritedPodcasts } = usePodcastFavorites();

  const favoritedSpeakerHandles = useMemo(() => {
    // x_handle is nullable since profile-keyed favorites (X-less speakers).
    const handles = new Set(
      favoritedSpeakers.map(fav => fav.x_handle).filter((h): h is string => !!h),
    );
    optimisticSpeakers.forEach(s => { if (s.x_handle) handles.add(s.x_handle); });
    removedSpeakerHandles.forEach(h => handles.delete(h));
    return handles;
  }, [favoritedSpeakers, optimisticSpeakers, removedSpeakerHandles]);

  const favoritedPodcastIds = useMemo(() => {
    const ids = new Set(favoritedPodcasts.map(p => p.id).filter(Boolean));
    optimisticPodcasts.forEach(p => { if (p.id) ids.add(p.id); });
    removedPodcastIds.forEach(id => ids.delete(id));
    return ids;
  }, [favoritedPodcasts, optimisticPodcasts, removedPodcastIds]);

  // ── Aha step: personalized nomination deck (only fetches on the aha step) ──
  const ahaPodcastIds = useMemo(() => Array.from(favoritedPodcastIds), [favoritedPodcastIds]);
  const ahaSpeakerHandles = useMemo(
    () => Array.from(favoritedSpeakerHandles),
    [favoritedSpeakerHandles],
  );
  const { nominations: ahaNominations, isLoading: ahaLoading } = useRecommendedNominations({
    podcastIds: ahaPodcastIds,
    xHandles: ahaSpeakerHandles,
    limit: 8,
    enabled: showOnboarding && currentStep === "aha",
  });

  // ── Favorite toggle handlers (optimistic) ──
  // Each handler updates local state synchronously so the count + Continue button
  // react on the same tick as the click, then fires the API in the background and
  // rolls the optimistic state back if the request fails.

  const addPodcastFavorite = useCallback(async (podcast: Podcast) => {
    if (!podcast.id) return;
    const id = podcast.id;

    // Use already-loaded data if available; otherwise add search result now and enrich async
    const enriched = allPodcasts?.find(p => p.id === id);
    const podcastData = enriched ?? podcast;

    // Optimistic: clear any pending removal and add to the local list immediately
    setRemovedPodcastIds(prev => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev); next.delete(id); return next;
    });
    setOptimisticPodcasts(prev => prev.some(p => p.id === id) ? prev : [...prev, podcastData]);

    // If not in allPodcasts, fetch full data (search results lack nominations_count)
    if (!enriched && podcast.slug) {
      fetch(`/api/v2/podcasts?slug=${encodeURIComponent(podcast.slug)}`)
        .then(r => r.json())
        .then(json => {
          const full: Podcast | undefined = json?.data?.podcast;
          if (full) {
            setOptimisticPodcasts(prev =>
              prev.map(p => p.id === id ? { ...p, nominations_count: full.nominations_count, votes_count: full.votes_count } : p)
            );
          }
        })
        .catch(() => {}); // best-effort enrichment
    }

    try {
      const token = await getFEAccessToken();
      const res = await fetch(`/api/v2/podcasts/${id}/favorites`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      });
      // 409 = already favorited server-side, which matches the optimistic state
      if (!res.ok && res.status !== 409) throw new Error(`Favorite request failed (${res.status})`);
      window.dispatchEvent(new Event(PODCAST_FAVORITES_UPDATED_EVENT));
    } catch (error) {
      console.error("Error favoriting podcast:", error);
      setOptimisticPodcasts(prev => prev.filter(p => p.id !== id)); // rollback
    }
  }, [allPodcasts]);

  const removePodcastFavorite = useCallback(async (podcast: Podcast) => {
    if (!podcast.id) return;
    const id = podcast.id;

    // Optimistic: drop from the session-added list and mask any server-side favorite
    setOptimisticPodcasts(prev => prev.filter(p => p.id !== id));
    setRemovedPodcastIds(prev => new Set(prev).add(id));

    try {
      const token = await getFEAccessToken();
      await fetch(`/api/v2/podcasts/${id}/favorites`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      });
      window.dispatchEvent(new Event(PODCAST_FAVORITES_UPDATED_EVENT));
    } catch (error) {
      console.error("Error unfavoriting podcast:", error);
      setRemovedPodcastIds(prev => { // rollback
        const next = new Set(prev); next.delete(id); return next;
      });
    }
  }, []);

  const togglePodcastFavorite = useCallback((podcast: Podcast) => {
    if (!podcast.id) return;
    if (favoritedPodcastIds.has(podcast.id)) removePodcastFavorite(podcast);
    else addPodcastFavorite(podcast);
  }, [favoritedPodcastIds, addPodcastFavorite, removePodcastFavorite]);

  const addSpeakerFavorite = useCallback(async (kol: KOL) => {
    const handle = kol.x_handle;
    if (!handle) return;

    // Optimistic: clear any pending removal and add to the local list immediately
    setRemovedSpeakerHandles(prev => {
      if (!prev.has(handle)) return prev;
      const next = new Set(prev); next.delete(handle); return next;
    });
    setOptimisticSpeakers(prev => prev.some(s => s.x_handle === handle) ? prev : [...prev, kol]);

    try {
      const token = await getFEAccessToken();
      const res = await fetch("/api/v2/kols/favorites/", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ x_handle: handle }),
      });
      // 409 = already favorited server-side, which matches the optimistic state
      if (!res.ok && res.status !== 409) throw new Error(`Favorite request failed (${res.status})`);
      window.dispatchEvent(new Event(KOL_FAVORITES_UPDATED_EVENT));
    } catch (error) {
      console.error("Error favoriting speaker:", error);
      setOptimisticSpeakers(prev => prev.filter(s => s.x_handle !== handle)); // rollback
    }
  }, []);

  const removeSpeakerFavorite = useCallback(async (kol: KOL) => {
    const handle = kol.x_handle;
    if (!handle) return;

    // Optimistic: drop from the session-added list and mask any server-side favorite
    setOptimisticSpeakers(prev => prev.filter(s => s.x_handle !== handle));
    setRemovedSpeakerHandles(prev => new Set(prev).add(handle));

    try {
      const token = await getFEAccessToken();
      await fetch("/api/v2/kols/favorites/", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ x_handle: handle }),
      });
      window.dispatchEvent(new Event(KOL_FAVORITES_UPDATED_EVENT));
    } catch (error) {
      console.error("Error unfavoriting speaker:", error);
      setRemovedSpeakerHandles(prev => { // rollback
        const next = new Set(prev); next.delete(handle); return next;
      });
    }
  }, []);

  const toggleSpeakerFavorite = useCallback((kol: KOL) => {
    if (!kol.x_handle) return;
    if (favoritedSpeakerHandles.has(kol.x_handle)) removeSpeakerFavorite(kol);
    else addSpeakerFavorite(kol);
  }, [favoritedSpeakerHandles, addSpeakerFavorite, removeSpeakerFavorite]);

  // ── Search-result selection (search only ever adds) ──

  const handleKOLSelect = useCallback((profile: Profile) => {
    const handle = profile.x_handle;
    if (!handle) return;
    const kolData: KOL = {
      x_handle: handle,
      first_name: profile.first_name,
      last_name: profile.last_name,
      image_url: profile.image_url,
      votes_count: 0,
    };
    addSpeakerFavorite(kolData);
    kolSearchRef.current?.clearSearch();
  }, [addSpeakerFavorite]);

  const handlePodcastSelect = useCallback((podcast: Podcast) => {
    addPodcastFavorite(podcast);
    podcastSearchRef.current?.clearSearch();
  }, [addPodcastFavorite]);

  // ── Avatar upload ──
  const previewUrl = useMemo(() => {
    if (selectedFile) return URL.createObjectURL(selectedFile);
    return null;
  }, [selectedFile]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const uploadAvatar = async (file: File) => {
    if (!userInfo) return null;
    setUploading(true);
    try {
      const fileExt = file.name.split(".").pop();
      const userDeepId = userInfo.supabase_user_id ?? userInfo.dynamic_user_id;
      if (!userDeepId) throw new Error("No user ID available");

      const fileName = `${userDeepId}_${Math.random().toString(36).substring(2)}.${fileExt}`;
      const { data, error } = await profileService.uploadAvatar(fileName, file);
      if (error) throw error;
      if (!data) throw new Error("Failed to get upload data");

      setAvatarUrl(data.publicUrl);
      updateUserInfo({ image_url: data.publicUrl });

      const { error: updateError } = await supabase
        .from("profiles")
        .update({ image_url: fileName })
        .eq("id", userInfo.id);
      if (updateError) throw updateError;

      return data.publicUrl;
    } catch (error) {
      console.error("Error uploading avatar:", error);
      throw error;
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!event.target.files || event.target.files.length === 0) return;
    const file = event.target.files[0];

    if (file.size > 5 * 1024 * 1024) {
      toast({ variant: "destructive", title: "File too large", description: "Please select an image smaller than 5MB." });
      event.target.value = "";
      return;
    }
    const validTypes = ["image/jpeg", "image/png", "image/jpg", "image/gif"];
    if (!validTypes.includes(file.type)) {
      toast({ variant: "destructive", title: "Unsupported file type", description: "Please select a JPG, PNG, or GIF image." });
      event.target.value = "";
      return;
    }
    setSelectedFile(file);
  };

  // ── Pending action check ──
  const hasPendingAction = useCallback(() => {
    if (typeof window === "undefined") return false;
    const stored = localStorage.getItem("dlogos_pending_action");
    if (!stored) return false;
    try {
      const action = JSON.parse(stored);
      return Date.now() - action.timestamp < 5 * 60 * 1000;
    } catch { return false; }
  }, []);

  // ── Completion handler ──
  const handleComplete = useCallback(() => {
    captureEvent("onboarding_v2:completed", {
      user_id: userInfo?.id,
      user_email: userInfo?.email,
      total_speakers: favoritedSpeakerHandles.size,
      total_podcasts: favoritedPodcastIds.size,
      interests: selectedInterests,
    });

    completingRef.current = true;
    const newUrl = new URL(window.location.href);
    newUrl.searchParams.delete("auth");
    window.history.replaceState({}, "", newUrl.toString());

    setShowOnboarding(false);
    onComplete();

    // Onboarding is an overlay on the page the fan signed in from (email adds ?auth= in place; X and Google
    // return to their returnTo), so closing it leaves them on that page: their last screen, not the home page.
    if (hasPendingAction()) {
      window.dispatchEvent(new Event("onboarding_complete"));
    }
  }, [userInfo, favoritedSpeakerHandles, favoritedPodcastIds, selectedInterests, onComplete, hasPendingAction, router]);

  // ── Aha deck analytics (fired via the shared deck's callbacks) ──
  const handleAhaVote = useCallback((nomination: HottestNomination) => {
    captureEvent(ANALYTICS_EVENTS.onboarding.ahaVoted, {
      user_id: userInfo?.id,
      podcast_id: nomination.top_podcast_id,
      x_handle: nomination.x_handle,
    });
  }, [userInfo?.id]);

  const handleAhaSeeNomination = useCallback((nomination: HottestNomination) => {
    captureEvent(ANALYTICS_EVENTS.onboarding.ahaSeeNomination, {
      user_id: userInfo?.id,
      podcast_id: nomination.top_podcast_id,
      x_handle: nomination.x_handle,
    });
    // Tapping through to a nomination ends onboarding — close the overlay so the
    // nomination page (navigated to by the deck's link) isn't left covered.
    completingRef.current = true;
    const newUrl = new URL(window.location.href);
    newUrl.searchParams.delete("auth");
    window.history.replaceState({}, "", newUrl.toString());
    setShowOnboarding(false);
    onComplete();
  }, [userInfo?.id, onComplete]);

  const handleCloseOnboarding = useCallback(() => {
    completingRef.current = true;
    const newUrl = new URL(window.location.href);
    newUrl.searchParams.delete("auth");
    window.history.replaceState({}, "", newUrl.toString());

    setShowOnboarding(false);
    onComplete();

    // Onboarding is an overlay on the page the fan signed in from (email adds ?auth= in place; X and Google
    // return to their returnTo), so closing it leaves them on that page: their last screen, not the home page.
    if (hasPendingAction()) {
      window.dispatchEvent(new Event("onboarding_complete"));
    }
  }, [onComplete, hasPendingAction, router]);

  // ── Profile submit ──
  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Step 4 only collects a first name; last name stays whatever was prefilled (may be empty).
    if (!firstName) return;

    setIsLoading(true);
    try {
      if (selectedFile) await uploadAvatar(selectedFile);

      const { data: updatedUser, error } = await supabase
        .from("profiles")
        .update({ first_name: firstName, last_name: lastName, interests: selectedInterests })
        .eq("id", userInfo?.id)
        .select()
        .single();

      if (error) throw error;

      updateUserInfo({
        first_name: updatedUser.first_name,
        last_name: updatedUser.last_name,
        username: updatedUser.username,
      });

      captureEvent("onboarding_v2:profile_completed", {
        user_id: userInfo?.id,
        has_avatar: !!selectedFile,
      });

      // Name is now the first step — advance into the podcasts picker.
      goToStep(2);
    } catch (error) {
      console.error("Error updating profile:", error);
    } finally {
      setIsLoading(false);
    }
  };

  // ── Podcaster claim submit ──
  const handleClaimSubmit = async () => {
    if (!claimEmail || claimSubmitting) return;
    setClaimSubmitting(true);

    try {
      const token = await getFEAccessToken();
      await fetch("/api/v2/feedbacks", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          rating: 5,
          comment: `Podcast claim: ${claimPodcast?.name || "Not listed (user couldn't find their podcast)"}. Email: ${claimEmail}`,
          pageUrl: typeof window !== "undefined" ? window.location.href : "",
          userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "",
        }),
      });

      captureEvent("onboarding_v2:podcaster_claim", {
        podcastName: claimPodcast?.name,
        email: claimEmail,
      });

      setClaimSubmitted(true);
    } catch (error) {
      console.error("Error submitting claim:", error);
      toast({ variant: "destructive", title: "Error", description: "Failed to submit claim. Please try again." });
    } finally {
      setClaimSubmitting(false);
    }
  };

  // Auto-redirect removed — user must click "Explore dLogos" to proceed

  // ── Analytics on step change ──
  useEffect(() => {
    if (!showOnboarding) return;
    captureEvent("onboarding_v2:step_viewed", { step: currentStep });
  }, [currentStep, showOnboarding]);

  // ──────────────────────────────────────────────────────────────────────────
  // RENDER
  // ──────────────────────────────────────────────────────────────────────────

  if (!showOnboarding) return null;

  return (
    <div className={cn("fixed inset-0 z-[200] bg-[#09090b] font-author overflow-hidden", className)}>
      {/* Close button */}
      <button
        onClick={handleCloseOnboarding}
        className="fixed top-6 right-6 z-[210] w-8 h-8 flex items-center justify-center rounded-full bg-white/10 text-white/60 hover:bg-white/20 hover:text-white transition-all"
        aria-label="Exit onboarding"
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M1 1l12 12M13 1L1 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
      </button>

      {/* Centered layout */}
      <div className={cn("h-full flex flex-col items-center justify-center px-4", currentStep === 0 ? "overflow-hidden" : "overflow-y-auto py-12")}>
        <AnimatePresence mode="wait" custom={direction}>
          <motion.div
            key={String(currentStep)}
            custom={direction}
            variants={stepVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={stepTransition}
            className="w-full flex flex-col items-center"
          >
            {/* ── Step 0: Welcome ── */}
            {currentStep === 0 && (
              <div className="relative w-full h-screen flex flex-col items-center justify-center overflow-hidden">
                {/* Ambient gradient pulse */}
                <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
                  <motion.div
                    className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] md:w-[800px] md:h-[800px] rounded-full"
                    style={{
                      background: "radial-gradient(circle, rgba(139,92,246,0.12) 0%, rgba(139,92,246,0.04) 40%, transparent 70%)",
                    }}
                    animate={{ scale: [1, 1.15, 1], opacity: [0.6, 1, 0.6] }}
                    transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
                  />
                </div>

                {/* Floating face avatars */}
                <FloatingAvatars />

                {/* Foreground content */}
                <div className="relative z-10 flex flex-col items-center">
                  <motion.div
                    initial={{ opacity: 0, y: -20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.6, delay: 0.1 }}
                  >
                    <Image
                      src="/dLogos_full_text_white.svg"
                      alt="dLogos"
                      width={160}
                      height={46}
                      className="h-12 w-auto mb-8"
                      priority
                    />
                  </motion.div>

                  <GlassCard className="text-center">
                    <motion.h1
                      className="font-author text-2xl md:text-3xl font-bold text-white tracking-tight mb-3 max-w-md mx-auto"
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.5, delay: 0.3 }}
                    >
                      <span className="block text-sm font-normal text-white/40 tracking-widest uppercase mb-2">Welcome to dLogos</span>
                      In the next 60 seconds, we&apos;ll build a feed of the conversations you want to hear.
                    </motion.h1>
                    <motion.p
                      className="text-base text-white/60 mb-8 max-w-xs mx-auto"
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.5, delay: 0.45 }}
                    >
                      Pick a few podcasts and speakers. We&apos;ll do the rest.
                    </motion.p>

                    <motion.div
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.5, delay: 0.6 }}
                    >
                      <PrimaryButton
                        onClick={() => {
                          captureEvent(ANALYTICS_EVENTS.onboarding.started);
                          goToStep(shouldSkipProfile ? 2 : 4);
                        }}
                        className="w-full"
                      >
                        Let&apos;s go <span className="text-lg">›</span>
                      </PrimaryButton>
                    </motion.div>

                    <motion.button
                      onClick={() => goToStep("P1")}
                      className="mt-4 text-sm text-dld-violet underline underline-offset-2 hover:text-dld-violet/80 transition-colors"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.5, delay: 0.75 }}
                    >
                      I&apos;m a podcaster instead
                    </motion.button>
                  </GlassCard>
                </div>
              </div>
            )}

            {/* ── Step 1: Interests (commented out — skipping straight to podcasts) ──
            {currentStep === 1 && (
              <>
                <Image
                  src="/dLogos_full_text_white.svg"
                  alt="dLogos"
                  width={140}
                  height={40}
                  className="h-8 w-auto mb-5"
                  priority
                />

                <GlassCard wide className="text-center">
                  <h1 className="font-author text-2xl md:text-3xl font-bold text-white tracking-tight mb-2">
                    What are you into?
                  </h1>
                  <p className="text-sm text-white/50 mb-8">Pick at least 3 topics you care about</p>

                  <motion.div
                    variants={cardStagger}
                    initial="hidden"
                    animate="show"
                    className="grid grid-cols-3 md:grid-cols-4 gap-3"
                  >
                    {INTEREST_CATEGORIES.map(cat => (
                      <CategoryCard
                        key={cat.id}
                        category={cat}
                        selected={selectedInterests.includes(cat.id)}
                        onToggle={() => {
                          setSelectedInterests(prev =>
                            prev.includes(cat.id)
                              ? prev.filter(id => id !== cat.id)
                              : [...prev, cat.id]
                          );
                        }}
                      />
                    ))}
                  </motion.div>

                  <div className="flex items-center justify-between mt-6">
                    <button
                      onClick={() => goToStep(0, -1)}
                      className="text-sm text-white/40 hover:text-white/60 transition-colors"
                    >
                      ‹ Back
                    </button>
                    <div className="flex items-center gap-4">
                      <span className="text-sm text-white/40">
                        <strong className="text-white/70">{selectedInterests.length}</strong> selected
                      </span>
                      <PrimaryButton
                        onClick={() => {
                          captureEvent("onboarding_v2:interests_selected", {
                            interests: selectedInterests,
                            count: selectedInterests.length,
                          });
                          goToStep(2);
                        }}
                        disabled={selectedInterests.length < 3}
                      >
                        Continue <span className="text-lg">›</span>
                      </PrimaryButton>
                    </div>
                  </div>
                </GlassCard>

                <ProgressDots current={1} total={MAIN_STEP_COUNT} />
              </>
            )}
            */}

            {/* ── Step 2: Podcasts ── */}
            {currentStep === 2 && (
              <>
                <Image
                  src="/dLogos_full_text_white.svg"
                  alt="dLogos"
                  width={140}
                  height={40}
                  className="h-8 w-auto mb-5"
                  priority
                />

                <GlassCard wide className="text-center">
                  <ProgressDots current={2} total={MAIN_STEP_COUNT} />
                  <h1 className="font-author text-2xl md:text-3xl font-bold text-white tracking-tight mb-2">
                    Which podcasts do you follow?
                  </h1>
                  <p className="text-sm text-white/50 mb-4">Select at least 3 podcasts. You can always select more or change this later.</p>

                  <div className="mb-4 text-left">
                    <PodcastSearch
                      onPodcastSelect={handlePodcastSelect}
                      placeholder="Search podcasts..."
                      className="w-full"
                      variant="gradient-bg"
                      ref={podcastSearchRef}
                    />
                  </div>

                  {podcastCategories.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-4 justify-center">
                      <button
                        type="button"
                        onClick={() => setPodcastCategory(null)}
                        className={cn(
                          "px-3 py-1 rounded-full text-xs font-medium border transition-colors",
                          !podcastCategory
                            ? "bg-dld-violet text-white border-dld-violet"
                            : "bg-white/[0.04] text-white/60 border-white/10 hover:border-white/20 hover:text-white/80"
                        )}
                      >
                        All
                      </button>
                      {podcastCategories.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setPodcastCategory(cat)}
                          className={cn(
                            "px-3 py-1 rounded-full text-xs font-medium border transition-colors",
                            podcastCategory === cat
                              ? "bg-dld-violet text-white border-dld-violet"
                              : "bg-white/[0.04] text-white/60 border-white/10 hover:border-white/20 hover:text-white/80"
                          )}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="max-h-[320px] overflow-y-auto rounded-xl -mx-1 px-1">
                    {loadingPodcasts ? (
                      <div className="flex justify-center py-12">
                        <Loader2 className="w-8 h-8 animate-spin text-white/40" />
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                          {visiblePodcasts.map(podcast => (
                            <OnboardingPodcastCard
                              key={podcast.id}
                              podcast={podcast}
                              selected={!!podcast.id && favoritedPodcastIds.has(podcast.id)}
                              onToggle={() => togglePodcastFavorite(podcast)}
                            />
                          ))}
                        </div>
                        {hasMorePodcasts && (
                          <button
                            onClick={loadMorePodcasts}
                            disabled={loadingMorePodcasts}
                            className="w-full mt-4 py-2 text-sm text-white/40 hover:text-white/60 transition-colors disabled:opacity-50"
                          >
                            {loadingMorePodcasts ? (
                              <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                            ) : (
                              "Load more podcasts"
                            )}
                          </button>
                        )}
                      </>
                    )}
                  </div>

                  <div className="flex items-center justify-between mt-6">
                    <button
                      onClick={() => goToStep(shouldSkipProfile ? 0 : 4, -1)}
                      className="text-sm text-white/40 hover:text-white/60 transition-colors"
                    >
                      ‹ Back
                    </button>
                    <div className="flex items-center gap-4">
                      <span className="text-sm text-white/40">
                        <strong className="text-white/70">{favoritedPodcastIds.size}</strong> selected
                      </span>
                      <PrimaryButton
                        onClick={() => {
                          captureEvent("onboarding_v2:podcasts_followed", { count: favoritedPodcastIds.size });
                          goToStep(3);
                        }}
                        disabled={favoritedPodcastIds.size < 3}
                      >
                        Continue <span className="text-lg">›</span>
                      </PrimaryButton>
                    </div>
                  </div>
                </GlassCard>
              </>
            )}

            {/* ── Step 3: Speakers ── */}
            {currentStep === 3 && (
              <>
                <Image
                  src="/dLogos_full_text_white.svg"
                  alt="dLogos"
                  width={140}
                  height={40}
                  className="h-8 w-auto mb-5"
                  priority
                />

                <GlassCard wide className="text-center">
                  <ProgressDots current={3} total={MAIN_STEP_COUNT} />
                  <h1 className="font-author text-2xl md:text-3xl font-bold text-white tracking-tight mb-2">
                    Select speakers you love
                  </h1>
                  <p className="text-sm text-white/50 mb-4">Follow at least 3 voices you want to hear from. You can always update these later.</p>

                  <div className="mb-4 text-left">
                    <KOLSearch
                      onKOLSelect={handleKOLSelect}
                      placeholder="Search speakers..."
                      className="w-full"
                      variant="gradient-bg"
                      ref={kolSearchRef}
                    />
                  </div>

                  <div className="max-h-[320px] overflow-y-auto rounded-xl -mx-1 px-1">
                    {loadingSpeakers ? (
                      <div className="flex justify-center py-12">
                        <Loader2 className="w-8 h-8 animate-spin text-white/40" />
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                          {displaySpeakers.map(kol => (
                            <OnboardingSpeakerCard
                              key={kol.x_handle}
                              kol={kol}
                              selected={!!kol.x_handle && favoritedSpeakerHandles.has(kol.x_handle)}
                              onToggle={() => toggleSpeakerFavorite(kol)}
                            />
                          ))}
                        </div>
                        {hasMoreSpeakers && (
                          <button
                            onClick={loadMoreSpeakers}
                            disabled={loadingMoreSpeakers}
                            className="w-full mt-4 py-2 text-sm text-white/40 hover:text-white/60 transition-colors disabled:opacity-50"
                          >
                            {loadingMoreSpeakers ? (
                              <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                            ) : (
                              "Load more speakers"
                            )}
                          </button>
                        )}
                      </>
                    )}
                  </div>

                  <div className="flex items-center justify-between mt-6">
                    <button
                      onClick={() => goToStep(2, -1)}
                      className="text-sm text-white/40 hover:text-white/60 transition-colors"
                    >
                      ‹ Back
                    </button>
                    <div className="flex items-center gap-4">
                      <span className="text-sm text-white/40">
                        <strong className="text-white/70">{favoritedSpeakerHandles.size}</strong> selected
                      </span>
                      <PrimaryButton
                        onClick={() => {
                          captureEvent("onboarding_v2:speakers_followed", { count: favoritedSpeakerHandles.size });
                          goToStep("aha");
                        }}
                        disabled={favoritedSpeakerHandles.size < 3}
                      >
                        Continue <span className="text-lg">›</span>
                      </PrimaryButton>
                    </div>
                  </div>
                </GlassCard>
              </>
            )}

            {/* ── Step 4: Profile ── */}
            {currentStep === 4 && (
              <>
                <Image
                  src="/dLogos_full_text_white.svg"
                  alt="dLogos"
                  width={140}
                  height={40}
                  className="h-8 w-auto mb-5"
                  priority
                />

                <GlassCard className="text-center">
                  <ProgressDots current={1} total={MAIN_STEP_COUNT} />
                  <h1 className="font-author text-2xl md:text-3xl font-bold text-white tracking-tight mb-2">
                    What should we call you?
                  </h1>
                  <p className="text-sm text-white/50 mb-8">Enter your first name — or skip it, you can add it later.</p>

                  <form onSubmit={handleProfileSubmit} className="space-y-4">
                    <GlassInput
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value.trim())}
                      placeholder="First name"
                      required
                    />

                    <PrimaryButton
                      type="submit"
                      disabled={isLoading || !firstName}
                      className="w-full mt-6"
                    >
                      {isLoading ? (
                        <><Loader2 className="h-4 w-4 animate-spin" /> {selectedFile ? "Uploading..." : "Saving..."}</>
                      ) : (
                        <>Continue <span className="text-lg">›</span></>
                      )}
                    </PrimaryButton>
                  </form>

                  <div className="mt-6 flex items-center justify-center gap-3">
                    <button
                      onClick={() => goToStep(0, -1)}
                      className="text-sm text-white/40 hover:text-white/60 transition-colors"
                    >
                      ‹ Back
                    </button>
                    <span className="text-white/15">|</span>
                    <button
                      onClick={() => {
                        captureEvent(ANALYTICS_EVENTS.onboarding.nameSkipped, { user_id: userInfo?.id });
                        goToStep(2);
                      }}
                      className="text-sm text-white/40 hover:text-white/60 transition-colors"
                    >
                      Skip
                    </button>
                  </div>
                </GlassCard>
              </>
            )}

            {/* ── Aha step: personalized nomination deck (terminal payoff) ── */}
            {currentStep === "aha" && (
              <>
                <Image
                  src="/dLogos_full_text_white.svg"
                  alt="dLogos"
                  width={140}
                  height={40}
                  className="h-8 w-auto mb-5"
                  priority
                />

                <GlassCard className="text-center">
                  <ProgressDots current={4} total={MAIN_STEP_COUNT} />
                  <h1 className="font-author text-2xl md:text-3xl font-bold text-white tracking-tight mb-2">
                    Here are Nominations you might love
                  </h1>
                  <p className="text-sm text-white/50 mb-6">
                    Based on the podcasts and speakers you picked, here are nominations already in motion. Vote now, or explore more later.
                  </p>

                  <NominationSuggestionDeck
                    nominations={ahaNominations}
                    isLoading={ahaLoading}
                    showSeeNomination
                    onVote={handleAhaVote}
                    onSeeNomination={handleAhaSeeNomination}
                    emptyTitle="Your feed is ready."
                    emptySubtitle="Explore your feed to start voting and shaping conversations."
                  />

                  <div className="flex items-center justify-between mt-6">
                    <button
                      onClick={() => goToStep(3, -1)}
                      className="text-sm text-white/40 hover:text-white/60 transition-colors"
                    >
                      ‹ Back
                    </button>
                    <PrimaryButton onClick={handleComplete}>
                      Explore your feed <span className="text-lg">›</span>
                    </PrimaryButton>
                  </div>
                </GlassCard>
              </>
            )}

            {/* ── Podcaster Step P1: Search ── */}
            {currentStep === "P1" && (
              <>
                <Image
                  src="/dLogos_full_text_white.svg"
                  alt="dLogos"
                  width={140}
                  height={40}
                  className="h-8 w-auto mb-5"
                  priority
                />

                <GlassCard className="text-center">
                  <p className="text-xs text-white/30 mb-2 uppercase tracking-[1.5px] font-semibold">Podcaster</p>
                  <h1 className="font-author text-2xl md:text-3xl font-bold text-white tracking-tight mb-2">
                    Find your podcast
                  </h1>
                  <p className="text-sm text-white/50 mb-4">Search by name to claim your page on dLogos</p>

                  <div className="mb-4 text-left">
                    <PodcastSearch
                      onPodcastSelect={(podcast) => {
                        setClaimPodcast(podcast);
                        goToStep("P2");
                      }}
                      placeholder="Search your podcast..."
                      className="w-full"
                      variant="gradient-bg"
                    />
                  </div>

                  <p className="text-sm text-white/40 mt-4">
                    Don&apos;t see it?{" "}
                    <button
                      onClick={() => {
                        setClaimPodcast(null);
                        goToStep("P2");
                      }}
                      className="text-dld-violet hover:text-dld-violet/80 transition-colors"
                    >
                      Let us know ›
                    </button>
                  </p>

                  <div className="mt-6">
                    <button
                      onClick={() => goToStep(0, -1)}
                      className="text-sm text-white/40 hover:text-white/60 transition-colors"
                    >
                      ‹ Back
                    </button>
                  </div>
                </GlassCard>
              </>
            )}

            {/* ── Podcaster Step P2: Claim ── */}
            {currentStep === "P2" && (
              <>
                <Image
                  src="/dLogos_full_text_white.svg"
                  alt="dLogos"
                  width={140}
                  height={40}
                  className="h-8 w-auto mb-5"
                  priority
                />

                <GlassCard className="text-center">
                  <p className="text-xs text-white/30 mb-2 uppercase tracking-[1.5px] font-semibold">Podcaster</p>
                  <h1 className="font-author text-2xl md:text-3xl font-bold text-white tracking-tight mb-2">
                    Claim {claimPodcast?.name || "Your Podcast"}
                  </h1>
                  <p className="text-sm text-white/50 mb-4">We&apos;ll verify ownership and get you set up</p>

                  {claimSubmitted ? (
                    <div className="py-6">
                      <motion.div
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        transition={{ type: "spring", stiffness: 200, damping: 15 }}
                        className="w-16 h-16 mx-auto mb-4 rounded-full bg-emerald-500/20 flex items-center justify-center"
                      >
                        <span className="text-2xl text-emerald-400">✓</span>
                      </motion.div>
                      <p className="text-sm text-white/70">We&apos;ll reach out within 24 hours</p>
                    </div>
                  ) : (
                    <>
                      <GlassInput
                        type="email"
                        value={claimEmail}
                        onChange={(e) => setClaimEmail(e.target.value)}
                        placeholder="your@email.com"
                      />

                      <PrimaryButton
                        onClick={handleClaimSubmit}
                        disabled={!claimEmail || claimSubmitting}
                        className="w-full mt-4"
                      >
                        {claimSubmitting ? (
                          <><Loader2 className="h-4 w-4 animate-spin" /> Submitting...</>
                        ) : (
                          <>Claim Podcast <span className="text-lg">›</span></>
                        )}
                      </PrimaryButton>
                    </>
                  )}

                  <div className="flex items-center my-6">
                    <div className="flex-1 h-px bg-white/10" />
                    <span className="px-4 text-xs text-white/30">or</span>
                    <div className="flex-1 h-px bg-white/10" />
                  </div>

                  {/* Book a call */}
                  <a
                    href="https://cal.com/briandlogos/podcast-partner"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-3 bg-white/[0.04] border border-white/[0.08] rounded-xl p-4 hover:bg-white/[0.06] transition-colors text-left"
                  >
                    <div className="w-10 h-10 rounded-full overflow-hidden flex-shrink-0">
                      <Image src="/brian.jpeg" alt="Brian Lowenstein" width={40} height={40} className="w-full h-full object-cover" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-white/90">Book a call with Brian</div>
                      <div className="text-xs text-white/40">Co-founder @ dLogos · 30 min</div>
                    </div>
                    <span className="text-dld-violet text-lg flex-shrink-0">›</span>
                  </a>

                  <div className="flex items-center justify-center gap-3 mt-6">
                    <button
                      onClick={() => goToStep("P1", -1)}
                      className="text-sm text-white/40 hover:text-white/60 transition-colors"
                    >
                      ‹ Back
                    </button>
                    <span className="text-white/15">|</span>
                    <button
                      onClick={() => goToStep(2)}
                      className="text-sm text-dld-violet hover:text-dld-violet/80 transition-colors"
                    >
                      Continue as a listener ›
                    </button>
                  </div>
                </GlassCard>
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}


"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { motion, useReducedMotion } from "framer-motion";
import { Check, Play, Video } from "lucide-react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { HexagonFanStack } from "@/components/ui/molecules/HexagonFanStack";
import { getInitials } from "@/utils/utils";
import { clipClock, type Crowd, type CrowdComment, type CrowdVideo } from "@/lib/spin/crowd";
import { PairHeader, SideRail, STILL_WALL_STYLE, useFits, useWide } from "@/app/_shared/sections/play/spin/FlowParts";
import { formatCount } from "@/lib/spin/spinLogic";
import { useAutoScroll } from "./useAutoScroll";
import s from "@/app/_shared/sections/play/spin/spin.module.css";
import { SpinRecorder } from "./SpinRecorder";
import type { SpinLanding, SpinRecording } from "@/lib/spin/types";
import { imageUrlOr } from "@/lib/images/renderable";

export interface VoiceDraft {
  comment: string;
  /** The take the fan kept, if any. It uploads against the vote once the vote lands. */
  recording: SpinRecording | null;
}

interface VoicePanelProps {
  landing: SpinLanding;
  draft: VoiceDraft;
  onDraft: (next: VoiceDraft) => void;
  /** Image URLs whose bytes are in; anything else shows initials. */
  loaded: Set<string>;
  /** A phone keyboard is up: the room steps aside and only the writing stays. */
  compact?: boolean;
  /** Who is really in on this pairing (useSpinRoom). Null while it loads. */
  room: Crowd | null;
}


/**
 * The screen after a yes: the room you just joined, and your turn to speak.
 *
 * On a phone it is one column, top to bottom: who is already in, what they
 * are saying, YOUR line in the middle of the screen, then video: the button to
 * record one and the clips other fans left. Words above the field, video
 * below it.
 *
 * With width to spare it opens into three: the comments run DOWN the left
 * edge, big fan videos run UP the right, and the middle is left alone for the
 * pair and the field.
 *
 * It has no button of its own. The arena's button zone carries the send
 * button (dimmed until there is something to send) with Skip and Spin again
 * under it.
 *
 * The room is real: the pairing's public supporters and what they wrote
 * (`useSpinRoom`). A pairing nobody has backed yet says so, and asks the fan
 * to be the first.
 */
export function VoicePanel({ landing, draft, onDraft, loaded, compact = false, room }: VoicePanelProps) {
  const [mode, setMode] = useState<"write" | "record">("write");
  const field = useRef<HTMLTextAreaElement | null>(null);
  const draftRef = useRef(draft);
  // Caught up with the draft once it is committed, before the recorder can report again.
  useLayoutEffect(() => {
    draftRef.current = draft;
  });
  // The recorder reports the transcript and then the take in the same tick, before a re-render: each
  // write must build on the last one, not on the draft this render saw, or the take erases the words.
  const patchDraft = (patch: Partial<VoiceDraft>) => {
    draftRef.current = { ...draftRef.current, ...patch };
    onDraft(draftRef.current);
  };
  const crowd: Crowd = useMemo(() => room ?? { count: 0, sampleCount: false, faces: [], comments: [], videos: [] }, [room]);

  // With a real keyboard the field is ready to type into. On a touch screen
  // focusing would throw a keyboard over the room before anyone has seen it.
  useEffect(() => {
    if (mode !== "write") return;
    if (window.matchMedia?.("(pointer: fine)").matches) field.current?.focus({ preventScroll: true });
  }, [mode]);

  const first = landing.speaker.name.split(" ")[0];
  const writing = mode === "write";
  const wide = useWide();
  const showRoom = writing && !compact && !wide;
  // With no wall and no clips under the field, the column has nothing to fill the page with, so it
  // centres what it does have rather than stacking from the top over a tall empty band. `justify-center`
  // is safe ONLY in that case: the sparse layout cannot outgrow the column, while a full wall can, and
  // centring an overflowing column puts its top out of reach (j483).
  const sparse = writing && !(showRoom && crowd.comments.length > 0) && !(showRoom && crowd.videos.length > 0);

  return (
    <motion.div
      className={
        wide
          ? "relative z-10 grid h-full w-full grid-cols-[minmax(180px,340px)_minmax(400px,520px)_minmax(180px,340px)] justify-center gap-8 px-6"
          : "relative z-10 h-full w-full"
      }
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -16, transition: { duration: 0.14 } }}
      transition={{ type: "spring", stiffness: 420, damping: 30 }}
      data-spin-voice={writing ? "write" : "video"}
      data-spin-layout={wide ? "wide" : "stacked"}
    >
      {wide && (crowd.comments.length > 0 ? <CommentRail comments={crowd.comments} /> : <div aria-hidden />)}
      <div className={wide ? "flex min-h-0 flex-col items-center justify-center pb-3 pt-1" : `mx-auto flex h-full w-full max-w-[520px] flex-col items-center px-5 pb-3 pt-1${sparse ? " justify-center" : ""}`}>
      <PairHeader landing={landing} loaded={loaded} receipt="Counted" />

      <h2 className="mt-2.5 flex-none text-center text-[min(clamp(30px,8vw,56px),8dvh)] font-semibold leading-[1] tracking-[-0.02em]">Why {first}?</h2>

      {/* What the comment is for, in the production flow's words. */}
      {!compact && (
        <p className="mt-2.5 flex-none text-center text-[15px] leading-snug text-white/70">
          Your comment adds depth and signals why {first} on {landing.show.name} would be valuable.
        </p>
      )}

      {/* Who is already in. Nothing while it loads: a zero would be a claim. */}
      {!compact && room && room.count === 0 && (
        <p className="mt-2.5 flex-none text-[15px] text-white/70" data-spin-crowd-count={0}>
          Nobody has asked for this yet. <span className="font-semibold text-[#ffcc5f]">Be the first.</span>
        </p>
      )}
      {!compact && room && room.count > 0 && (
        <div className="mt-2.5 flex flex-none items-center gap-2.5" data-spin-crowd-count={crowd.count}>
          <HexagonFanStack
            fans={crowd.faces}
            size={30}
            max={5}
            totalCount={crowd.count}
            gapColor="#0b0814"
            interactive={false}
            ariaLabel={`${formatCount(crowd.count)} fans already in`}
          />
          <p className="text-[15px] text-white/70">
            <span className="text-[19px] font-semibold tabular-nums text-[#ffcc5f]">{formatCount(crowd.count)}</span>{" "}
            {crowd.count === 1 ? "fan is" : "fans are"} in on this
          </p>
        </div>
      )}

      {writing ? (
        <>
          {/* What they are saying: the wall climbs on its own, above the field. */}
          {showRoom && crowd.comments.length > 0 && <CommentWall comments={crowd.comments} />}

          {/* Your line, in the middle of the screen. */}
          <textarea
            ref={field}
            value={draft.comment}
            onChange={(e) => onDraft({ ...draft, comment: e.target.value })}
            placeholder={`Why ${first} on ${landing.show.name}?`}
            rows={3}
            maxLength={280}
            className="mt-3 h-[96px] w-full flex-none resize-none rounded-3xl border border-[#ffcc5f]/45 bg-white/[0.06] p-4 text-[17px] leading-snug text-white placeholder-white/40 shadow-[0_0_44px_-14px_rgba(255,204,95,0.5)] outline-none transition focus:border-[#ffcc5f]/85 focus:bg-white/[0.09]"
            style={{ userSelect: "text" }}
          />

          <p className="mt-2 flex-none self-start text-[13.5px] text-white/45">It could also be featured throughout the dLogos ecosystem.</p>

          {/* Video, below the words: record one, then the ones fans left. */}
          {draft.recording ? (
            <div className="mt-3 flex h-12 w-full flex-none items-center justify-between rounded-full border border-emerald-400/40 bg-emerald-400/10 px-5 text-[15px]" data-spin-recorded>
              <span className="flex items-center gap-2 font-semibold text-emerald-200">
                <Check className="h-[18px] w-[18px]" aria-hidden />
                Video attached
              </span>
              <button type="button" onClick={() => onDraft({ ...draft, recording: null })} className="text-[13.5px] text-white/60 underline underline-offset-4 hover:text-white">
                Remove
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setMode("record")}
              className="mt-3 flex h-12 w-full flex-none items-center justify-center gap-2 rounded-full border border-white/20 text-[15px] font-semibold text-white/85 transition hover:border-white/50 hover:text-white"
              data-spin-record
            >
              <Video className="h-[18px] w-[18px]" aria-hidden />
              Record a video message
            </button>
          )}
          {showRoom && crowd.videos.length > 0 && <ClipStrip videos={crowd.videos} />}
        </>
      ) : (
        <SpinRecorder
          first={first}
          onUse={(recording) => {
            patchDraft({ recording });
            setMode("write");
          }}
          // What they said becomes the written why, never over something already typed.
          onTranscript={(text) => {
            if (!draftRef.current.comment.trim() && text.trim()) patchDraft({ comment: text.trim().slice(0, 280) });
          }}
          onClose={() => setMode("write")}
        />
      )}
      </div>
      {wide && (crowd.videos.length > 0 ? <ClipRail videos={crowd.videos} /> : <div aria-hidden />)}
    </motion.div>
  );
}

/** The wide screen's left edge: what fans are saying, falling. */
function CommentRail({ comments }: { comments: CrowdComment[] }) {
  return (
    <SideRail side="left" seconds={comments.length * 4.2} label="What fans are saying">
      {comments.map((c, i) => (
        <div key={`${c.fan.id}-${i}`} className="flex items-start gap-2.5" data-spin-wall-row>
          <HexagonVoterAvatar src={c.fan.imageUrl} alt="" initials={getInitials(c.fan.name)} size="sm" className="mt-0.5 flex-none" />
          <p className="rounded-2xl rounded-tl-md bg-white/[0.07] px-3.5 py-2.5 text-left text-[15px] leading-snug text-white/85">
            <span className="mb-0.5 block text-[12px] font-semibold text-[#5eead4]">{c.fan.name}</span>
            {c.text}
          </p>
        </div>
      ))}
    </SideRail>
  );
}

/** The wide screen's right edge: fan videos, big and bold, climbing. */
function ClipRail({ videos }: { videos: CrowdVideo[] }) {
  return (
    <SideRail side="right" seconds={videos.length * 7} label="Videos from fans">
      {videos.map((v, i) => (
        <ClipTile key={`${v.fan.id}-${i}`} video={v} big />
      ))}
    </SideRail>
  );
}

/**
 * The wall of what fans are saying. It climbs on its own and it is a real
 * scroller, so a thumb can drag it up or down to read at its own pace; it
 * picks the climb back up a moment after being let go (`useAutoScroll`). Two
 * copies of the list make it endless. Under reduced motion it is a plain list.
 */
function CommentWall({ comments }: { comments: CrowdComment[] }) {
  const scroller = useRef<HTMLDivElement | null>(null);
  const one = useRef<HTMLDivElement | null>(null);
  // A few comments fit without scrolling: they sit still, centred, shown once.
  const fits = useFits(scroller, one, comments.length);
  const still = Boolean(useReducedMotion()) || fits;
  useAutoScroll(scroller, { axis: "y", direction: -1, speed: 22, still, contentKey: comments.length });
  const copy = (hidden: boolean) => (
    <div ref={hidden ? undefined : one} className={`flex flex-col gap-2 ${fits ? "" : "pb-2"}`} aria-hidden={hidden || undefined}>
      {comments.map((c, i) => (
        <div key={`${c.fan.id}-${i}`} className={`flex max-w-[88%] items-start gap-2 ${fits ? "self-center" : i % 2 ? "self-end" : "self-start"}`} data-spin-wall-row>
          <HexagonVoterAvatar src={c.fan.imageUrl} alt="" initials={getInitials(c.fan.name)} size="xs" className="mt-0.5 flex-none" />
          <p className="rounded-2xl rounded-tl-md bg-white/[0.07] px-3 py-2 text-left text-[14px] leading-snug text-white/85">
            <span className="mr-1.5 text-[12px] font-semibold text-[#5eead4]">{c.fan.name}</span>
            {c.text}
          </p>
        </div>
      ))}
    </div>
  );
  return (
    <div
      ref={scroller}
      className={`${s.wall} ${s.wallHand} ${s.clips} mt-4 max-h-[16.5dvh] min-h-[56px] w-full flex-[2] sm:max-h-none${fits ? " flex flex-col justify-center" : ""}`}
      style={fits ? STILL_WALL_STYLE : undefined}
      data-spin-wall
      data-spin-wall-still={fits || undefined}
      aria-label="What fans are saying"
    >
      {copy(false)}
      {!still && copy(true)}
    </div>
  );
}

/** The clips fans left, in a row you can flick through. Hidden on a short screen, where the field needs the room. */
function ClipStrip({ videos }: { videos: CrowdVideo[] }) {
  return (
    <div
      className={`${s.clips} -mx-5 mt-4 flex min-h-[100px] w-[calc(100%+2.5rem)] max-w-none flex-1 snap-x snap-mandatory scroll-px-5 gap-2.5 overflow-x-auto px-5 [@media(max-height:700px)]:hidden`}
      style={{ maxHeight: 170 }}
      data-spin-clips
      aria-label="Videos from fans"
    >
      {videos.map((v, i) => (
        <ClipTile key={`${v.fan.id}-${i}`} video={v} />
      ))}
    </div>
  );
}

function ClipTile({ video, big = false }: { video: CrowdVideo; big?: boolean }) {
  const [failed, setFailed] = useState(false);
  const src = imageUrlOr(video.fan.imageUrl, "");
  return (
    <div className={`relative aspect-[3/4] flex-none overflow-hidden border border-white/10 bg-[radial-gradient(ellipse_at_50%_30%,#2a2440,#0b0814_78%)] ${big ? "w-full rounded-3xl" : "h-full snap-start rounded-2xl"}`} data-spin-clip>
      {src && !failed ? (
        <Image src={src} alt="" fill sizes={big ? "(min-width: 1024px) 420px, 90vw" : "128px"} draggable={false} onError={() => setFailed(true)} className="object-cover" />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center text-[15px] font-semibold text-white/50">{getInitials(video.fan.name)}</span>
      )}
      <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-black/25" aria-hidden />
      <span className={`absolute rounded-full bg-black/60 font-semibold tabular-nums text-white/90 ${big ? "right-3 top-3 px-2.5 py-1 text-[13px]" : "right-1.5 top-1.5 px-1.5 py-0.5 text-[10px]"}`}>{clipClock(video.duration)}</span>
      <span className={`absolute left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 backdrop-blur-sm ${big ? "top-[40%] h-14 w-14" : "top-[30%] h-7 w-7"}`} aria-hidden>
        <Play className={`translate-x-[1px] fill-white text-white ${big ? "h-6 w-6" : "h-3 w-3"}`} />
      </span>
      <span className={`absolute text-left ${big ? "inset-x-4 bottom-3.5" : "inset-x-2 bottom-1.5"}`}>
        <span className={`block font-semibold text-white ${big ? "text-[clamp(17px,1.9vw,23px)] leading-[1.08] tracking-[-0.01em]" : "text-[11px] leading-[1.15]"}`}>{video.hook}</span>
        <span className={`block text-white/60 ${big ? "mt-1.5 text-[13px]" : "mt-0.5 text-[10px]"}`}>{video.fan.name}</span>
      </span>
    </div>
  );
}

"use client";

import React, { useRef, useState } from "react";
import { Button } from "@/components/ui/atoms/button/Button";
import { PersonMark, ShowMark } from "./Marks";
import { Sheet, SheetBody, SheetFoot } from "./Sheet";
import s from "./swipe.module.css";
import type { SwipeRoom } from "@/lib/swipe/types";

const MAX = 280;

interface WhySheetProps {
  room: SwipeRoom | null;
  /** Keep the vote waiting and go back to the deck. */
  onCancel: () => void;
  /** Send the vote now, with these words in the same request. */
  onSend: (comment: string) => void;
}

/**
 * Why this conversation, in the fan's words. It rides on the vote itself, so
 * the host and the Slack alert see it with the vote (g99). Closing keeps the
 * vote waiting; nothing is lost.
 */
export function WhySheet({ room, onCancel, onSend }: WhySheetProps) {
  const [text, setText] = useState("");
  const field = useRef<HTMLTextAreaElement | null>(null);
  // Another room opened: its why starts empty.
  const [shownRoom, setShownRoom] = useState(room);
  if (room !== shownRoom) {
    setShownRoom(room);
    if (room) setText("");
  }
  const words = text.trim();

  return (
    <Sheet open={Boolean(room)} onClose={onCancel} title="Why this conversation?" sub="One line is enough. Hosts read these." name="why" initialFocus={field}>
      {room && (
        <>
          <SheetBody>
            <div className={s.pairLine}>
              <span className={s.mark36}>
                <PersonMark name={room.guest} image={room.guestImage} />
              </span>
              <span className={s.mark36}>
                <ShowMark name={room.show} image={room.showImage} />
              </span>
              <span>
                {room.guest} <span className="font-normal text-[var(--ink-muted)]">on</span> {room.show}
              </span>
            </div>
            <textarea
              ref={field}
              className={s.textarea}
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, MAX))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && words) onSend(words);
              }}
              placeholder={`What should ${room.guest} and ${room.show} get into?`}
              rows={4}
              maxLength={MAX}
              aria-label="Why you want this conversation"
              data-swipe-why
            />
            <div className={s.counter}>
              {text.length}/{MAX}
            </div>
          </SheetBody>
          <SheetFoot>
            <Button variant="secondary" size="lg" onClick={onCancel} data-swipe-why-cancel>
              Not now
            </Button>
            <Button variant="primary" size="lg" disabled={!words} onClick={() => onSend(words)} data-swipe-why-send>
              Send with my vote
            </Button>
          </SheetFoot>
        </>
      )}
    </Sheet>
  );
}

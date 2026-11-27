import type { KeyboardEventHandler, ReactNode, Ref } from "react";
import type { Placement } from "../_lib/content";
import s from "./sponsors.module.css";

/** What the live viewer adds to the markup: its refs and handlers. The server's view has none. */
export interface PlacementControls {
  rootRef: Ref<HTMLDivElement>;
  tabRef: (i: number) => (node: HTMLButtonElement | null) => void;
  onPick: (i: number) => void;
  onKeyDown: KeyboardEventHandler;
  onHold: (held: boolean) => void;
  onBlur: (event: React.FocusEvent<HTMLDivElement>) => void;
  onTurn: () => void;
}

/**
 * "Where your name goes": four placements beside a frame that shows each one. One state of it, as
 * markup: the server renders the first placement (in the HTML, no JavaScript) and
 * `islands/PlacementViewer.tsx` renders this same view as it turns. The mockups are server markup
 * handed in as `views`.
 *
 * The turn is the active item's progress bar (a CSS animation, `cycling`): when the bar fills, the
 * next placement shows. The views share one cell, so the frame is as tall as the tallest and
 * turning never moves the page; shorter views sit centred in it. A view listed in `cropViews` (the
 * long sponsors-section mockup) does not size the frame: it fills it from the top and fades out at
 * the bottom, like a screenshot of a longer page.
 */
export function PlacementView({
  intro,
  note,
  placements,
  views,
  cropViews = [],
  index = 0,
  touched = false,
  cycling = false,
  controls,
}: {
  intro: ReactNode;
  note: ReactNode;
  placements: Placement[];
  views: ReactNode[];
  cropViews?: number[];
  index?: number;
  touched?: boolean;
  cycling?: boolean;
  controls?: PlacementControls;
}) {
  const count = Math.min(placements.length, views.length);

  return (
    <div
      ref={controls?.rootRef}
      className={s.placeGrid}
      onPointerEnter={controls && (() => controls.onHold(true))}
      onPointerLeave={controls && (() => controls.onHold(false))}
      onFocus={controls && (() => controls.onHold(true))}
      onBlur={controls?.onBlur}
    >
      <div className={s.placeSide}>
        {intro}
        <div
          className={s.placeList}
          role="tablist"
          aria-label="Where your name goes"
          aria-orientation="vertical"
          data-cycling={cycling ? "" : undefined}
          onKeyDown={controls?.onKeyDown}
        >
          {placements.slice(0, count).map((p, i) => {
            const active = i === index;
            return (
              <button
                key={p.title}
                ref={controls?.tabRef(i)}
                type="button"
                role="tab"
                id={`placement-tab-${i}`}
                aria-selected={active}
                aria-controls={`placement-view-${i}`}
                tabIndex={active ? 0 : -1}
                className={s.placeItem}
                data-active={active ? "" : undefined}
                onClick={controls && (() => controls.onPick(i))}
              >
                <span className={s.placeN}>{i + 1}</span>
                <span className={s.placeText}>
                  <span className={s.placeTitle}>{p.title}</span>
                  <span className={s.placeBody}>{p.body}</span>
                </span>
                {active && !touched && (
                  <span key={index} className={s.placeProgress} aria-hidden="true" onAnimationEnd={controls?.onTurn} />
                )}
              </button>
            );
          })}
        </div>
        {note}
      </div>

      <div className={s.frame}>
        <div className={s.frameBar}>
          <span className={s.frameCaption} aria-live="polite">
            {placements[index]?.caption}
          </span>
          <span className={s.frameDots} aria-hidden="true">
            {placements.slice(0, count).map((p, i) => (
              <span key={p.title} className={s.frameDot} data-active={i === index ? "" : undefined} />
            ))}
          </span>
        </div>
        <div className={s.frameStack}>
          {views.slice(0, count).map((view, i) => (
            <div
              key={i}
              id={`placement-view-${i}`}
              role="tabpanel"
              aria-labelledby={`placement-tab-${i}`}
              aria-hidden={i !== index}
              className={s.frameLayer}
              data-active={i === index ? "" : undefined}
              data-crop={cropViews.includes(i) ? "" : undefined}
            >
              {view}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

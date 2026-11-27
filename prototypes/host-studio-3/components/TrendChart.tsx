"use client";

import React, { useState } from "react";
import { trendPoints } from "./studioLogic";
import { formatCount } from "./studioLogic";

interface TrendChartProps {
  votes: number[];
  questions: number[];
  className?: string;
}

const W = 320;
const H = 140;
const PAD_X = 10;
const PAD_TOP = 12;
const PAD_BOTTOM = 26;

/**
 * Demand over eight weeks: how many people arrived, and how many of them left a
 * question. Two series, two units, so each is normalised against its OWN peak
 * and the legend states both peaks — plotting 420 votes and 18 questions on one
 * absolute axis would draw the questions flat along the floor and hide the very
 * thing the second series exists to show. The shapes are comparable, the
 * magnitudes are printed rather than implied.
 *
 * Hand-rolled rather than a chart library: this is the Sparkline one step up,
 * and the prototype adds no dependencies.
 */
export function TrendChart({ votes, questions, className = "" }: TrendChartProps) {
  const [active, setActive] = useState<number | null>(null);

  const points = trendPoints(votes, questions);
  if (points.length < 2) return null;

  const voteMax = Math.max(...points.map((p) => p.votes), 1);
  const questionMax = Math.max(...points.map((p) => p.questions), 1);

  const stepX = (W - PAD_X * 2) / (points.length - 1);
  const x = (i: number) => PAD_X + i * stepX;
  const y = (value: number, max: number) => PAD_TOP + (1 - value / max) * (H - PAD_TOP - PAD_BOTTOM);

  const line = (pick: (i: number) => number, max: number) =>
    points.map((p, i) => `${x(i).toFixed(1)},${y(pick(i), max).toFixed(1)}`).join(" ");

  const shown = active === null ? points.length - 1 : active;
  const current = points[shown];

  return (
    <div data-trend-chart className={className}>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="flex items-center gap-1.5 text-[11px] text-gray-500 dark:text-gray-400">
          <span aria-hidden className="h-0.5 w-4 rounded-full bg-dld-violet" />
          Votes, peak <span className="tabular-nums">{formatCount(voteMax)}</span>
        </span>
        <span className="flex items-center gap-1.5 text-[11px] text-gray-500 dark:text-gray-400">
          <span aria-hidden className="h-0.5 w-4 rounded-full bg-[#947845] dark:bg-[#FFCC5F]" />
          Questions, peak <span className="tabular-nums">{formatCount(questionMax)}</span>
        </span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-2 h-40 w-full"
        role="img"
        aria-label={`Votes and questions over the last ${points.length} weeks`}
      >
        {/* Floor, so the lines have something to sit on. */}
        <line
          x1={PAD_X}
          y1={H - PAD_BOTTOM}
          x2={W - PAD_X}
          y2={H - PAD_BOTTOM}
          className="stroke-gray-200 dark:stroke-white/10"
          strokeWidth={1}
        />

        {active !== null && (
          <line
            x1={x(active)}
            y1={PAD_TOP}
            x2={x(active)}
            y2={H - PAD_BOTTOM}
            className="stroke-gray-300 dark:stroke-white/20"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
        )}

        <polyline
          points={line((i) => points[i]?.votes ?? 0, voteMax)}
          fill="none"
          className="stroke-dld-violet"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polyline
          points={line((i) => points[i]?.questions ?? 0, questionMax)}
          fill="none"
          className="stroke-[#947845] dark:stroke-[#FFCC5F]"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="4 3"
        />

        {points.map((p, i) => (
          <g key={p.index}>
            <circle
              cx={x(i)}
              cy={y(p.votes, voteMax)}
              r={i === shown ? 4 : 2.5}
              className="fill-dld-violet"
            />
            <circle
              cx={x(i)}
              cy={y(p.questions, questionMax)}
              r={i === shown ? 4 : 2.5}
              className="fill-[#947845] dark:fill-[#FFCC5F]"
            />
            {/* One full-height hit area per week: pointing anywhere in the
                column selects it, which is far easier than hitting a 4px dot. */}
            <rect
              data-trend-week={i}
              tabIndex={0}
              role="button"
              aria-label={`${p.label}: ${p.votes} votes, ${p.questions} questions`}
              x={x(i) - stepX / 2}
              y={PAD_TOP}
              width={stepX}
              height={H - PAD_TOP - PAD_BOTTOM}
              fill="transparent"
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              className="cursor-pointer focus:outline-none"
            />
          </g>
        ))}
      </svg>

      {current && (
        <div
          data-trend-readout
          className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-gray-500 dark:text-gray-400"
        >
          <span className="font-medium text-gray-900 dark:text-white">{current.label}</span>
          <span>
            <span className="tabular-nums font-semibold text-gray-900 dark:text-white">
              {formatCount(current.votes)}
            </span>{" "}
            votes
          </span>
          <span>
            <span className="tabular-nums font-semibold text-gray-900 dark:text-white">
              {formatCount(current.questions)}
            </span>{" "}
            questions
          </span>
        </div>
      )}
    </div>
  );
}

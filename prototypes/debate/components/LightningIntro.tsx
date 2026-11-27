"use client";

import React from "react";

/**
 * One-shot lightning strike that splits the hero on first paint:
 *   1. A bright white flash washes the hero (≈150ms).
 *   2. A jagged bolt is drawn top→bottom through the centre (≈600ms).
 *   3. A shockwave ring expands outward from the impact point (≈700ms).
 *   4. Everything fades out by ~1500ms total.
 *
 * Pure CSS — no JS scheduling, no re-trigger, no interaction. Pointer-events
 * are disabled so the strike can never block a CTA.
 */
export function LightningIntro() {
  return (
    <div
      className="dld-lightning pointer-events-none absolute inset-0 z-20 overflow-hidden"
      aria-hidden="true"
    >
      {/* Full-bleed white flash */}
      <div className="dld-flash absolute inset-0 bg-white" />

      {/* The bolt */}
      <svg
        className="dld-bolt absolute left-1/2 top-0 h-full -translate-x-1/2"
        width="120"
        height="100%"
        viewBox="0 0 120 600"
        preserveAspectRatio="none"
        fill="none"
      >
        <defs>
          <linearGradient id="dld-bolt-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff" stopOpacity="1" />
            <stop offset="60%" stopColor="#fde68a" stopOpacity="1" />
            <stop offset="100%" stopColor="#fbbf24" stopOpacity="0.9" />
          </linearGradient>
          <filter id="dld-bolt-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="6" result="b1" />
            <feGaussianBlur stdDeviation="16" result="b2" />
            <feMerge>
              <feMergeNode in="b2" />
              <feMergeNode in="b1" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <path
          d="M62 0 L40 130 L70 145 L34 290 L78 305 L46 470 L82 480 L52 600"
          stroke="url(#dld-bolt-grad)"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
          filter="url(#dld-bolt-glow)"
          className="dld-bolt-path"
        />
      </svg>

      {/* Shockwave ring from the impact point (~center) */}
      <div className="dld-shock absolute left-1/2 top-1/2 h-20 w-20 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-amber-300" />

      <style jsx>{`
        .dld-lightning {
          animation: dld-fadeout 1500ms ease-out forwards;
        }
        .dld-flash {
          opacity: 0;
          animation: dld-flash 350ms ease-out forwards;
          animation-delay: 80ms;
        }
        .dld-bolt-path {
          stroke-dasharray: 1400;
          stroke-dashoffset: 1400;
          animation: dld-strike 520ms cubic-bezier(0.2, 0.7, 0.2, 1) forwards;
          animation-delay: 120ms;
        }
        .dld-shock {
          opacity: 0;
          transform: translate(-50%, -50%) scale(0);
          animation: dld-shock 700ms cubic-bezier(0.16, 0.84, 0.44, 1) forwards;
          animation-delay: 480ms;
        }
        @keyframes dld-flash {
          0%   { opacity: 0; }
          12%  { opacity: 0.85; }
          100% { opacity: 0; }
        }
        @keyframes dld-strike {
          to { stroke-dashoffset: 0; }
        }
        @keyframes dld-shock {
          0%   { transform: translate(-50%, -50%) scale(0); opacity: 0.9; }
          100% { transform: translate(-50%, -50%) scale(12); opacity: 0; }
        }
        @keyframes dld-fadeout {
          0%, 80% { opacity: 1; }
          100%    { opacity: 0; }
        }
        @media (prefers-reduced-motion: reduce) {
          .dld-lightning,
          .dld-flash,
          .dld-bolt-path,
          .dld-shock {
            animation: none;
            opacity: 0;
          }
        }
      `}</style>
    </div>
  );
}

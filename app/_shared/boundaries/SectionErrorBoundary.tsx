"use client";

import { Component, type ReactNode } from "react";

/**
 * Per-section error isolation.
 *
 * `error.tsx` is per ROUTE SEGMENT, so it would replace the entire page — the
 * wrong granularity when the whole point of this design is that one failing
 * section renders empty rather than taking the page down (the Pages route's
 * own posture: a rejected RPC degrades to that section's empty state, never
 * a 500). A React error boundary is the only mechanism finer than a route
 * segment, and error boundaries must be Client Components — there is no
 * Server Component equivalent.
 *
 * It does NOT make its children client. `children` is passed through as a
 * prop from a Server Component parent, so whatever's rendered inside stays
 * server-rendered — this is the standard client-wrapper-around-server-children
 * composition, the same shape `SectionNavHighlight`'s sibling relationship to
 * the sections it observes uses.
 *
 * No dependency added for this (`react-error-boundary` isn't installed): the
 * repo has no error boundary today, and this is smaller than a dependency.
 */
type Props = { fallback: ReactNode; sectionId: string; children: ReactNode };
type State = { hasError: boolean; message?: string };

export class SectionErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message };
  }

  componentDidCatch(error: Error) {
    // Same `[<page>]` keyword family the loaders' timing lines use, so one grep
    // finds both the timing data and any section that actually failed.
    console.error("[section-error]", JSON.stringify({ sectionId: this.props.sectionId, message: error.message, stack: error.stack }));
  }

  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

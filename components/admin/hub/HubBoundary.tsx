"use client";
import { Component, Suspense, type ReactNode } from "react";

/**
 * A hub read's two non-happy states in one wrapper: `<Suspense>` with the section's skeleton while
 * the promise (`useResource`) is pending, and a stated failure with a retry when it rejects (the
 * no-silent-failures rule: a failed read never looks like an empty one or an endless load). The
 * failure shows the action's own sentence (`hubAction` / the envelope's message) when it has one.
 */
type Props = { fallback: ReactNode; onRetry: () => unknown; failed: (message: string, retry: () => void) => ReactNode; children: ReactNode };
type State = { failed: boolean; message: string };

class Catch extends Component<Omit<Props, "fallback">, State> {
  state: State = { failed: false, message: "" };

  static getDerivedStateFromError(error: unknown): State {
    return { failed: true, message: error instanceof Error ? error.message : "" };
  }

  render() {
    if (this.state.failed) {
      const retry = () => {
        this.props.onRetry();
        this.setState({ failed: false, message: "" });
      };
      return this.props.failed(this.state.message, retry);
    }
    return this.props.children;
  }
}

export function HubBoundary({ fallback, onRetry, failed, children }: Props) {
  return (
    <Catch onRetry={onRetry} failed={failed}>
      <Suspense fallback={fallback}>{children}</Suspense>
    </Catch>
  );
}

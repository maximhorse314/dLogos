// Tests never reach a real backend (ops-runner, Slack, Resend): the shell or .env.local may export live endpoints and keys
// (OPS_RUNNER_URL pointed at the staging ops-runner on 2026-10-16 and a test posted a job there).
for (const name of ["OPS_RUNNER_URL", "WORKER_API_KEY", "SLACK_FEEDBACK_WEBHOOK", "NEXT_PUBLIC_SLACK_FEEDBACK_WEBHOOK", "NEXT_PUBLIC_SLACK_START_PETITION_WEBHOOK", "SLACK_BOT_TOKEN", "RESEND_API_KEY"]) delete process.env[name];

import "@testing-library/jest-dom";

// Polyfill TextEncoder for SSR tests
if (typeof global.TextEncoder === "undefined") {
  const { TextEncoder, TextDecoder } = require("util");
  global.TextEncoder = TextEncoder;
  global.TextDecoder = TextDecoder;
}

// Mock next/router
jest.mock("next/router", () => ({
  useRouter: jest.fn(() => ({
    push: jest.fn(),
    replace: jest.fn(),
    prefetch: jest.fn(),
    query: {},
    pathname: "/",
    asPath: "/",
    events: {
      on: jest.fn(),
      off: jest.fn(),
      emit: jest.fn(),
    },
  })),
}));

// Mock next/image
jest.mock("next/image", () => ({
  __esModule: true,
  // next/image's own props (fill, priority, ...) are not <img> attributes; React warns when they
  // reach the DOM, so the stand-in drops them as the real component does.
  default: ({ fill, priority, placeholder, blurDataURL, loader, quality, unoptimized, overrideSrc, onLoadingComplete, ...props }) => {
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
    return <img {...props} />;
  },
}));

// Browser globals exist only in the jsdom environment; route-handler tests run in node
// (`@jest-environment node`) for the Fetch API globals.
if (typeof window !== "undefined") {
  // Mock window.matchMedia
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: jest.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
    })),
  });

  // Mock IntersectionObserver
  class MockIntersectionObserver {
    observe = jest.fn();
    unobserve = jest.fn();
    disconnect = jest.fn();
  }

  Object.defineProperty(window, "IntersectionObserver", {
    writable: true,
    value: MockIntersectionObserver,
  });

  // Mock ResizeObserver
  class MockResizeObserver {
    observe = jest.fn();
    unobserve = jest.fn();
    disconnect = jest.fn();
  }

  Object.defineProperty(window, "ResizeObserver", {
    writable: true,
    value: MockResizeObserver,
  });
}

// jsdom implements window.scrollTo but NOT Element.prototype.scrollTo, so any component
// that scrolls its own container (AppShell resets its <main> to the top on route change)
// throws here and nowhere else. A no-op keeps the gap from reading as a product bug.
if (typeof Element !== "undefined" && !Element.prototype.scrollTo) {
  Element.prototype.scrollTo = function scrollTo() {};
}

// jsdom has no canvas backend: getContext/toDataURL return null and toBlob never calls back,
// but each also reports "Not implemented" on the console. Same results, without the noise,
// so canvas code takes its documented no-canvas path. A test that needs drawing mocks these.
if (typeof HTMLCanvasElement !== "undefined") {
  HTMLCanvasElement.prototype.getContext = function getContext() {
    return null;
  };
  HTMLCanvasElement.prototype.toDataURL = function toDataURL() {
    return null;
  };
  HTMLCanvasElement.prototype.toBlob = function toBlob() {};
}

// jsdom reports window.scrollTo as "Not implemented" (and does nothing); a silent no-op.
if (typeof window !== "undefined") {
  window.scrollTo = function scrollTo() {};
}

// Suppress console errors during tests (optional, comment out if you want to see them)
// global.console.error = jest.fn();

import {
  ONBOARDING_REQUEST_EVENT,
  adoptAuthParam,
  asOnboardingMethod,
  clearOnboarding,
  markOnboarded,
  pendingOnboarding,
  rememberOnboarding,
  requestOnboarding,
  wasOnboarded,
  withOnboarding,
} from "../trigger";

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  window.history.replaceState(null, "", "/spin?pick=1");
  jest.useRealTimers();
});

describe("onboarding trigger", () => {
  it("records a request, announces it, and keeps it until cleared", () => {
    const heard = jest.fn();
    window.addEventListener(ONBOARDING_REQUEST_EVENT, heard);
    requestOnboarding("email");
    window.removeEventListener(ONBOARDING_REQUEST_EVENT, heard);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(pendingOnboarding()).toBe("email");
    expect(pendingOnboarding()).toBe("email");
    clearOnboarding();
    expect(pendingOnboarding()).toBeNull();
  });

  it("remembers without announcing", () => {
    const heard = jest.fn();
    window.addEventListener(ONBOARDING_REQUEST_EVENT, heard);
    rememberOnboarding("x");
    window.removeEventListener(ONBOARDING_REQUEST_EVENT, heard);
    expect(heard).not.toHaveBeenCalled();
    expect(pendingOnboarding()).toBe("x");
  });

  it("forgets a request after an hour", () => {
    jest.useFakeTimers({ now: new Date("2026-09-29T10:00:00Z") });
    requestOnboarding("x");
    jest.setSystemTime(new Date("2026-09-29T11:00:01Z"));
    expect(pendingOnboarding()).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it("remembers which accounts finished onboarding in this browser", () => {
    expect(wasOnboarded("p1")).toBe(false);
    markOnboarded("p1");
    markOnboarded("p1");
    expect(wasOnboarded("p1")).toBe(true);
    expect(wasOnboarded("p2")).toBe(false);
    expect(JSON.parse(localStorage.getItem("dlogos_onboarded") ?? "[]")).toEqual(["p1"]);
  });

  it("knows the three sign-in methods and nothing else", () => {
    expect(asOnboardingMethod("email")).toBe("email");
    expect(asOnboardingMethod("google")).toBe("google");
    expect(asOnboardingMethod("signin")).toBeNull();
    expect(asOnboardingMethod(null)).toBeNull();
  });

  it("puts ?auth= on a same-site path, keeping its query and hash", () => {
    expect(withOnboarding("/podcasts/jre?tab=votes#shape", "email")).toBe("/podcasts/jre?tab=votes&auth=email#shape");
    expect(withOnboarding("/?auth=x", "google")).toBe("/?auth=google");
    expect(withOnboarding("/explore", null)).toBe("/explore");
  });

  it("adopts a callback's ?auth= on a page that drops it, and takes it off the URL", () => {
    window.history.replaceState(null, "", "/spin?pick=1&auth=google");
    adoptAuthParam();
    expect(pendingOnboarding()).toBe("google");
    expect(window.location.search).toBe("?pick=1");
  });

  it("strips an ?auth= that isn't a sign-in method without recording anything", () => {
    window.history.replaceState(null, "", "/swipe?auth=signin");
    adoptAuthParam();
    expect(pendingOnboarding()).toBeNull();
    expect(window.location.search).toBe("");
  });
});

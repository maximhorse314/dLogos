import { isMobileUserAgent, isXInAppBrowser } from "../device";

const SAFARI_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

describe("isXInAppBrowser", () => {
  it("spots X's in-app browser on iPhone and Android", () => {
    expect(isXInAppBrowser(`${SAFARI_IPHONE.replace(" Safari/604.1", "")} Twitter for iPhone/10.62`)).toBe(true);
    expect(
      isXInAppBrowser(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/129.0 Mobile Safari/537.36 TwitterAndroid",
      ),
    ).toBe(true);
  });

  it("is false for ordinary browsers and for X's link crawler", () => {
    expect(isXInAppBrowser(SAFARI_IPHONE)).toBe(false);
    expect(isXInAppBrowser("Twitterbot/1.0")).toBe(false);
    expect(isXInAppBrowser(null)).toBe(false);
    expect(isXInAppBrowser(undefined)).toBe(false);
  });

  it("takes the first header value when given several", () => {
    expect(isXInAppBrowser(["TwitterAndroid", SAFARI_IPHONE])).toBe(true);
  });
});

describe("isMobileUserAgent", () => {
  it("still classifies phones", () => {
    expect(isMobileUserAgent(SAFARI_IPHONE)).toBe(true);
  });
});

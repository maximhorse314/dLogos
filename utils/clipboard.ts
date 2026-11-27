// Robust clipboard copy for the browser.
//
// `navigator.clipboard.writeText` is the happy path but it silently rejects in
// insecure contexts, when the document isn't focused, or when permissions are
// denied — which is why a bare `navigator.clipboard?.writeText(x)` "does nothing"
// for the user. This helper falls back to a hidden-textarea + execCommand and
// reports whether the copy actually succeeded so callers can give feedback.
export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    if (typeof document === "undefined") return false;
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "0";
    ta.style.left = "0";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Copy text that is still being built (e.g. it needs a fetch first) without losing
 * the click's user activation. Safari only allows a clipboard write STARTED inside
 * the gesture, so call this synchronously from the click handler: the write starts
 * now with a promised blob and completes when the text resolves. Where ClipboardItem
 * is unavailable it awaits the text and falls back to `copyText`. Resolves false for
 * empty text (nothing to copy) or a failed write.
 */
export async function copyTextWhenReady(text: Promise<string>): Promise<boolean> {
  if (typeof window !== "undefined" && typeof window.ClipboardItem === "function" && navigator.clipboard?.write) {
    try {
      const blob = text.then((t) => {
        if (!t) throw new Error("empty");
        return new Blob([t], { type: "text/plain" });
      });
      await navigator.clipboard.write([new window.ClipboardItem({ "text/plain": blob })]);
      return true;
    } catch {
      // fall through: empty text, or a browser that refused the promised write
    }
  }
  try {
    const t = await text;
    return t ? copyText(t) : false;
  } catch {
    return false;
  }
}

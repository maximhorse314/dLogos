import { toast } from "sonner";
import { publicPageUrl } from "./studioLogic";

/**
 * Copy + confirm, in one call. Kept out of studioLogic.ts so that module
 * stays DOM-free and unit-testable.
 *
 * The execCommand branch is a real fallback, not decoration: navigator
 * .clipboard is undefined outside a secure context and throws outright when
 * the document isn't focused (which is exactly what happens in a headless
 * browser run), and a silent copy failure is worse than an ugly one.
 */
export async function copyText(text: string, message: string, description?: string): Promise<void> {
  const confirm = () => toast.success(message, description ? { description } : undefined);

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      confirm();
      return;
    }
  } catch {
    // fall through to the legacy path
  }

  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    confirm();
  } catch {
    toast.error("Couldn't copy. Select the text and copy manually.");
  }
}

/**
 * THE way to hand a host their page link, wherever the affordance sits.
 *
 * Same URL, same confirmation, one call — so the checklist step, the "do this
 * next" card and the Overview button cannot drift into three wordings of the
 * same thing, which is what they were doing.
 */
export function copyPageLink(slug: string): Promise<void> {
  return copyText(publicPageUrl(slug), "Page link copied", "Drop it in your bio and show notes.");
}

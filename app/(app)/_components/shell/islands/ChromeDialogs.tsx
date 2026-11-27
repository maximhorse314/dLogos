"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { CHROME_DIALOG_EVENT, type ChromeDialog } from "./chromeDialogBus";
import { LazyToaster } from "./LazyToaster";

// Each dialog's chunk is fetched the first time it opens, never with the bar.
const SearchOverlayHost = dynamic(() => import("./SearchOverlayHost").then((m) => m.SearchOverlayHost), {
  ssr: false,
  loading: () => null,
});
const FeedbackDialog = dynamic(() => import("./FeedbackDialog").then((m) => m.FeedbackDialog), {
  ssr: false,
  loading: () => null,
});
const HelpDialog = dynamic(() => import("./HelpDialog").then((m) => m.HelpDialog), {
  ssr: false,
  loading: () => null,
});

/**
 * The signed-in chrome's dialogs — search (⌘K), Feedback, Help — plus the
 * toaster they report through. One host for both bars (see `chromeDialogBus`);
 * `SiteTopBar` mounts it outside its `hidden md:block` wrapper so it works at
 * every width. Renders nothing until something opens.
 */
export function ChromeDialogs() {
  const [open, setOpen] = useState<ChromeDialog | null>(null);
  const [toasterWanted, setToasterWanted] = useState(false);

  useEffect(() => {
    const onOpen = (e: Event) => {
      setOpen((e as CustomEvent<ChromeDialog>).detail);
      setToasterWanted(true);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setOpen("search");
        setToasterWanted(true);
      }
    };
    window.addEventListener(CHROME_DIALOG_EVENT, onOpen);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(CHROME_DIALOG_EVENT, onOpen);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const close = () => setOpen(null);

  return (
    <>
      {open === "search" && <SearchOverlayHost onClose={close} />}
      {open === "feedback" && <FeedbackDialog onClose={close} />}
      {open === "help" && <HelpDialog onClose={close} />}
      {toasterWanted && <LazyToaster />}
    </>
  );
}

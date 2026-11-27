"use client";

import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { whenNear } from "./whenNear";

const loadForm = () => import("./NewsletterForm").then((m) => m.NewsletterForm);

/**
 * The signup's code arrives when the footer comes within 900px of the viewport
 * (or on the first focus or pointer over the field, whichever is sooner).
 * Until then `children`, the server's copy of the same fields, stands in; it
 * posts to the same Server Action, so an early submit still subscribes.
 */
export function LazyNewsletter({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [Form, setForm] = useState<ComponentType | null>(null);
  const started = useRef(false);

  const hadFocus = useRef(false);

  const start = () => {
    if (started.current) return;
    started.current = true;
    void loadForm().then((C) => {
      // The swap replaces the field; a reader already in it stays in it.
      hadFocus.current = !!ref.current?.contains(document.activeElement);
      setForm(() => C);
    });
  };

  useEffect(() => whenNear(ref.current, start), []);
  useEffect(() => {
    if (Form && hadFocus.current) ref.current?.querySelector("input")?.focus();
  }, [Form]);

  return (
    <div ref={ref} onFocusCapture={start} onPointerEnter={start}>
      {Form ? <Form /> : children}
    </div>
  );
}

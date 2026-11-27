"use client";
import React, { useEffect, useRef, useState } from "react";

export function EditableHeading({
  value, placeholder, onChange, disabled, multiline,
}: {
  value?: string;
  placeholder: string;
  onChange: (next: string | null) => void;
  disabled?: boolean;
  multiline?: boolean;
}) {
  const [local, setLocal] = useState(value ?? "");
  const focusedRef = useRef(false);
  // Sync to the latest value when it changes externally — e.g. the title override
  // arrives AFTER mount (the card renders during load) — but never while the admin
  // is actively editing, so we don't clobber their keystrokes.
  useEffect(() => {
    if (!focusedRef.current) setLocal(value ?? "");
  }, [value]);
  const commit = () => {
    focusedRef.current = false;
    const trimmed = local.trim();
    onChange(trimmed.length ? trimmed : null);
  };
  const cls = "bg-transparent border-b border-transparent hover:border-border focus:border-primary outline-none text-sm";
  return multiline ? (
    <textarea
      value={local}
      placeholder={placeholder}
      disabled={disabled}
      onChange={(e) => setLocal(e.target.value)}
      onFocus={() => { focusedRef.current = true; }}
      onBlur={commit}
      rows={1}
      className={`${cls} w-full resize-none text-muted-foreground`}
    />
  ) : (
    // The title input sizes to its content (the section title) with a small floor
    // and a cap, instead of filling the whole accordion header. `size` is in
    // characters; clamp so an empty title still has a clickable min width and a
    // long title never swallows the header. stopPropagation lets the admin click
    // into the title without toggling the accordion.
    <input
      value={local}
      placeholder={placeholder}
      disabled={disabled}
      size={Math.min(Math.max(local.length || placeholder.length || 0, 8), 48)}
      onChange={(e) => setLocal(e.target.value)}
      onFocus={() => { focusedRef.current = true; }}
      onBlur={commit}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className={`${cls} max-w-full font-semibold`}
    />
  );
}

"use client";

import { use, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CatalystAddContext } from "./catalystAddContext";

/*
 * The + on the "Tag key catalysts" row: add someone to tag by their X handle (BLD-2573). Only a viewer
 * `AddCatalystGate` lets through (on the server) gets it; the add itself, optimistic, is the step's,
 * reached through `CatalystAddContext` (the gate is a server slot, so no prop can carry it).
 */

const HANDLE = /^@?[A-Za-z0-9_]{1,15}$/;

/** The button and its one-field form; the step's add gets the bare handle, lowercase. Nothing without a step. */
export function AddCatalystButton() {
  const onAdd = use(CatalystAddContext);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const valid = HANDLE.test(value.trim());

  if (!onAdd) return null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    onAdd(value.trim().replace(/^@/, "").toLowerCase());
    setValue("");
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Add someone to tag"
          className="h-8 w-8 shrink-0 rounded-full text-[color:var(--body-c)] shadow-[inset_0_0_0_1px_var(--hairline)] hover:bg-[var(--surface2)] hover:text-[color:var(--ink)] focus-visible:ring-[color:var(--accent)] data-[state=open]:bg-[var(--surface2)] data-[state=open]:text-[color:var(--ink)]"
        >
          <Plus aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      {/* Not portaled: the form reads the flow's tokens from its .root (as the catalyst card does). */}
      <PopoverContent
        portal={false}
        align="end"
        sideOffset={8}
        className="w-72 rounded-xl border-0 bg-[var(--surface)] p-3 text-[color:var(--body-c)] shadow-[inset_0_0_0_1px_var(--hairline),0_12px_32px_rgba(37,22,51,0.16)]"
      >
        <form onSubmit={submit} className="flex flex-col gap-2">
          <p className="m-0 text-[13.5px] font-semibold text-[color:var(--ink)]">Add someone to tag</p>
          <label htmlFor="add-catalyst-handle" className="text-[12.5px] leading-snug text-[color:var(--ink-muted)]">
            Their X handle. We check it with X.
          </label>
          <div className="flex gap-2">
            <Input
              id="add-catalyst-handle"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="@handle"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              maxLength={16}
              aria-invalid={value.trim() !== "" && !valid}
              className="h-9 rounded-lg border-[color:var(--hairline)] bg-[var(--paper)] text-[14px] text-[color:var(--ink)] placeholder:text-[color:var(--faint)] focus-visible:ring-[color:var(--accent)]"
            />
            <Button type="submit" disabled={!valid} className="h-9 rounded-lg bg-[var(--accent)] px-3 text-white hover:bg-[var(--accent)]/90">
              Add
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}

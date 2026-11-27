// components/admin/hub/sections/NotesSection.tsx
"use client";
import React, { useState } from "react";
import { toast } from "sonner";
import e from "@/components/explore-delphi/explore.module.css";
import h from "../hub.module.css";
import { HUB_COPY } from "../copy";
import { hubRejectMessage } from "../logic";
import { useHubData } from "../HubDataSourceContext";
import { useHubNotes, useInvalidateHub } from "../useHubQueries";
import { HubRead } from "../HubRead";
import { TimeAgoDisplay } from "@/components/ui/atoms/TimeAgoDisplay";

/** Append-only (spec §8): no edit, no delete, author + time on every note. */
export function NotesSection() {
  const { source, entity } = useHubData();
  const notes = useHubNotes();
  const invalidate = useInvalidateHub();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  async function add() {
    if (!body.trim()) return;
    setBusy(true);
    try {
      await source.addNote(entity, body.trim());
      setBody("");
      await invalidate();
      toast.success(HUB_COPY.notes.added);
    } catch (err) {
      toast.error(hubRejectMessage(err, HUB_COPY.actionFailed));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={h.section} aria-labelledby="hub-notes-title">
      <div className={e.sectionHeadRow}>
        <h3 id="hub-notes-title" className={e.sectionTitle}>{HUB_COPY.notes.title}</h3>
      </div>
      <textarea className={h.textarea} value={body} onChange={(ev) => setBody(ev.target.value)} placeholder={HUB_COPY.notes.placeholder} rows={3} />
      <div className={h.actions}>
        <button type="button" className={`${e.btnPrimary} ${h.btnSm}`} disabled={busy || !body.trim()} onClick={add}>{HUB_COPY.notes.add}</button>
      </div>
      <HubRead read={notes}>
        {(list) =>
          list.length === 0 ? (
            <div className={e.empty}>{HUB_COPY.notes.empty}</div>
          ) : (
          <div className={h.list}>
            {list.map((n) => (
              <div key={n.id} className={h.row} data-testid="hub-note">
                <div className={h.rowBody}>
                  <p className={h.rowText}>{n.body}</p>
                  <p className={h.rowMeta}>{HUB_COPY.notes.by} {n.authorEmail} · <TimeAgoDisplay timestamp={n.createdAt} /></p>
                </div>
              </div>
            ))}
          </div>
          )
        }
      </HubRead>
    </section>
  );
}

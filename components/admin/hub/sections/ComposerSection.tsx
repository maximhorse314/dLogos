// components/admin/hub/sections/ComposerSection.tsx
"use client";
import React, { use, useState } from "react";
import { toast } from "sonner";
import e from "@/components/explore-delphi/explore.module.css";
import h from "../hub.module.css";
import { HUB_COPY } from "../copy";
import { useHubData } from "../HubDataSourceContext";
import { useHubDraft } from "../HubDraftContext";
import { useHubMilestones, useHubPrependPost } from "../useHubQueries";
import { HubBoundary } from "../HubBoundary";
import { PostLockup } from "../PostLockup";
import { hubRejectMessage, postLength, POST_MAX } from "../logic";
import type { HubMilestoneView, HubSectionId } from "../types";

interface Props { onGoToSection: (s: HubSectionId) => void }

export function ComposerSection({ onGoToSection }: Props) {
  const { source, entity } = useHubData();
  const draft = useHubDraft();
  const milestones = useHubMilestones();
  const prependPost = useHubPrependPost();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  async function post(test: boolean) {
    setBusy(true);
    try {
      // An auto card is a registry card the server draws for the post (the blob is
      // only this tab's preview); an uploaded slot is already a public image.
      const card = draft.card;
      const res = await source.post(entity, {
        text,
        cardUrl: card && !card.image ? card.url : null,
        cardImage: card?.image ?? null,
        ruleKey: null,
        test,
      });
      prependPost(res.post);
      toast(res.message);
      setText("");
      draft.clearCard();
    } catch (err) {
      // The draft is deliberately NOT cleared here: nothing went out, and clearing
      // would lose text the admin wrote. The source's own sentence explains why.
      toast.error(hubRejectMessage(err, HUB_COPY.actionFailed));
    } finally { setBusy(false); }
  }

  // The composer renders at once: while the posting config is in flight it assumes test mode
  // (the safe reading) with posting live, and a failed config read is stated above the editor
  // rather than taking the editor away. The draft lives here, so it survives the config arriving.
  const editor = (config: HubMilestoneView["config"] | undefined, notice?: React.ReactNode) => (
    <ComposerEditor config={config} notice={notice} text={text} setText={setText} busy={busy} post={post} onGoToSection={onGoToSection} />
  );
  return (
    <HubBoundary
      fallback={editor(undefined)}
      onRetry={milestones.refresh}
      failed={(message, retry) =>
        editor(
          undefined,
          <div className={`${h.notice} ${h.noticeWarn}`}>
            {message.trim() ? message : HUB_COPY.loadFailed}{" "}
            <button type="button" className={h.linkBtn} onClick={retry}>{HUB_COPY.retry}</button>
          </div>,
        )
      }
    >
      <ComposerWithConfig read={milestones.promise} editor={editor} />
    </HubBoundary>
  );
}

function ComposerWithConfig({ read, editor }: { read: Promise<HubMilestoneView>; editor: (config: HubMilestoneView["config"]) => React.ReactNode }) {
  return <>{editor(use(read).config)}</>;
}

interface EditorProps {
  config: HubMilestoneView["config"] | undefined;
  notice?: React.ReactNode;
  text: string;
  setText: (text: string) => void;
  busy: boolean;
  post: (test: boolean) => void;
  onGoToSection: (s: HubSectionId) => void;
}

function ComposerEditor({ config, notice, text, setText, busy, post, onGoToSection }: EditorProps) {
  const draft = useHubDraft();
  const used = postLength(text);
  const over = used > POST_MAX;
  const testMode = config?.testMode ?? true;
  // Undefined while the config read is in flight, so the controls stay live rather
  // than flickering disabled; only an explicit `false` turns posting off.
  const postingEnabled = config?.enabled !== false;
  const postTitle = postingEnabled ? undefined : HUB_COPY.postingOff;
  return (
    <section className={h.section} aria-labelledby="hub-compose-title">
      <div className={e.sectionHeadRow}>
        <h3 id="hub-compose-title" className={e.sectionTitle}>{HUB_COPY.compose.title}</h3>
      </div>
      {/* testMode defaults to true when the read has not answered, so the banner is
          correct either way; a failed read is stated as well. */}
      {testMode && <div className={`${h.notice} ${h.noticeWarn}`}>{HUB_COPY.milestones.testMode}</div>}
      {!postingEnabled && <div className={h.notice}>{HUB_COPY.postingOff}</div>}
      {notice}
      <textarea
        className={h.textarea}
        value={text}
        onChange={(ev) => setText(ev.target.value)}
        placeholder={HUB_COPY.compose.placeholder}
        rows={5}
      />
      <div className={h.actions}>
        <span className={`${h.counter} ${over ? h.counterOver : ""}`}>{HUB_COPY.compose.counter(used, POST_MAX)}</span>
        {over && <span className={h.counterOver}>{HUB_COPY.compose.overLimit}</span>}
        <span style={{ flex: 1 }} />
        {draft.card ? (
          <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} onClick={draft.clearCard}>{HUB_COPY.compose.detach}</button>
        ) : (
          <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} onClick={() => onGoToSection("share")}>{HUB_COPY.compose.attach}</button>
        )}
        <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} disabled={busy || !text.trim() || over || !postingEnabled} title={postTitle} onClick={() => post(true)}>{HUB_COPY.compose.postTest}</button>
        <button type="button" className={`${e.btnPrimary} ${h.btnSm}`} disabled={busy || !text.trim() || over || !postingEnabled} title={postTitle} onClick={() => post(false)}>{HUB_COPY.compose.post}</button>
      </div>
      {busy && draft.card?.image && <p className={`${h.sectionHint} ${h.pulse}`} role="status">{HUB_COPY.compose.drawingCard}</p>}
      <p className={h.fieldLabel}>{HUB_COPY.compose.previewLabel}</p>
      <PostLockup text={text || HUB_COPY.compose.placeholder} cardUrl={draft.card?.url} cardLabel={draft.card?.label} />
    </section>
  );
}

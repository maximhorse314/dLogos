// components/admin/hub/sections/MilestonesSection.tsx
"use client";
import React, { useState } from "react";
import { toast } from "sonner";
import e from "@/components/explore-delphi/explore.module.css";
import h from "../hub.module.css";
import { HUB_COPY } from "../copy";
import { useHubData } from "../HubDataSourceContext";
import { useHubMilestones, useHubPrependPost, useInvalidateHub } from "../useHubQueries";
import { HubRead } from "../HubRead";
import type { HubMilestoneView } from "../types";
import { PostLockup } from "../PostLockup";
import { resolveMilestoneTemplate, validateTemplateTokens } from "@/constants/milestone_registry";
import { hubRejectMessage } from "../logic";
import { TimeAgoDisplay } from "@/components/ui/atoms/TimeAgoDisplay";
import type { HubMilestoneRuleState, HubPost, HubPostStatus } from "../types";

const STATUS_LABEL: Record<HubPostStatus, string> = {
  // In flight. The worker writes the row before it calls X, so this is what a
  // poll taken during a send returns — it is the common case, not an edge one.
  posting: HUB_COPY.milestones.statusPosting,
  sent: HUB_COPY.milestones.statusSent,
  failed: HUB_COPY.milestones.statusFailed,
  ambiguous: HUB_COPY.milestones.statusAmbiguous,
  test_mode: HUB_COPY.milestones.statusTest,
  mock: HUB_COPY.milestones.statusMock,
};
const STATUS_CLASS: Record<HubPostStatus, string> = { posting: "", sent: h.chipOk, failed: h.chipDanger, ambiguous: h.chipWarn, test_mode: "", mock: h.chipWarn };

function RuleRow({ rule, postingEnabled }: { rule: HubMilestoneRuleState; postingEnabled: boolean }) {
  const { source, entity } = useHubData();
  const invalidate = useInvalidateHub();
  const prependPost = useHubPrependPost();
  const [draft, setDraft] = useState<string>(rule.override ?? "");
  const [busy, setBusy] = useState(false);
  // The LIVE draft, not the saved override: the preview and "Post now" have to be
  // the same text, or the button posts something the admin is not looking at.
  const activeTemplate = draft.trim() ? draft : rule.template;
  const preview = resolveMilestoneTemplate(activeTemplate, rule.variables);
  const unsaved = draft.trim() !== (rule.override ?? "").trim();
  /**
   * The SAME check the save route runs, run while the admin is still typing.
   *
   * `resolveMilestoneTemplate` replaces an unknown `{{token}}` with the empty
   * string, so a typo does not throw: it posts a sentence with a hole in it. The
   * server stays authoritative (this is a browser, and nothing here can be
   * trusted); this is only the earlier, kinder telling.
   */
  const tokenCheck = draft.trim() ? validateTemplateTokens(rule.ruleKey, draft) : { ok: true as const };
  const unknownTokens = tokenCheck.ok ? [] : tokenCheck.unknown;
  // Two independent reasons a post cannot go out, and the row must not confuse
  // them: `canPost` is about THIS rule having something to say, `postingEnabled`
  // is about the page being able to say anything at all.
  const canPost = (rule.current !== null || rule.ladder === null) && postingEnabled;
  const postTitle = postingEnabled ? undefined : HUB_COPY.postingOff;
  // `muted` is ONE flag over TWO causes: this page's own mute, and the rule being
  // off for every page (the route reports a globally disabled rule as muted here).
  // The view cannot tell them apart, so the switch says so rather than promising
  // that unmuting is enough. Posting being off page-wide has the same shape.
  const muteAmbiguous = rule.muted || !postingEnabled;

  async function saveText() {
    // Refused here rather than sent: the route answers the same way, and a round
    // trip to be told about a typo the browser could already see is a worse
    // answer than an immediate one.
    if (unknownTokens.length) {
      toast.error(HUB_COPY.milestones.unknownTokens(unknownTokens));
      return;
    }
    setBusy(true);
    try {
      await source.saveMilestoneOverride(entity, rule.ruleKey, { override: draft.trim() ? draft : null });
      await invalidate();
      toast.success(HUB_COPY.milestones.overrideSaved);
    } catch (err) {
      // The source's own sentence, not a generic failure — see hubRejectMessage.
      toast.error(hubRejectMessage(err, HUB_COPY.actionFailed));
    } finally { setBusy(false); }
  }
  async function toggleMute() {
    setBusy(true);
    try {
      await source.saveMilestoneOverride(entity, rule.ruleKey, { muted: !rule.muted });
      await invalidate();
    } catch (err) {
      toast.error(hubRejectMessage(err, HUB_COPY.actionFailed));
    } finally { setBusy(false); }
  }
  async function post(test: boolean) {
    setBusy(true);
    try {
      const res = await source.post(entity, { text: preview, cardUrl: null, ruleKey: rule.ruleKey, test });
      // The row it queued, at the top of the history, and a re-read once the
      // worker has had time to write the real one. Invalidating here instead
      // would read a history that does not carry the post yet.
      prependPost(res.post);
      toast(res.message);
    } catch (err) {
      toast.error(hubRejectMessage(err, HUB_COPY.actionFailed));
    } finally { setBusy(false); }
  }

  return (
    <div className={h.row} data-testid="hub-rule">
      <div className={h.rowBody}>
        <div className={h.tileHead}>
          <p className={h.rowTitle}>{rule.label}</p>
          <div className={h.actions}>
            {rule.muted && <span className={`${h.chip} ${h.chipWarn}`}>{HUB_COPY.milestones.muted}</span>}
            {rule.ladder === null ? (
              <span className={h.chip}>{HUB_COPY.milestones.noLadder}</span>
            ) : (
              <>
                {rule.firedAt !== null && (
                  <span className={`${h.chip} ${h.chipOk}`}>
                    {HUB_COPY.milestones.firedAt} {rule.firedAt.toLocaleString("en-US")}
                    {rule.firedOn && <> · <TimeAgoDisplay timestamp={rule.firedOn} /></>}
                  </span>
                )}
                {/* A metric this page cannot read is a HOLE. Five rules always
                    report null, and rendering any of them as 0 would state a
                    figure about the page that nobody counted. */}
                <span className={h.chip}>
                  {rule.current === null
                    ? HUB_COPY.milestones.notMeasured
                    : rule.nextAt !== null
                      ? `${HUB_COPY.milestones.nextAt} ${rule.nextAt.toLocaleString("en-US")}, ${HUB_COPY.milestones.current} ${rule.current.toLocaleString("en-US")}`
                      : `${HUB_COPY.milestones.current} ${rule.current.toLocaleString("en-US")}`}
                </span>
              </>
            )}
          </div>
        </div>
        <p className={h.rowMeta}>{rule.description}</p>
        {/* The rung is recorded whether or not a post went out, so the poster's
            note is what explains the gap. Usually a state that needs a person
            (an unresolved earlier attempt, a superseded rung); on a `failed`
            event it is terminal, and the note says so in its first words —
            without it a spent milestone is indistinguishable from one that never
            fired at all. */}
        {rule.firedNote && (
          <div className={h.actions}>
            <span className={`${h.chip} ${h.chipWarn}`}>{HUB_COPY.milestones.posterNote}</span>
            <span className={h.rowMeta}>{rule.firedNote}</span>
          </div>
        )}
        {muteAmbiguous && <p className={h.rowMeta}>{HUB_COPY.milestones.mutedAmbiguous}</p>}
        {(unsaved || unknownTokens.length > 0) && (
          <div className={h.actions}>
            {unsaved && <span className={`${h.chip} ${h.chipWarn}`}>{HUB_COPY.milestones.unsaved}</span>}
            {unknownTokens.length > 0 && (
              <span className={`${h.chip} ${h.chipDanger}`}>{HUB_COPY.milestones.unknownTokens(unknownTokens)}</span>
            )}
          </div>
        )}
        <PostLockup text={preview} />
        <label className={h.fieldGroup}>
          <span className={h.fieldLabel}>{HUB_COPY.milestones.overrideLabel}</span>
          <textarea className={h.textarea} value={draft} onChange={(ev) => setDraft(ev.target.value)} placeholder={HUB_COPY.milestones.overridePlaceholder} aria-label={HUB_COPY.milestones.overrideLabel} />
        </label>
        <div className={h.actions}>
          <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} disabled={busy} onClick={saveText}>{HUB_COPY.milestones.saveOverride}</button>
          <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} disabled={busy} title={muteAmbiguous ? HUB_COPY.milestones.mutedAmbiguous : undefined} onClick={toggleMute}>{rule.muted ? HUB_COPY.milestones.unmute : HUB_COPY.milestones.mute}</button>
          <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} disabled title={HUB_COPY.milestones.aiDraftUnavailable}>{HUB_COPY.milestones.aiDraft}</button>
          <span style={{ flex: 1 }} />
          <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} disabled={busy || !canPost} title={postTitle} onClick={() => post(true)}>{HUB_COPY.milestones.postTest}</button>
          <button type="button" className={`${e.btnPrimary} ${h.btnSm}`} disabled={busy || !canPost || rule.muted} title={postTitle} onClick={() => post(false)}>{HUB_COPY.milestones.postNow}</button>
        </div>
      </div>
    </div>
  );
}

function HistoryRow({ post }: { post: HubPost }) {
  const { source, entity } = useHubData();
  const invalidate = useInvalidateHub();
  const [busy, setBusy] = useState(false);
  /**
   * `ambiguous` is the only status a paste can resolve, and that is the point
   * rather than a formality: a `failed` post definitely did not go out, so
   * pointing it at a tweet would attribute somebody else's post to it (the route
   * refuses it for the same reason). Both can be SENT AGAIN.
   */
  const canMarkPosted = post.status === "ambiguous";
  const canRetry = post.status === "ambiguous" || post.status === "failed";

  async function markPosted() {
    const url = typeof window === "undefined" ? null : window.prompt(HUB_COPY.milestones.markPostedPrompt);
    // Cancelled. Nothing happened, so nothing is said.
    if (!url || !url.trim()) return;
    setBusy(true);
    try {
      // The route's own sentence, not a generic "Saved.": it is the record of
      // what an admin just vouched for.
      toast(await source.markPosted(entity, post.id, url.trim()));
      await invalidate();
    } catch (err) {
      toast.error(hubRejectMessage(err, HUB_COPY.actionFailed));
    } finally { setBusy(false); }
  }

  async function retry() {
    setBusy(true);
    try {
      // "The poster will retry this one itself. Wait for it to settle." and
      // "this may end up as a second post" are the whole answer here, so the
      // message is shown as written rather than summarised.
      toast(await source.retryPost(entity, post.id));
      await invalidate();
    } catch (err) {
      toast.error(hubRejectMessage(err, HUB_COPY.actionFailed));
    } finally { setBusy(false); }
  }

  return (
    <div className={h.row}>
      <div className={h.rowBody}>
        <div className={h.tileHead}>
          <span className={`${h.chip} ${STATUS_CLASS[post.status]}`}>{STATUS_LABEL[post.status]}</span>
          {/* A podcast page's history is show-WIDE: it carries the pair-typed
              rows too, so a row that did not name its rule would leave a reader
              unable to tell a show milestone from a guest's. */}
          {post.ruleLabel && <span className={h.chip}>{post.ruleLabel}</span>}
          <span className={h.rowMeta}>
            <TimeAgoDisplay timestamp={post.postedAt} />
            {post.postedBy ? ` · ${post.postedBy}` : post.source === "auto" ? ` · ${HUB_COPY.milestones.automatic}` : ""}
          </span>
        </div>
        <p className={h.rowText}>{post.content}</p>
        {post.cardUrl && (
          <div className={h.postCard} style={{ maxWidth: 220 }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- the card that went out with this post */}
            <img src={post.cardUrl} alt="" />
          </div>
        )}
        {post.status === "ambiguous" && <p className={h.rowMeta}>{HUB_COPY.milestones.verifyHint}</p>}
        {(canMarkPosted || canRetry) && (
          <div className={h.actions}>
            {canMarkPosted && (
              <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} disabled={busy} onClick={markPosted}>{HUB_COPY.milestones.markPosted}</button>
            )}
            {canRetry && (
              <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} disabled={busy} onClick={retry}>{HUB_COPY.milestones.retry}</button>
            )}
          </div>
        )}
        {post.tweetUrl && <a className={h.linkBtn} href={post.tweetUrl} target="_blank" rel="noreferrer">{HUB_COPY.milestones.openOnX}</a>}
      </div>
    </div>
  );
}

export function MilestonesSection() {
  return <HubRead read={useHubMilestones()}>{(view) => <MilestonesBody view={view} />}</HubRead>;
}

function MilestonesBody({ view }: { view: HubMilestoneView }) {
  const { config, rules, history } = view;
  return (
    <>
      <section className={h.section} aria-labelledby="hub-milestones-title">
        <div className={e.sectionHeadRow}>
          <h3 id="hub-milestones-title" className={e.sectionTitle}>{HUB_COPY.sections.milestones}</h3>
          <div className={h.actions}>
            <span className={`${h.chip} ${config.enabled ? h.chipOk : ""}`}>{config.enabled ? HUB_COPY.milestones.configOn : HUB_COPY.milestones.configOff}</span>
          </div>
        </div>
        {config.testMode && <div className={`${h.notice} ${h.noticeWarn}`}>{HUB_COPY.milestones.testMode}</div>}
        {!config.enabled && <div className={h.notice}>{HUB_COPY.postingOff}</div>}
        <div className={h.list}>{rules.map((r) => <RuleRow key={r.ruleKey} rule={r} postingEnabled={config.enabled} />)}</div>
      </section>

      <section className={h.section} aria-labelledby="hub-history-title">
        <div className={e.sectionHeadRow}>
          <h3 id="hub-history-title" className={e.sectionTitle}>{HUB_COPY.milestones.historyTitle}</h3>
        </div>
        {history.length === 0 ? <div className={e.empty}>{HUB_COPY.milestones.historyEmpty}</div> : <div className={h.list}>{history.map((p) => <HistoryRow key={p.id} post={p} />)}</div>}
      </section>
    </>
  );
}

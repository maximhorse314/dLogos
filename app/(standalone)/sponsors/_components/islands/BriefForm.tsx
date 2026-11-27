"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import type { SponsorTier } from "@/lib/nomination/sponsorTiers";
import {
  SPONSOR_BUDGETS,
  SPONSOR_CONTACT_EMAIL,
  SPONSOR_TOPICS,
  briefComment,
  messageRoom,
  type BriefDraft,
  type SponsorBriefSource,
  type SponsorBudgetId,
} from "../../_lib/brief";
import { TIER_PRICES, formatUsd } from "../../_lib/estimate";
import { BRIEF } from "../../_lib/content";
import { sendSponsorBrief } from "../../_lib/actions";
import { BRIEF_PREFILL_EVENT, type BriefPrefill } from "./briefBus";
import { BRIEF_FIRST_INPUT_ID } from "./ids";
import s from "../sponsors.module.css";

/**
 * The sponsor brief: two required fields (brand, email) and the rest
 * optional, so a buyer can send it in under a minute. It goes to the
 * `sendSponsorBrief` Server Action: a row in `feedbacks` and a message in the
 * team's feedback Slack channel, written on the server by `briefComment`
 * (`_lib/brief.ts`), which keeps it under the cap.
 *
 * The tier cards and the estimator fill it in ahead of time (`briefBus.ts`).
 * "A conversation in mind" suggests live nominations as the buyer types and
 * takes free text for anything else: a sponsor can name a guest and a show
 * that have no page yet.
 *
 * Every outcome is shown: a missing field says why, a failed send gives the
 * email address to use, and a sent brief says what happens next.
 */

interface NominationOption {
  guest: string;
  show: string;
  href: string;
}

type Status = { kind: "idle" } | { kind: "sending" } | { kind: "sent"; email: string } | { kind: "error"; message: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SUGGESTIONS = 5;
/** The longest "Anything else" can be. It is less when the answers above it leave less of the cap (`messageRoom`). */
const MESSAGE_MAX = 600;

const labelOf = (n: NominationOption) => `${n.guest} on ${n.show}`;

export function BriefForm({ nominations }: { nominations: NominationOption[] }) {
  const id = useId();
  const [brand, setBrand] = useState("");
  const [website, setWebsite] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [budget, setBudget] = useState<SponsorBudgetId | null>(null);
  const [tier, setTier] = useState<SponsorTier | null>(null);
  const [topics, setTopics] = useState<string[]>([]);
  const [conversation, setConversation] = useState("");
  const [nominationHref, setNominationHref] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [company, setCompany] = useState("");
  const [source, setSource] = useState<SponsorBriefSource>("form");
  const [errors, setErrors] = useState<{ brand?: string; email?: string }>({});
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [prefilled, setPrefilled] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  // A head start from a tier card or the estimator.
  useEffect(() => {
    const onPrefill = (event: Event) => {
      const detail = (event as CustomEvent<BriefPrefill>).detail ?? {};
      if (detail.tier !== undefined) setTier(detail.tier);
      if (detail.budget !== undefined) setBudget(detail.budget);
      if (detail.topics) setTopics(detail.topics.filter((t) => (SPONSOR_TOPICS as readonly string[]).includes(t)));
      if (detail.nomination) {
        setConversation(detail.nomination.label);
        setNominationHref(detail.nomination.href);
      }
      if (detail.brand) setBrand((cur) => cur || detail.brand || "");
      if (detail.source) setSource(detail.source);
      setPrefilled(detail.source === "estimator");
      setStatus((cur) => (cur.kind === "sent" ? { kind: "idle" } : cur));
    };
    window.addEventListener(BRIEF_PREFILL_EVENT, onPrefill);
    return () => window.removeEventListener(BRIEF_PREFILL_EVENT, onPrefill);
  }, []);

  const query = conversation.trim().toLowerCase();
  const suggestions = useMemo(() => {
    if (query.length < 2 || nominationHref) return [];
    return nominations.filter((n) => labelOf(n).toLowerCase().includes(query)).slice(0, SUGGESTIONS);
  }, [nominations, query, nominationHref]);
  const showSuggestions = suggestOpen && suggestions.length > 0;

  const pickSuggestion = (n: NominationOption) => {
    setConversation(labelOf(n));
    setNominationHref(n.href);
    setSuggestOpen(false);
  };

  const draft: BriefDraft = { brand, website, name, email, budget, tier, topics, conversation, nominationHref, message, source };
  // The server render has no origin; it only shortens the room once a nomination link is in, which happens after hydration.
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const messageMax = Math.min(MESSAGE_MAX, messageRoom(draft, origin));
  const messageLeft = messageMax - message.length;

  const toggleTopic = (topic: string) =>
    setTopics((cur) => (cur.includes(topic) ? cur.filter((t) => t !== topic) : [...cur, topic]));

  const validate = () => {
    const next: typeof errors = {};
    if (!brand.trim()) next.brand = "Add your brand.";
    if (!EMAIL.test(email.trim())) next.email = email.trim() ? "That email doesn’t look right." : "Add an email we can reply to.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (status.kind === "sending") return;
    if (!validate()) {
      const first = formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']");
      first?.focus();
      return;
    }
    // Only a bot fills the hidden field: it sees "sent", and nothing goes to the team.
    if (company.trim()) {
      setStatus({ kind: "sent", email: email.trim() });
      return;
    }
    setStatus({ kind: "sending" });
    const result = await sendSponsorBrief({ brand, website, name, email, budget, tier, topics, conversation, nominationHref, message, source }).catch(() => null);
    if (result?.success) setStatus({ kind: "sent", email: email.trim() });
    else setStatus({ kind: "error", message: result?.message || `We couldn't reach the server. Email ${SPONSOR_CONTACT_EMAIL} and we'll take it from there.` });
  };

  const reset = () => {
    setBrand("");
    setWebsite("");
    setName("");
    setEmail("");
    setBudget(null);
    setTier(null);
    setTopics([]);
    setConversation("");
    setNominationHref(null);
    setMessage("");
    setSource("form");
    setPrefilled(false);
    setErrors({});
    setStatus({ kind: "idle" });
  };

  if (status.kind === "sent") {
    return (
      <div className={s.formCard}>
        <div className={s.sent} role="status">
          <span className={s.sentMark} aria-hidden="true">
            <Check size={22} strokeWidth={2.4} />
          </span>
          <h3 className={s.sentTitle}>{BRIEF.sent}</h3>
          <p className={s.sentBody}>
            We’ll reply to <strong>{status.email}</strong> with live nominations, their numbers and the open slots.
          </p>
          <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnSmall}`} onClick={reset}>
            Send another brief
          </button>
        </div>
      </div>
    );
  }

  const sending = status.kind === "sending";
  const field = (key: string) => `${id}-${key}`;

  return (
    <form ref={formRef} className={s.formCard} onSubmit={onSubmit} noValidate aria-describedby={field("required")}>
      {prefilled && (
        <p className={s.formPrefilled} role="status">
          Filled in from your estimate. Add your details and send it.
        </p>
      )}

      <div className={s.formRow}>
        <div className={s.field}>
          <label className={s.label} htmlFor={BRIEF_FIRST_INPUT_ID}>
            Brand <span className={s.req}>required</span>
          </label>
          <input
            id={BRIEF_FIRST_INPUT_ID}
            className={s.input}
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            autoComplete="organization"
            maxLength={80}
            aria-invalid={errors.brand ? "true" : undefined}
            aria-describedby={errors.brand ? field("brand-error") : undefined}
          />
          {errors.brand && (
            <span id={field("brand-error")} className={s.fieldError}>
              {errors.brand}
            </span>
          )}
        </div>
        <div className={s.field}>
          <label className={s.label} htmlFor={field("website")}>
            Website
          </label>
          <input
            id={field("website")}
            className={s.input}
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            placeholder="yourbrand.com"
            autoComplete="url"
            inputMode="url"
            maxLength={120}
          />
        </div>
      </div>

      <div className={s.formRow}>
        <div className={s.field}>
          <label className={s.label} htmlFor={field("name")}>
            Your name
          </label>
          <input
            id={field("name")}
            className={s.input}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            maxLength={80}
          />
        </div>
        <div className={s.field}>
          <label className={s.label} htmlFor={field("email")}>
            Work email <span className={s.req}>required</span>
          </label>
          <input
            id={field("email")}
            className={s.input}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            inputMode="email"
            maxLength={120}
            aria-invalid={errors.email ? "true" : undefined}
            aria-describedby={errors.email ? field("email-error") : undefined}
          />
          {errors.email && (
            <span id={field("email-error")} className={s.fieldError}>
              {errors.email}
            </span>
          )}
        </div>
      </div>

      <fieldset className={s.fieldset}>
        <legend className={s.label}>Budget per nomination</legend>
        <div className={s.chips}>
          {SPONSOR_BUDGETS.map((b) => (
            <button
              key={b.id}
              type="button"
              className={s.chip}
              aria-pressed={budget === b.id}
              onClick={() => setBudget((cur) => (cur === b.id ? null : b.id))}
            >
              {b.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className={s.fieldset}>
        <legend className={s.label}>Tier</legend>
        <div className={s.chips}>
          {TIER_PRICES.map((t) => (
            <button
              key={t.tier}
              type="button"
              className={s.chip}
              data-tier={t.tier}
              aria-pressed={tier === t.tier}
              onClick={() => setTier((cur) => (cur === t.tier ? null : t.tier))}
            >
              {t.label} <span className={s.chipCount}>from {formatUsd(t.fromUsd)}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className={s.fieldset}>
        <legend className={s.label}>Conversations that fit your business</legend>
        <div className={s.chips}>
          {SPONSOR_TOPICS.map((topic) => (
            <button key={topic} type="button" className={s.chip} aria-pressed={topics.includes(topic)} onClick={() => toggleTopic(topic)}>
              {topic}
            </button>
          ))}
        </div>
      </fieldset>

      <div className={s.field}>
        <label className={s.label} htmlFor={field("conversation")}>
          A conversation in mind
        </label>
        <div className={s.combo}>
          <input
            id={field("conversation")}
            className={s.input}
            value={conversation}
            onChange={(e) => {
              setConversation(e.target.value);
              setNominationHref(null);
              setSuggestOpen(true);
              setHighlight(0);
            }}
            onFocus={() => setSuggestOpen(true)}
            onBlur={() => window.setTimeout(() => setSuggestOpen(false), 120)}
            onKeyDown={(e) => {
              if (!showSuggestions) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setHighlight((h) => (h + 1) % suggestions.length);
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setHighlight((h) => (h - 1 + suggestions.length) % suggestions.length);
              } else if (e.key === "Enter") {
                e.preventDefault();
                pickSuggestion(suggestions[highlight]);
              } else if (e.key === "Escape") {
                setSuggestOpen(false);
              }
            }}
            placeholder="A guest, a show, or both"
            autoComplete="off"
            maxLength={160}
            role="combobox"
            aria-expanded={showSuggestions}
            aria-controls={field("conversation-list")}
            aria-autocomplete="list"
            aria-activedescendant={showSuggestions ? field(`conversation-${highlight}`) : undefined}
          />
          {showSuggestions && (
            <ul id={field("conversation-list")} className={s.comboList} role="listbox" aria-label="Live nominations">
              {suggestions.map((n, i) => (
                <li
                  key={n.href}
                  id={field(`conversation-${i}`)}
                  role="option"
                  aria-selected={i === highlight}
                  className={s.comboOption}
                  data-active={i === highlight ? "" : undefined}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pickSuggestion(n);
                  }}
                >
                  <span className={s.comboGuest}>{n.guest}</span>
                  <span className={s.comboShow}>on {n.show}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <span className={s.fieldHint}>
          {nominationHref ? "A live nomination on dLogos." : "Pick a live nomination, or name one that should exist."}
        </span>
      </div>

      <div className={s.field}>
        <label className={s.label} htmlFor={field("message")}>
          Anything else
        </label>
        <textarea
          id={field("message")}
          className={`${s.input} ${s.textarea}`}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={4}
          maxLength={messageMax}
          placeholder="Who you want to reach, your timing, anything we should know."
          aria-describedby={messageLeft < 120 ? field("message-left") : undefined}
        />
        {messageLeft < 120 && (
          <span id={field("message-left")} className={s.fieldHint}>
            {messageLeft < 0
              ? `${-messageLeft} ${messageLeft === -1 ? "character" : "characters"} over. The end of this note won’t be sent.`
              : messageLeft === 1
                ? "1 character left"
                : `${messageLeft} characters left`}
          </span>
        )}
      </div>

      {/* A honeypot: off-screen and skipped by keyboard and screen readers, so only a bot fills it. */}
      <div className={s.honeypot} aria-hidden="true">
        <label htmlFor={field("company")}>Company</label>
        <input id={field("company")} tabIndex={-1} autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} />
      </div>

      <div className={s.formFoot}>
        <button type="submit" className={`${s.btn} ${s.btnPrimary}`} disabled={sending} aria-busy={sending}>
          {sending ? "Sending" : "Send the brief"}
        </button>
        <span id={field("required")} className={s.formFine}>
          Brand and email are required.
        </span>
      </div>
      {status.kind === "error" && (
        <p className={s.formError} role="alert">
          {status.message}
        </p>
      )}
    </form>
  );
}

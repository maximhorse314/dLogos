import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Save,
  ExternalLink,
  AlertTriangle,
  Unlock,
} from "lucide-react";
import { useAccessToken } from "@/hooks/useAccessToken";
import { fetchActivePrompts, savePromptEdits } from "@/components/admin/seeding/promptClient";
import type { AdminPromptRow } from "@/services/seeding/types";
import {
  POLL_ARCHETYPES,
  archetypesFor,
  exampleQuestionFor,
  type PollArchetype,
} from "@/constants/pollArchetypes";
import type { Poll, PollStatus } from "@/services/polls";

/**
 * The Polls admin tab — EVERYTHING poll-related lives here: the polls
 * themselves, the prompts that write them, the settings that govern them, and
 * the run history. Nothing deep-links out to another tab.
 *
 * Polls auto-publish, so these controls are the safety net rather than a gate
 * in front of it: edit the prompt, edit the poll, hide it, fix its links.
 */

const PANES = [
  { key: "polls", label: "Polls" },
  { key: "prompts", label: "Prompts" },
  { key: "settings", label: "Settings" },
] as const;

type PaneKey = (typeof PANES)[number]["key"];

const POLL_PROMPT_KEYS = ["polls.trending_probe", "polls.generate"];

interface PollsSettings {
  enabled: boolean;
  autoPublish: boolean;
  requireLinkedOptions: boolean;
  runsPerDay: number;
  hourUtc: number;
  pollsPerRun: number;
  maxOpen: number;
  maxOpenPerShow: number;
  archetypes: string[];
  disabledArchetypes: string[];
  candidateWindowDays: number;
  minSubjectVotes: number;
  freshnessDays: number;
  requireEvidence: boolean;
  provider: string;
  model: string;
  temperature: number;
  optionCountMin: number;
  optionCountMax: number;
  autoArchiveAfterDays: number;
  debugMode: boolean;
  slackChannelId: string;
  subjectMix: { nomination: number; speaker: number; podcast: number };
}

export function PollsAdminSection() {
  const { accessToken } = useAccessToken();
  const [pane, setPane] = useState<PaneKey>("polls");

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-slate-900 dark:text-white">Polls</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Generated daily from what is actually happening to real nominations, speakers and shows.
          Polls publish themselves; everything you need to correct one is on this tab.
        </p>
      </div>

      <div className="flex gap-1 border-b border-slate-200 dark:border-slate-800">
        {PANES.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => setPane(p.key)}
            className={`px-4 py-2 text-sm font-medium transition ${
              pane === p.key
                ? "border-b-2 border-violet-500 text-slate-900 dark:text-white"
                : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {pane === "polls" && <PollsPane accessToken={accessToken} />}
      {pane === "prompts" && <PromptsPane accessToken={accessToken} />}
      {pane === "settings" && <SettingsPane accessToken={accessToken} />}
    </div>
  );
}

/* ── Polls ─────────────────────────────────────────────────────────── */

function PollsPane({ accessToken }: { accessToken: string | null }) {
  const [polls, setPolls] = useState<Poll[]>([]);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [onlyUnlinked, setOnlyUnlinked] = useState(false);
  const [writing, setWriting] = useState(false);

  // A read per (session, filter, reload): loading until the latest one settles.
  const [reloads, setReloads] = useState(0);
  const [settled, setSettled] = useState<string | null>(null);
  const readKey = `${accessToken}|${onlyUnlinked}|${reloads}`;
  const loading = Boolean(accessToken) && settled !== readKey;
  const load = useCallback(() => setReloads((n) => n + 1), []);

  useEffect(() => {
    if (!accessToken) return;
    void (async () => {
      try {
        const res = await fetch(`/api/v2/admin/polls?limit=100${onlyUnlinked ? "&needs_link=true" : ""}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const json = await res.json();
        if (json?.success) setPolls(json.data.polls ?? []);
        else setNotice(json?.message ?? "Couldn't load polls.");
      } catch {
        setNotice("Couldn't load polls.");
      } finally {
        setSettled(readKey);
      }
    })();
  }, [readKey]);

  const patch = async (id: string, body: Record<string, unknown>) => {
    if (!accessToken) return;
    const res = await fetch(`/api/v2/admin/polls/${id}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    setNotice(json?.message ?? (json?.success ? "Saved." : "Couldn't save."));
    if (json?.success) load();
  };

  const runNow = async () => {
    if (!accessToken) return;
    setRunning(true);
    setNotice(null);
    try {
      const res = await fetch("/api/v2/admin/polls/generate", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      setNotice(json?.message ?? (json?.success ? "Generating." : "Couldn't start a run."));
    } catch {
      setNotice("Couldn't reach the generator.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={runNow}
          disabled={running || !accessToken}
          className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50"
        >
          {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          Run now
        </button>
        <button
          type="button"
          onClick={() => setWriting((w) => !w)}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
        >
          <Plus className="h-4 w-4" /> Write one
        </button>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
          <input type="checkbox" checked={onlyUnlinked} onChange={(e) => setOnlyUnlinked(e.target.checked)} />
          Only polls with an unlinked option
        </label>
        {notice && <span className="text-sm text-slate-600 dark:text-slate-400">{notice}</span>}
      </div>

      {writing && (
        <NewPollForm
          accessToken={accessToken}
          onCancel={() => setWriting(false)}
          onCreated={(message) => {
            setWriting(false);
            setNotice(message);
            load();
          }}
        />
      )}

      {polls.length === 0 && !loading && (
        <p className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-700">
          No polls yet. Run the generator, or check that generation is enabled in Settings.
        </p>
      )}

      <div className="space-y-3">
        {polls.map((poll) => (
          <PollRow key={poll.id} poll={poll} onPatch={patch} />
        ))}
      </div>
    </div>
  );
}

/* ── Write one by hand ─────────────────────────────────────────────── */

interface SubjectHit {
  id: string;
  name: string;
}

/**
 * An admin writing their own poll.
 *
 * The shape is picked rather than defaulted because it supplies `kind` as well,
 * and because picking it lets the form prefill a question already in the house
 * voice — a starting point to edit, not a blank box. Prefill only ever replaces
 * text the form itself wrote, never something typed.
 */
function NewPollForm({
  accessToken,
  onCreated,
  onCancel,
}: {
  accessToken: string | null;
  onCreated: (message: string) => void;
  onCancel: () => void;
}) {
  const [subjectType, setSubjectType] = useState<"speaker" | "podcast">("speaker");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SubjectHit[]>([]);
  // The search the last results answer; searching while the current one has not answered yet.
  const [searched, setSearched] = useState<string | null>(null);
  const term = query.trim();
  const searchKey = term.length >= 2 ? `${subjectType}:${term}` : null;
  const searching = searchKey !== null && searched !== searchKey;
  const clearSearch = () => {
    setResults([]);
    setSearched(null);
  };
  const [subject, setSubject] = useState<SubjectHit | null>(null);
  const [shapeKey, setShapeKey] = useState("");
  const [question, setQuestion] = useState("");
  const [stake, setStake] = useState("");
  const [options, setOptions] = useState<string[]>(["", ""]);
  const [publish, setPublish] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const shapes = useMemo(() => archetypesFor(subjectType), [subjectType]);
  const shape: PollArchetype | undefined = shapes.find((s) => s.key === shapeKey);

  // Whatever the form last wrote into the fields, so prefill can tell its own
  // text from the admin's.
  const written = useRef<{ question: string; options: string[] }>({ question: "", options: [] });

  useEffect(() => {
    if (!shape) return;
    const nextQuestion = exampleQuestionFor(shape, subject?.name ?? "");
    setQuestion((cur) => (cur === "" || cur === written.current.question ? nextQuestion : cur));
    setOptions((cur) =>
      cur.every((o) => o === "") || cur.join("|") === written.current.options.join("|")
        ? [...shape.exampleOptions]
        : cur,
    );
    written.current = { question: nextQuestion, options: [...shape.exampleOptions] };
  }, [shape, subject]);

  // Search the same endpoints the engage picker reads, rather than a second one.
  useEffect(() => {
    if (!searchKey) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const url =
          subjectType === "speaker"
            ? // skipAutoCreate is load-bearing: without it this route creates a
              // profile for a handle-shaped query, so typing would mint rows.
              `/api/v2/profiles/search?name=${encodeURIComponent(term)}&limit=8&skipAutoCreate=true`
            : `/api/v2/podcasts?search=${encodeURIComponent(term)}&limit=8`;
        const json = await (await fetch(url)).json();
        if (cancelled) return;
        const hits: SubjectHit[] =
          subjectType === "speaker"
            ? ((json?.data as Array<Record<string, string>>) ?? []).map((p) => ({
                id: p.id,
                name: [p.first_name, p.last_name].filter(Boolean).join(" ") || p.username || "Unnamed",
              }))
            : ((json?.data?.podcasts as Array<Record<string, string>>) ?? []).map((p) => ({
                id: p.id,
                name: p.name,
              }));
        setResults(hits.filter((h) => h.id));
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setSearched(searchKey);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [searchKey]);

  const filled = options.map((o) => o.trim()).filter(Boolean);
  const ready = Boolean(subject && shape && question.trim().endsWith("?") && stake.trim() && filled.length >= 2);

  const submit = async () => {
    if (!accessToken || !subject || !shape) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/v2/admin/polls/create", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: { type: subjectType, id: subject.id },
          archetype: shape.key,
          question,
          stake,
          options: filled.map((label) => ({ label })),
          status: publish ? "open" : "draft",
        }),
      });
      const json = await res.json();
      if (json?.success) onCreated(json.message ?? "Poll created.");
      else setNotice(json?.message ?? "Couldn't create that poll.");
    } catch {
      setNotice("Couldn't create that poll.");
    } finally {
      setSaving(false);
    }
  };

  const field = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900";

  return (
    <div className="space-y-4 rounded-xl border border-violet-200 bg-violet-50/40 p-4 dark:border-violet-900 dark:bg-violet-950/20">
      <div className="flex items-center justify-between">
        <h3 className="font-medium text-slate-900 dark:text-white">Write a poll</h3>
        <button type="button" onClick={onCancel} className="text-sm text-slate-500">
          Cancel
        </button>
      </div>

      <div>
        <span className="block text-sm font-medium text-slate-900 dark:text-white">What it is about</span>
        <div className="mt-1 flex gap-2">
          {(["speaker", "podcast"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setSubjectType(t);
                setSubject(null);
                setResults([]);
                setShapeKey("");
              }}
              className={`rounded-full px-3 py-1 text-sm ${
                subjectType === t
                  ? "bg-violet-600 text-white"
                  : "border border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-400"
              }`}
            >
              {t === "speaker" ? "A speaker" : "A show"}
            </button>
          ))}
        </div>

        {subject ? (
          <p className="mt-2 flex items-center gap-2 text-sm">
            <span className="font-medium text-slate-900 dark:text-white">{subject.name}</span>
            <button type="button" onClick={() => setSubject(null)} className="text-xs text-violet-600">
              change
            </button>
          </p>
        ) : (
          <>
            <input
              className={`mt-2 ${field}`}
              placeholder={subjectType === "speaker" ? "Search speakers..." : "Search shows..."}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (e.target.value.trim().length < 2) clearSearch();
              }}
            />
            {searching && <p className="mt-1 text-xs text-slate-500">Searching...</p>}
            {results.length > 0 && (
              <ul className="mt-1 max-h-40 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
                {results.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSubject(r);
                        setQuery("");
                        clearSearch();
                      }}
                      className="w-full px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {r.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      <label className="block">
        <span className="block text-sm font-medium text-slate-900 dark:text-white">Shape</span>
        <select className={`mt-1 ${field}`} value={shapeKey} onChange={(e) => setShapeKey(e.target.value)}>
          <option value="">Pick a shape...</option>
          {shapes.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
        {shape && <span className="mt-1 block text-xs text-slate-500">{shape.promptFragment}</span>}
      </label>

      <label className="block">
        <span className="block text-sm font-medium text-slate-900 dark:text-white">Question</span>
        <input className={`mt-1 ${field}`} value={question} onChange={(e) => setQuestion(e.target.value)} />
        {question.trim() !== "" && !question.trim().endsWith("?") && (
          <span className="mt-1 block text-xs text-amber-600">It needs to end in a question mark.</span>
        )}
      </label>

      <label className="block">
        <span className="block text-sm font-medium text-slate-900 dark:text-white">What the result changes</span>
        <input
          className={`mt-1 ${field}`}
          placeholder="Twelve words or fewer"
          value={stake}
          onChange={(e) => setStake(e.target.value)}
        />
      </label>

      <div>
        <span className="block text-sm font-medium text-slate-900 dark:text-white">Options</span>
        <div className="mt-1 space-y-2">
          {options.map((o, i) => (
            <input
              key={i}
              className={field}
              placeholder={`Option ${i + 1}`}
              value={o}
              onChange={(e) => setOptions((cur) => cur.map((x, j) => (j === i ? e.target.value : x)))}
            />
          ))}
        </div>
        {options.length < 4 && (
          <button
            type="button"
            onClick={() => setOptions((cur) => [...cur, ""])}
            className="mt-2 text-sm text-violet-600"
          >
            Add an option
          </button>
        )}
      </div>

      <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
        <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} />
        Publish it now (otherwise it is saved as a draft)
      </label>

      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={!ready || saving}
          onClick={() => void submit()}
          className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {publish ? "Publish poll" : "Save draft"}
        </button>
        {notice && <span className="text-sm text-slate-600 dark:text-slate-400">{notice}</span>}
      </div>
    </div>
  );
}

/** What the room actually picked, pre-selected so closing is one confirmation. */
function leadingOptionId(poll: Poll): string {
  return poll.options.reduce(
    (lead, o) => (o.votesCount > (poll.options.find((x) => x.id === lead)?.votesCount ?? -1) ? o.id : lead),
    poll.options[0]?.id ?? "",
  );
}

function PollRow({
  poll,
  onPatch,
}: {
  poll: Poll;
  onPatch: (id: string, body: Record<string, unknown>) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [question, setQuestion] = useState(poll.question);
  const [stake, setStake] = useState(poll.stake);
  const [closing, setClosing] = useState(false);
  const [winner, setWinner] = useState<string>("");
  const [outcome, setOutcome] = useState("");

  const statusTone: Record<PollStatus, string> = {
    open: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200",
    draft: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200",
    hidden: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
    decided: "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200",
    archived: "bg-slate-100 text-slate-500 dark:bg-slate-900 dark:text-slate-500",
  };

  return (
    <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={`rounded-full px-2 py-0.5 font-medium ${statusTone[poll.status]}`}>{poll.status}</span>
        <span className="text-slate-500">{poll.subject?.name ?? "no subject"}</span>
        <span className="text-slate-400">·</span>
        <span className="text-slate-500">{poll.archetype}</span>
        <span className="text-slate-400">·</span>
        <span className="text-slate-500">{poll.votesCount} votes</span>
        {poll.needsLink && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
            <AlertTriangle className="h-3 w-3" /> unlinked option
          </span>
        )}
        <a
          href={`/polls/${poll.slug}`}
          target="_blank"
          rel="noreferrer"
          className="ml-auto inline-flex items-center gap-1 text-violet-600 hover:underline dark:text-violet-400"
        >
          Permalink <ExternalLink className="h-3 w-3" />
        </a>
      </div>

      {editing ? (
        <div className="mt-3 space-y-2">
          <input
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
          <input
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            value={stake}
            onChange={(e) => setStake(e.target.value)}
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={async () => {
                await onPatch(poll.id, { question, stake });
                setEditing(false);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-3 py-1.5 text-sm text-white"
            >
              <Save className="h-4 w-4" /> Save
            </button>
            <button type="button" onClick={() => setEditing(false)} className="px-3 py-1.5 text-sm">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="mt-2 font-medium text-slate-900 dark:text-white">{poll.question}</p>
          <p className="text-sm text-slate-500">{poll.stake}</p>
        </>
      )}

      <ul className="mt-2 space-y-1 text-sm text-slate-600 dark:text-slate-400">
        {poll.options.map((o) => (
          <li key={o.id} className="flex items-center gap-2">
            <span>{o.label}</span>
            <span className="text-xs text-slate-400">{o.votesCount}</span>
            {!o.entity && <span className="text-xs text-amber-600">unlinked</span>}
          </li>
        ))}
      </ul>

      {/* The model's working: what it actually read before writing this. */}
      {poll.evidence && poll.evidence.length > 0 && (
        <details className="mt-2 text-xs text-slate-500">
          <summary className="cursor-pointer">Sources ({poll.evidence.length})</summary>
          <ul className="mt-1 space-y-0.5">
            {poll.evidence.map((e) => (
              <li key={e.url}>
                <a href={e.url} target="_blank" rel="noreferrer" className="hover:underline">
                  {e.title}
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}

      {/*
        Closing a poll is what makes "Decided" mean anything: the question stops
        taking votes, the option that carried keeps a check mark, and the note
        says what actually happened. A winner is required — a decided poll with
        no winner renders as a finished question with no answer.
      */}
      {closing && (
        <div className="mt-3 space-y-2 rounded-lg border border-violet-200 bg-violet-50/50 p-3 dark:border-violet-900 dark:bg-violet-950/20">
          <p className="text-sm font-medium text-slate-900 dark:text-white">
            Which option carried?
          </p>
          <div className="space-y-1">
            {poll.options.map((o) => (
              <label key={o.id} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name={`winner-${poll.id}`}
                  checked={winner === o.id}
                  onChange={() => setWinner(o.id)}
                />
                <span>{o.label}</span>
                <span className="text-xs text-slate-400">{o.votesCount}</span>
              </label>
            ))}
          </div>
          <input
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            placeholder="What happened (shown on the card, optional)"
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!winner}
              onClick={async () => {
                await onPatch(poll.id, {
                  status: "decided",
                  winning_option_id: winner,
                  ...(outcome.trim() ? { outcome: outcome.trim() } : {}),
                });
                setClosing(false);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-3 py-1.5 text-sm text-white disabled:opacity-50"
            >
              <Lock className="h-4 w-4" /> Close poll
            </button>
            <button type="button" onClick={() => setClosing(false)} className="px-3 py-1.5 text-sm">
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {!editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700"
          >
            Edit
          </button>
        )}
        {poll.status === "decided" ? (
          <button
            type="button"
            onClick={() => void onPatch(poll.id, { status: "open" })}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700"
          >
            <Unlock className="h-4 w-4" /> Reopen
          </button>
        ) : (
          poll.status === "open" && (
            <button
              type="button"
              onClick={() => {
                setWinner((w) => w || leadingOptionId(poll));
                setClosing(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700"
            >
              <Lock className="h-4 w-4" /> Close
            </button>
          )
        )}
        {poll.status === "hidden" ? (
          <button
            type="button"
            onClick={() => void onPatch(poll.id, { status: "open" })}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700"
          >
            <Eye className="h-4 w-4" /> Show
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void onPatch(poll.id, { status: "hidden" })}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700"
          >
            <EyeOff className="h-4 w-4" /> Hide
          </button>
        )}
        {poll.status !== "archived" && (
          <button
            type="button"
            onClick={() => void onPatch(poll.id, { status: "archived" })}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700"
          >
            Archive
          </button>
        )}
      </div>
    </div>
  );
}

/* ── Prompts ───────────────────────────────────────────────────────── */

/**
 * Prompt editing lives here, not in the AI tab. It is the first UI consumer of
 * promptClient, which already had the API but no screen.
 */
function PromptsPane({ accessToken }: { accessToken: string | null }) {
  const [rows, setRows] = useState<AdminPromptRow[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { system: string; user: string }>>({});

  useEffect(() => {
    if (!accessToken) return;
    fetchActivePrompts(accessToken)
      .then((all) => setRows(all.filter((r) => POLL_PROMPT_KEYS.includes(r.key))))
      .catch(() => setNotice("Couldn't load prompts."));
  }, [accessToken]);

  const save = async (row: AdminPromptRow) => {
    if (!accessToken) return;
    const draft = drafts[row.key] ?? { system: row.system_prompt ?? "", user: row.user_prompt ?? "" };
    setSaving(row.key);
    try {
      await savePromptEdits(row.key, { system_prompt: draft.system, user_prompt: draft.user }, accessToken);
      setNotice(`Saved ${row.key}. The next run uses it.`);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-slate-600 dark:text-slate-400">
        Editing these changes what the generator writes on its next run. Keep every{" "}
        <code>{"{{token}}"}</code> that is already in a template: a template whose tokens stop
        matching the prompt registry throws on every generation.
      </p>
      {notice && <p className="text-sm text-slate-600 dark:text-slate-400">{notice}</p>}
      {rows.length === 0 && (
        <p className="text-sm text-slate-500">
          No prompt rows found for these keys yet. They are created by the polls migration.
        </p>
      )}
      {rows.map((row) => {
        const draft = drafts[row.key] ?? { system: row.system_prompt ?? "", user: row.user_prompt ?? "" };
        return (
          <div key={row.key} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <div className="mb-2 flex items-center gap-2">
              <span className="font-mono text-sm text-slate-900 dark:text-white">{row.key}</span>
              <span className="text-xs text-slate-500">
                {row.provider} {row.model}
              </span>
            </div>
            <textarea
              className="mb-2 h-24 w-full rounded-lg border border-slate-300 p-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
              value={draft.system}
              onChange={(e) => setDrafts((d) => ({ ...d, [row.key]: { ...draft, system: e.target.value } }))}
            />
            <textarea
              className="mb-2 h-48 w-full rounded-lg border border-slate-300 p-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
              value={draft.user}
              onChange={(e) => setDrafts((d) => ({ ...d, [row.key]: { ...draft, user: e.target.value } }))}
            />
            <button
              type="button"
              onClick={() => void save(row)}
              disabled={saving === row.key}
              className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-3 py-1.5 text-sm text-white disabled:opacity-50"
            >
              {saving === row.key ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save prompt
            </button>
          </div>
        );
      })}
    </div>
  );
}

/* ── Settings ──────────────────────────────────────────────────────── */

function SettingsPane({ accessToken }: { accessToken: string | null }) {
  const [settings, setSettings] = useState<PollsSettings | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!accessToken) return;
    fetch("/api/v2/admin/polls/settings", { headers: { Authorization: `Bearer ${accessToken}` } })
      .then((r) => r.json())
      .then((j) => {
        if (j?.success) setSettings(j.data.settings);
        else setNotice("Couldn't load settings.");
      })
      .catch(() => setNotice("Couldn't load settings."));
  }, [accessToken]);

  const save = async () => {
    if (!accessToken || !settings) return;
    setSaving(true);
    try {
      const res = await fetch("/api/v2/admin/polls/settings", {
        method: "PUT",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const json = await res.json();
      setNotice(json?.message ?? (json?.success ? "Saved." : "Couldn't save."));
    } finally {
      setSaving(false);
    }
  };

  const numbers: Array<[keyof PollsSettings, string, string]> = useMemo(
    () => [
      ["pollsPerRun", "Polls per run", "How many to publish each run."],
      ["maxOpen", "Max open", "Generation stops once this many are open."],
      ["maxOpenPerShow", "Max open per show", "Stops one show flooding the index."],
      ["runsPerDay", "Runs per day", "Cadence, checked by the scheduler."],
      ["hourUtc", "First run hour (UTC)", "When the daily run fires."],
      ["candidateWindowDays", "Momentum window (days)", "How far back activity counts."],
      ["minSubjectVotes", "Minimum votes", "Do not poll a dead nomination."],
      ["freshnessDays", "News freshness (days)", "How recent the news must be."],
      ["autoArchiveAfterDays", "Auto-archive after (days)", "0 disables."],
    ],
    [],
  );

  if (!settings) {
    return <p className="text-sm text-slate-500">{notice ?? "Loading settings..."}</p>;
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        {(
          [
            ["enabled", "Generation enabled", "Master switch. Nothing runs while this is off."],
            ["autoPublish", "Publish automatically", "Off holds every generated poll as a draft."],
            ["requireLinkedOptions", "Require linked options", "Hold a poll until every named entity resolves."],
            ["requireEvidence", "Require sources", "A poll with no grounded sources is rejected."],
            ["debugMode", "Debug mode", "Use fixtures instead of a real model. Zero spend."],
          ] as Array<[keyof PollsSettings, string, string]>
        ).map(([key, label, hint]) => (
          <label
            key={String(key)}
            className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800"
          >
            <input
              type="checkbox"
              className="mt-1"
              checked={Boolean(settings[key])}
              onChange={(e) => setSettings({ ...settings, [key]: e.target.checked })}
            />
            <span>
              <span className="block text-sm font-medium text-slate-900 dark:text-white">{label}</span>
              <span className="block text-xs text-slate-500">{hint}</span>
            </span>
          </label>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {numbers.map(([key, label, hint]) => (
          <label key={String(key)} className="block">
            <span className="block text-sm font-medium text-slate-900 dark:text-white">{label}</span>
            <input
              type="number"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              value={Number(settings[key])}
              onChange={(e) => setSettings({ ...settings, [key]: Number(e.target.value) })}
            />
            <span className="block text-xs text-slate-500">{hint}</span>
          </label>
        ))}
      </div>

      <div>
        <span className="block text-sm font-medium text-slate-900 dark:text-white">Question shapes</span>
        <p className="text-xs text-slate-500">Turn off any shape you do not want the generator using.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {POLL_ARCHETYPES.map((a) => {
            // Membership of the OFF list, so a shape added to the registry later
            // is on by default rather than frozen out of a saved allow-list.
            const off = (settings.disabledArchetypes ?? []).includes(a.key);
            const on = !off;
            return (
              <button
                key={a.key}
                type="button"
                onClick={() =>
                  setSettings({
                    ...settings,
                    disabledArchetypes: on
                      ? [...(settings.disabledArchetypes ?? []), a.key]
                      : (settings.disabledArchetypes ?? []).filter((k) => k !== a.key),
                  })
                }
                className={`rounded-full px-3 py-1 text-sm ${
                  on
                    ? "bg-violet-600 text-white"
                    : "border border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-400"
                }`}
              >
                {a.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save settings
        </button>
        {notice && <span className="text-sm text-slate-600 dark:text-slate-400">{notice}</span>}
      </div>
    </div>
  );
}

export default PollsAdminSection;

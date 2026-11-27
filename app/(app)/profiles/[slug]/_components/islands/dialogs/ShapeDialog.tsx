"use client";

import { refreshPage } from "@/app/_shared/lib/viewer/refresh";
import { useCallback, useEffect, useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowUp, Check, ChevronDown, HelpCircle, Loader2, MessageCircle, Plus, type LucideIcon } from "lucide-react";
import { Button as DLDButton } from "@/components/ui/atoms/button/Button";
import { Text } from "@/components/ui/atoms/typography/Text";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/use-toast";
import { useAuthState } from "@/hooks/useAuthState";
import type { Topic } from "@/interfaces/podcast";
import { cn } from "@/utils/utils";
import { createTopic, fetchTopics, setTopicVote, type TopicSortOption, type TopicsSubject } from "@/app/_shared/lib/topicsApi";
import { LazyToaster } from "@/app/(app)/_components/shell/islands/LazyToaster";
import type { DialogProps } from "./types";

/**
 * A voted board row's "Shape" — the App Router copy of `components/AtomicTopics.tsx`
 * in the one mode this page opens it in (the browse dialog for a (podcast,
 * speaker) pair the fan voted for, with its "Suggest a New Topic" / "Ask a New
 * Question" forms): same markup, classes, copy and toasts. The two lists, the
 * upvotes and the new rows are the topic Server Actions (`_shared/lib/topicsApi`
 * over `topicActions.ts`), without SWR; an upvote shows at once (`useOptimistic`)
 * and settles on the re-read list. Creating or upvoting
 * refreshes the page, so the row's next step becomes Rally (the original's
 * `setEngaged`).
 */

type Kind = "topics" | "questions";

const SORT_LABEL: Record<TopicSortOption, string> = { most_upvoted: "Most Upvoted", trending: "Trending", most_recent: "Most Recent" };

const KINDS: Record<
  Kind,
  {
    type: "statement" | "question";
    label: string;
    icon: LucideIcon;
    tabOn: string;
    heading: string;
    add: string;
    emptyTitle: string;
    emptyBody: string;
    rowOn: string;
    underlineOn: string;
  }
> = {
  topics: {
    type: "statement",
    label: "Topics",
    icon: MessageCircle,
    tabOn: "text-slate-900 dark:text-white opacity-100 border-b-2 border-amber-500 -mb-[1px]",
    heading: "What should be discussed?",
    add: "Suggest a New Topic",
    emptyTitle: "No topics yet",
    emptyBody: "Be the first to suggest a topic for this dialogue",
    rowOn: "border-amber-200 dark:border-amber-800",
    underlineOn: "border-amber-500",
  },
  questions: {
    type: "question",
    label: "Questions",
    icon: HelpCircle,
    tabOn: "text-slate-900 dark:text-white opacity-100 border-b-2 border-blue-500 -mb-[1px]",
    heading: "What should the host ask?",
    add: "Ask a New Question",
    emptyTitle: "No questions yet",
    emptyBody: "Be the first to ask a question for this dialogue",
    rowOn: "border-blue-200 dark:border-blue-800",
    underlineOn: "border-blue-500",
  },
};

const TAB_OFF = "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-50";

/**
 * One type's list: its sort, its rows (null until the first read lands; a sort
 * change keeps the old rows until the new ones arrive), and the fan's selection
 * (every row they upvoted, reset whenever the list is re-read, as the original's).
 */
/** `signedIn` is null until the auth state is read: the list waits for it, so `has_voted` is read once, with the token. */
function useTopicList(subject: TopicsSubject, type: "statement" | "question", signedIn: boolean | null) {
  const [sort, setSort] = useState<TopicSortOption>("most_upvoted");
  const [rows, setRows] = useState<Topic[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (signedIn === null) return undefined;
    let live = true;
    fetchTopics(subject, type, sort).then(
      (next) => {
        if (!live) return;
        setRows(next);
        setSelected(new Set(next.filter((t) => t.has_voted).map((t) => t.id)));
      },
      (error) => {
        console.error("[profile] topics failed", error);
        if (live) setRows((prev) => prev ?? []);
      },
    );
    return () => {
      live = false;
    };
    // `subject` is fixed for the dialog's life; `signedIn` re-reads `has_voted`.
  }, [subject.podcastId, subject.speakerProfileId, subject.speakerXHandle, type, sort, signedIn, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const [shownRows, applyVote] = useOptimistic(rows, (prev: Topic[] | null, change: { id: string; voted: boolean }) =>
    prev?.map((t) => (t.id === change.id ? { ...t, has_voted: change.voted, votes_count: Math.max(0, (t.votes_count || 0) + (change.voted ? 1 : -1)) } : t)) ?? prev,
  );
  const [, startTransition] = useTransition();
  // Optimistic until the write and the re-read land; the re-read is the server's answer (and the rollback).
  const vote = (id: string, voted: boolean, write: () => Promise<unknown>) =>
    new Promise<void>((resolve) =>
      startTransition(async () => {
        applyVote({ id, voted });
        await write();
        const next = await fetchTopics(subject, type, sort).catch(() => null);
        if (next) {
          setRows(next);
          setSelected(new Set(next.filter((t) => t.has_voted).map((t) => t.id)));
        }
        resolve();
      }),
    );
  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  return { sort, setSort, rows: shownRows, selected, toggle, reload, vote };
}

export default function ShapeDialog({ data, onClose }: DialogProps) {
  const router = useRouter();
  const { userSignedIn, userInfo, isLoaded } = useAuthState();
  const signedIn = !!(userSignedIn && userInfo?.id);
  const [subject] = useState<TopicsSubject>(() => ({
    podcastId: data.podcastId,
    speakerXHandle: data.speakerXHandle ?? "",
    speakerProfileId: data.speakerProfileId,
  }));
  const guestName = data.guestName;

  const [activeTab, setActiveTab] = useState<Kind>("topics");
  const lists = {
    topics: useTopicList(subject, "statement", isLoaded ? signedIn : null),
    questions: useTopicList(subject, "question", isLoaded ? signedIn : null),
  };

  const [showNewTopic, setShowNewTopic] = useState(false);
  const [showNewQuestion, setShowNewQuestion] = useState(false);
  const [newTopicTitle, setNewTopicTitle] = useState("");
  const [newTopicDescription, setNewTopicDescription] = useState("");
  const [newQuestionText, setNewQuestionText] = useState("");
  const [showQuestionMarkHint, setShowQuestionMarkHint] = useState(false);
  const [isSubmittingTopic, setIsSubmittingTopic] = useState(false);
  const [isSubmittingQuestion, setIsSubmittingQuestion] = useState(false);

  const engaged = () => refreshPage(router);

  const handleUpvote = async (kind: Kind, topic: Topic) => {
    if (!signedIn) {
      toast({ title: "Sign in required", description: "Please sign in to upvote topics and questions." });
      return;
    }
    const vote = !topic.has_voted;
    await lists[kind].vote(topic.id, vote, () => setTopicVote(topic.id, vote, "profile_page"));
    // Only an upvote (not a removal) counts as engaging.
    if (vote) engaged();
  };

  const handleSubmitNewTopic = async () => {
    if (!newTopicTitle.trim()) return;
    if (!signedIn) {
      toast({ title: "Sign in required", description: "Please sign in to suggest topics." });
      return;
    }
    setIsSubmittingTopic(true);
    const created = await createTopic({
      ...subject,
      surface: "profile_page",
      type: "statement",
      title: newTopicTitle.trim(),
      description: newTopicDescription.trim() || undefined,
    });
    if (created) {
      setNewTopicTitle("");
      setNewTopicDescription("");
      setShowNewTopic(false);
      toast({ title: "Topic suggested!", description: "Your topic has been added to the list." });
      lists.topics.reload();
      engaged();
    }
    setIsSubmittingTopic(false);
  };

  const handleSubmitNewQuestion = async () => {
    if (!newQuestionText.trim()) return;
    if (!newQuestionText.trim().endsWith("?")) {
      setShowQuestionMarkHint(true);
      return;
    }
    if (!signedIn) {
      toast({ title: "Sign in required", description: "Please sign in to ask questions." });
      return;
    }
    setIsSubmittingQuestion(true);
    const created = await createTopic({ ...subject, surface: "profile_page", type: "question", title: newQuestionText.trim() });
    if (created) {
      setNewQuestionText("");
      setShowNewQuestion(false);
      setShowQuestionMarkHint(false);
      toast({ title: "Question asked!", description: "Your question has been added to the list." });
      lists.questions.reload();
      engaged();
    }
    setIsSubmittingQuestion(false);
  };

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="sm:max-w-[700px] max-h-[85vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-xl font-semibold flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-sm font-medium">
                <Check className="w-4 h-4" />
                Voted{guestName ? ` for ${guestName}` : ""}
              </span>
            </DialogTitle>
            <DialogDescription className="text-sm text-gray-600 dark:text-gray-400">
              Upvote topics and questions you want covered, or suggest new ones
            </DialogDescription>
          </DialogHeader>

          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as Kind)} className="flex-1 flex flex-col min-h-0">
            <div className="flex items-center gap-8 mb-4 border-b border-border">
              {(Object.keys(KINDS) as Kind[]).map((kind) => {
                const Icon = KINDS[kind].icon;
                return (
                  <button
                    key={kind}
                    onClick={() => setActiveTab(kind)}
                    className={cn("pb-3 transition-all duration-200 flex items-center gap-2", activeTab === kind ? KINDS[kind].tabOn : TAB_OFF)}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="font-medium">{KINDS[kind].label}</span>
                  </button>
                );
              })}
            </div>
            {/* Hidden TabsList for Radix state management */}
            <TabsList className="hidden">
              <TabsTrigger value="topics">Topics</TabsTrigger>
              <TabsTrigger value="questions">Questions</TabsTrigger>
            </TabsList>

            {(Object.keys(KINDS) as Kind[]).map((kind) => {
              const k = KINDS[kind];
              const list = lists[kind];
              const rows = list.rows ?? [];
              const EmptyIcon = k.icon;
              return (
                <TabsContent key={kind} value={kind} className="flex-1 flex flex-col min-h-0 mt-0">
                  <div className="flex-1 flex flex-col min-h-0 space-y-3">
                    <div className="flex items-center justify-between">
                      <Text variant="h4" className="text-gray-900 dark:text-white">
                        {k.heading}
                      </Text>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-medium text-gray-700 dark:text-gray-300">
                            {SORT_LABEL[list.sort]}
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-36">
                          {(Object.keys(SORT_LABEL) as TopicSortOption[]).map((sort) => (
                            <DropdownMenuItem key={sort} onClick={() => list.setSort(sort)}>
                              {SORT_LABEL[sort]}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>

                    <DLDButton variant="secondary" onClick={() => (kind === "topics" ? setShowNewTopic(true) : setShowNewQuestion(true))} className="w-full">
                      <Plus className="w-4 h-4" />
                      {k.add}
                    </DLDButton>

                    <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2 pr-2">
                      {list.rows === null ? (
                        <div className="flex justify-center py-8">
                          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
                        </div>
                      ) : rows.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
                          <div className="w-16 h-16 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center mb-4">
                            <EmptyIcon className="w-8 h-8 text-gray-400 dark:text-gray-600" />
                          </div>
                          <Text variant="h5" className="text-gray-900 dark:text-white mb-2">
                            {k.emptyTitle}
                          </Text>
                          <Text variant="bodyS" className="text-gray-500 dark:text-gray-400 max-w-xs">
                            {k.emptyBody}
                          </Text>
                        </div>
                      ) : (
                        rows.map((topic) => {
                          const isSelected = list.selected.has(topic.id);
                          return (
                            <button
                              key={topic.id}
                              onClick={() => list.toggle(topic.id)}
                              className={cn(
                                "rounded-xl bg-white dark:bg-gray-900 border p-3 flex items-center gap-3 w-full text-left transition-all",
                                isSelected ? k.rowOn : "border-gray-200 dark:border-gray-800 hover:border-dld-gold2/30",
                              )}
                            >
                              <div
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleUpvote(kind, topic);
                                }}
                                className={cn(
                                  "flex flex-col items-center justify-center min-w-[48px] py-2 px-2 rounded-xl transition-all border-2",
                                  topic.has_voted
                                    ? "border-dld-gold2 bg-dld-gold2/10 text-dld-goldInk"
                                    : "border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:border-dld-gold2/60",
                                )}
                              >
                                <ArrowUp className={cn("w-4 h-4", topic.has_voted && "fill-current")} />
                                <span className="text-xs font-semibold mt-0.5">{topic.votes_count || 0}</span>
                              </div>
                              <div className={cn("flex-1 min-w-0 pb-1 border-b-2 transition-colors", isSelected ? k.underlineOn : "border-transparent")}>
                                <Text variant="bodyM" className="font-semibold text-gray-900 dark:text-white line-clamp-2">
                                  {topic.title}
                                </Text>
                                {topic.has_voted && (
                                  <span className="inline-flex items-center gap-1 text-xs text-dld-goldInk mt-1">
                                    <Check className="w-3 h-3" />
                                    You upvoted this
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                </TabsContent>
              );
            })}
          </Tabs>

          <div className="flex justify-end gap-2 pt-4 border-t mt-4">
            <DLDButton variant="secondary" onClick={onClose}>
              Skip
            </DLDButton>
            <DLDButton variant="primary" onClick={onClose}>
              Done
            </DLDButton>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showNewTopic} onOpenChange={setShowNewTopic}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Suggest a Topic</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            <div>
              <Text variant="bodyS" className="text-gray-600 dark:text-gray-400 mb-2">
                Topic Title *
              </Text>
              <Input
                placeholder="e.g., AI Safety & Alignment Challenges"
                value={newTopicTitle}
                onChange={(e) => setNewTopicTitle(e.target.value)}
                className="bg-gray-50 dark:bg-gray-900"
              />
            </div>
            <div>
              <Text variant="bodyS" className="text-gray-600 dark:text-gray-400 mb-2">
                Description (optional)
              </Text>
              <Textarea
                placeholder="What makes this topic worth discussing?"
                value={newTopicDescription}
                onChange={(e) => setNewTopicDescription(e.target.value)}
                className="min-h-[80px] bg-gray-50 dark:bg-gray-900"
              />
            </div>
            <div className="flex gap-3 pt-2">
              <DLDButton variant="secondary" onClick={() => setShowNewTopic(false)} className="flex-1">
                Cancel
              </DLDButton>
              <DLDButton variant="primary" onClick={handleSubmitNewTopic} disabled={!newTopicTitle.trim() || isSubmittingTopic} className="flex-1">
                {isSubmittingTopic ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    Submitting...
                  </>
                ) : (
                  "Submit Topic"
                )}
              </DLDButton>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={showNewQuestion}
        onOpenChange={(open) => {
          setShowNewQuestion(open);
          if (!open) setShowQuestionMarkHint(false);
        }}
      >
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Ask a Question</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            <div>
              <Text variant="bodyS" className="text-gray-600 dark:text-gray-400 mb-2">
                Your Question *
              </Text>
              <Textarea
                placeholder="What question would you like answered?"
                value={newQuestionText}
                onChange={(e) => {
                  setNewQuestionText(e.target.value);
                  if (e.target.value.trim().endsWith("?")) setShowQuestionMarkHint(false);
                }}
                className="min-h-[100px] bg-gray-50 dark:bg-gray-900"
              />
              {showQuestionMarkHint && !newQuestionText.trim().endsWith("?") && (
                <Text variant="bodyXS" className="text-amber-600 dark:text-amber-400 mt-1.5 flex items-center gap-1">
                  Questions should end with a question mark (?)
                </Text>
              )}
            </div>
            <div className="flex gap-3 pt-2">
              <DLDButton variant="secondary" onClick={() => setShowNewQuestion(false)} className="flex-1">
                Cancel
              </DLDButton>
              <DLDButton
                variant="primary"
                onClick={handleSubmitNewQuestion}
                disabled={!newQuestionText.trim() || isSubmittingQuestion}
                className="flex-1"
              >
                {isSubmittingQuestion ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    Submitting...
                  </>
                ) : (
                  "Submit Question"
                )}
              </DLDButton>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <LazyToaster />
    </>
  );
}

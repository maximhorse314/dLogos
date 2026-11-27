import { motion, AnimatePresence } from "framer-motion";
import { Plus, ArrowUp, MessageCircle } from "lucide-react";
import { Text } from "@/components/ui/atoms/typography/Text";
import { Topic } from "@/interfaces/podcast";

interface ContributionSummaryCardProps {
  topicsWithVotes: number;
  questionsWithVotes: number;
  submittedTopics: Topic[];
  submittedQuestions: Topic[];
  upvotedTopics: Array<{ id: string; title: string; description?: string }>;
  upvotedQuestions: Array<{ id: string; question: string }>;
  submittedTopicIds: Set<string>;
  submittedQuestionIds: Set<string>;
}

export function ContributionSummaryCard({
  topicsWithVotes,
  questionsWithVotes,
  submittedTopics,
  submittedQuestions,
  upvotedTopics,
  upvotedQuestions,
  submittedTopicIds,
  submittedQuestionIds,
}: ContributionSummaryCardProps) {
  const hasContributions = topicsWithVotes > 0 || questionsWithVotes > 0 || submittedTopics.length > 0 || submittedQuestions.length > 0;

  if (!hasContributions) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: 10, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -10, scale: 0.95 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className="mt-8 max-w-lg mx-auto"
      >
        <div className="relative overflow-hidden rounded-xl bg-gradient-to-br from-dld-gold1/5 via-dld-gold2/10 to-dld-gold6/5 dark:from-dld-gold1/10 dark:via-dld-gold2/15 dark:to-dld-gold6/10 border border-dld-gold2/30 dark:border-dld-gold2/40 p-4">
          {/* Subtle glow pulse */}
          <div className="absolute inset-0 rounded-xl bg-gradient-to-r from-dld-gold2/0 via-dld-gold2/5 to-dld-gold2/0 animate-pulse" />
          
          <div className="relative flex flex-col items-center gap-2">
            <Text variant="bodyS" className="text-amber-900 dark:text-dld-goldInk font-semibold">
              Your dialogue impact
            </Text>
        
            <div className="flex flex-wrap items-center justify-center gap-2">
              {/* Submitted badges first (more prominent) */}
              {submittedTopics.length > 0 && (
                <motion.div
                  key={`submitted-topics-${submittedTopics.length}`}
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-100 dark:bg-amber-900/30 border border-amber-300 dark:border-amber-700/50"
                >
                  <Plus className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                  <Text variant="bodyS" className="text-amber-800 dark:text-amber-300 font-medium">
                    {submittedTopics.length} topic{submittedTopics.length !== 1 ? "s" : ""} suggested
                  </Text>
                </motion.div>
              )}
              
              {submittedQuestions.length > 0 && (
                <motion.div
                  key={`submitted-questions-${submittedQuestions.length}`}
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-100 dark:bg-amber-900/30 border border-amber-300 dark:border-amber-700/50"
                >
                  <Plus className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                  <Text variant="bodyS" className="text-amber-800 dark:text-amber-300 font-medium">
                    {submittedQuestions.length} question{submittedQuestions.length !== 1 ? "s" : ""} asked
                  </Text>
                </motion.div>
              )}

              {/* Upvoted badges */}
              {topicsWithVotes > 0 && (
                <motion.div
                  key={`topics-${topicsWithVotes}`}
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/60 dark:bg-gray-900/60 border border-dld-gold2/20"
                >
                  <ArrowUp className="w-3.5 h-3.5 text-dld-goldInk" />
                  <Text variant="bodyS" className="text-gray-700 dark:text-gray-300 font-medium">
                    {topicsWithVotes} topic{topicsWithVotes !== 1 ? "s" : ""} upvoted
                  </Text>
                </motion.div>
              )}
              
              {questionsWithVotes > 0 && (
                <motion.div
                  key={`questions-${questionsWithVotes}`}
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/60 dark:bg-gray-900/60 border border-dld-gold2/20"
                >
                  <ArrowUp className="w-3.5 h-3.5 text-dld-goldInk" />
                  <Text variant="bodyS" className="text-gray-700 dark:text-gray-300 font-medium">
                    {questionsWithVotes} question{questionsWithVotes !== 1 ? "s" : ""} upvoted
                  </Text>
                </motion.div>
              )}
            </div>

            {/* Show items preview */}
            {(submittedTopics.length > 0 || submittedQuestions.length > 0 || upvotedTopics.filter(t => !submittedTopicIds.has(t.id)).length > 0 || upvotedQuestions.filter(q => !submittedQuestionIds.has(q.id)).length > 0) && (
              <div className="w-full mt-2 pt-2 border-t border-dld-gold2/20">
                <div className="flex flex-wrap gap-1.5 justify-center">
                  {/* Show submitted items first with different styling */}
                  {submittedTopics.slice(0, 1).map((topic) => (
                    <motion.span
                      key={`submitted-${topic.id}`}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-100 dark:bg-amber-900/20 text-xs text-amber-800 dark:text-amber-300 max-w-[280px]"
                    >
                      <Plus className="w-2.5 h-2.5 flex-shrink-0" />
                      <span className="truncate">{topic.title}</span>
                    </motion.span>
                  ))}
                  {submittedQuestions.slice(0, 1).map((q) => (
                    <motion.span
                      key={`submitted-${q.id}`}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-100 dark:bg-amber-900/20 text-xs text-amber-800 dark:text-amber-300 max-w-[280px]"
                    >
                      <Plus className="w-2.5 h-2.5 flex-shrink-0" />
                      <span className="truncate">{q.title}</span>
                    </motion.span>
                  ))}
                  {/* Show upvoted items (excluding submitted ones) */}
                  {upvotedTopics.filter(t => !submittedTopicIds.has(t.id)).slice(0, 1).map((topic) => (
                    <motion.span
                      key={topic.id}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-dld-gold2/10 dark:bg-dld-gold2/20 text-xs text-gray-700 dark:text-gray-300 max-w-[280px]"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-dld-gold2 flex-shrink-0" />
                      <span className="truncate">{topic.title}</span>
                    </motion.span>
                  ))}
                  {upvotedQuestions.filter(q => !submittedQuestionIds.has(q.id)).slice(0, 1).map((q) => (
                    <motion.span
                      key={q.id}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-dld-gold2/10 dark:bg-dld-gold2/20 text-xs text-gray-700 dark:text-gray-300 max-w-[280px]"
                    >
                      <MessageCircle className="w-2.5 h-2.5 text-dld-goldInk flex-shrink-0" />
                      <span className="truncate">{q.question}</span>
                    </motion.span>
                  ))}
                  {(() => {
                    const totalItems = submittedTopics.length + submittedQuestions.length + 
                      upvotedTopics.filter(t => !submittedTopicIds.has(t.id)).length + 
                      upvotedQuestions.filter(q => !submittedQuestionIds.has(q.id)).length;
                    const shownItems = Math.min(submittedTopics.length, 1) + Math.min(submittedQuestions.length, 1) + 
                      Math.min(upvotedTopics.filter(t => !submittedTopicIds.has(t.id)).length, 1) + 
                      Math.min(upvotedQuestions.filter(q => !submittedQuestionIds.has(q.id)).length, 1);
                    const remaining = totalItems - shownItems;
                    return remaining > 0 ? (
                      <span className="inline-flex items-center text-xs text-gray-500 dark:text-gray-500">
                        +{remaining} more
                      </span>
                    ) : null;
                  })()}
                </div>
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}


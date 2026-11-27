import React, { useState, useMemo } from "react";
import { cn } from "@/utils/utils";
import { Tag } from "@/components/ui/atoms/tag/Tag";
import { MetricHubDiagram } from "@/components/ui/organisms/metric-hub-diagram/MetricHubDiagram";
import { FeedList } from "@/components/ui/organisms/feed-list/FeedList";
import { AudienceInsightsProps } from "./AudienceInsights.types";

export const AudienceInsights: React.FC<AudienceInsightsProps> = ({
  topics,
  defaultTopic,
  className,
}) => {
  // Find default topic index
  const defaultIndex = useMemo(() => {
    if (defaultTopic) {
      const index = topics.findIndex((t) => t.topic.toLowerCase() === defaultTopic.toLowerCase());
      return index >= 0 ? index : 0;
    }
    return 0;
  }, [defaultTopic, topics]);

  const [selectedTopicIndex, setSelectedTopicIndex] = useState(defaultIndex);

  const selectedTopicData = topics[selectedTopicIndex] || topics[0];

  // Generate feed list title
  const feedListTitle = selectedTopicData.feedItems.length > 0
    ? `FOUND ${selectedTopicData.feedItems.length} AUDIENCE SUBMISSION${selectedTopicData.feedItems.length === 1 ? "" : "S"}`
    : undefined;

  return (
    <div className={cn("flex flex-col gap-6", className)}>
      {/* Topic Tabs */}
      <div className="flex flex-wrap gap-2">
        {topics.map((topicData, index) => (
          <button
            key={topicData.topic}
            onClick={() => setSelectedTopicIndex(index)}
            className={cn(
              "transition-all duration-200",
              "hover:opacity-80 focus:outline-none focus:ring-2 focus:ring-dld-violet focus:ring-offset-2 focus:ring-offset-transparent rounded-full"
            )}
            aria-label={`Select ${topicData.topic} topic`}
            aria-pressed={selectedTopicIndex === index}
          >
            <Tag
              label={topicData.topic}
              variant={selectedTopicIndex === index ? "primary" : "backdrop"}
              size="lg"
              className={cn(
                selectedTopicIndex === index && "bg-dld-violet text-dld-white",
                selectedTopicIndex !== index && "text-dld-white/80 hover:bg-dld-white/20"
              )}
            />
          </button>
        ))}
      </div>

      {/* Main Content: MetricHubDiagram and FeedList */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-6 lg:gap-8 items-center">
        {/* MetricHubDiagram - Left side */}
        <div className="w-full">
          <MetricHubDiagram
            topic={selectedTopicData.topic}
            metrics={selectedTopicData.metrics}
            className="w-full"
          />
        </div>

        {/* FeedList - Right side */}
        <FeedList
          items={selectedTopicData.feedItems}
          title={feedListTitle}
          className="backdrop-blur-sm bg-dld-white/10 px-4 py-8 rounded-3xl lg:w-[490px]"
        />
      </div>
    </div>
  );
};

export default AudienceInsights;


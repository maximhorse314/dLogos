import Text from "@/components/ui/atoms/typography/Text";
import Link from "@/components/ui/atoms/typography/Link";
import { Avatar } from "@/components/ui/atoms/avatars/Avatar";
import type { Comment } from "@/types/ui/comment";

interface CommentProps {
  comment: Comment;
  className?: string;
}

const Comment: React.FC<CommentProps> = ({ comment, className }) => {
  const renderContent = (content: string, mentions?: string[]) => {
    if (!mentions || mentions.length === 0) {
      return <Text variant="bodyM" className="text-dld-white/70">{content}</Text>;
    }

    // Split content by mentions and render accordingly
    let processedContent = content;
    mentions.forEach(mention => {
      processedContent = processedContent.replace(mention, `MENTION_PLACEHOLDER_${mention}`);
    });

    const parts = processedContent.split("MENTION_PLACEHOLDER_");
    
    return (
      <div className="flex flex-wrap">
        {parts.map((part, index) => {
          if (index === 0) {
            return part ? <Text key={index} variant="bodyM" className="text-dld-white/70">{part}</Text> : null;
          }
          
          const mention = mentions[index - 1];
          const remainingText = part.replace(mention, "");
          
          return (
            <div key={index}>
              <Text variant="bodyM" className="text-dld-white/70">
                <Link href="#" textClassName="text-dld-white/70">
                  {mention}
                </Link>
                {remainingText}
              </Text>
            </div>
            );
        })}
      </div>
    );
  };

  return (
    <article className={`flex items-start gap-[10px] ${className || ""}`}>
      <Avatar
        src={comment.author.image}
        alt={comment.author.name}
        name={comment.author.name}
        size="lg"
        variant="hexagon"
        clickable={true}
        onClick={() => {
          //TODO: Add redirect to profile page
          // window.open(comment.author.profileUrl, "_blank");
          console.log("Redirecting to profile page");
        }}
      />
      <div className="flex-1 space-y-1">
        <div className="flex items-center gap-[10px]">
          <Link href={comment.author.profileUrl} textClassName="font-medium text-dld-white/70">
            {comment.author.name}
          </Link>
          <div className="space-x-1">
            <Link href={comment.author.profileUrl} variant="linkS" textClassName="text-dld-white/70 font-normal">
              {comment.author.handle}
            </Link>
            <span className="text-dld-white/70">•</span>
            <Text variant="caption" className="text-dld-white/70 font-normal">
              {comment.timestamp}
            </Text>
          </div>
        </div>
        <div className="text-sm">
          {renderContent(comment.content, comment.mentions)}
        </div>
      </div>
    </article>
  );
};

export default Comment;
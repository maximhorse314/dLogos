import React from "react";
import Comment from "../../molecules/comment/Comment";
import type { Comment as CommentType } from "@/types/ui/comment";
import { mockComments } from "@/data/mockComments";

interface CommentListProps {
  comments?: CommentType[];
  className?: string;
  fadedCommentsCount?: number;
}

const CommentList: React.FC<CommentListProps> = ({ 
  comments = mockComments, 
  className,
  fadedCommentsCount = 0
}) => {
  return (
    <div className={`space-y-8 ${className || ""}`}>
      {comments.map((comment, index) => {
        const isFaded = index < fadedCommentsCount;
        const isFirstFaded = isFaded && index === fadedCommentsCount - 1;
        
        return (
          <div 
            key={comment.id}
            className={`transition-opacity duration-300 ${
              isFaded 
                ? isFirstFaded 
                  ? "opacity-60" 
                  : "opacity-40"
                : "opacity-100"
            }`}
          >
            <Comment 
              comment={comment}
            />
          </div>
        );
      })}
    </div>
  );
};

export default CommentList;

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import Image from "next/image";
import { useEffect, useState } from "react";

function decodeText(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

interface TweetPreviewBoxProps {
  tweetText: string;
  onShare: (text: string) => void;
  imageUrl?: string;
  extraFooter?: React.ReactNode;
}

export function TweetPreviewBox({ tweetText, onShare, imageUrl, extraFooter }: TweetPreviewBoxProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editedText, setEditedText] = useState(() => decodeText(tweetText));
  const [tempText, setTempText] = useState(() => decodeText(tweetText));
  // A new tweetText resets both drafts, during render (not in an effect).
  const [sourceText, setSourceText] = useState(tweetText);
  if (sourceText !== tweetText) {
    setSourceText(tweetText);
    setEditedText(decodeText(tweetText));
    setTempText(decodeText(tweetText));
  }

  // Decode URL encoded text
  // Add animation styles when component mounts
  useEffect(() => {
    // Create unique ID to avoid style duplication
    const styleId = "tweet-preview-box-animations";

    // Only add styles if they don't already exist
    if (!document.getElementById(styleId)) {
      const style = document.createElement("style");
      style.id = styleId;
      style.innerHTML = `
        @keyframes pulse-slow {
          0%, 100% {
            transform: scale(1);
            box-shadow: 0 0 15px rgba(147, 51, 234, 0.5);
          }
          50% {
            transform: scale(1.01);
            box-shadow: 0 0 20px rgba(168, 85, 247, 0.6);
          }
        }
        
        @keyframes gradient-x {
          0% {
            background-position: 0% 50%;
          }
          50% {
            background-position: 100% 50%;
          }
          100% {
            background-position: 0% 50%;
          }
        }
        
        .animate-pulse-slow {
          animation: pulse-slow 3s ease-in-out infinite;
        }
        
        .animate-gradient-x {
          background-size: 200% 200%;
          animation: gradient-x 15s ease infinite;
        }
        
        .tweet-text-wrap {
          overflow-wrap: break-word;
          word-wrap: break-word;
          word-break: break-word;
          hyphens: auto;
        }
        
        .tweet-url {
          display: inline-block;
          max-width: 100%;
          overflow-wrap: break-word;
          word-wrap: break-word;
          word-break: break-all;
          color: #1d9bf0;
        }
        
        .editable-tweet-text {
          cursor: pointer;
          transition: all 0.2s ease;
          position: relative;
          padding: 8px;
          margin: -8px;
          border-radius: 6px;
        }
        
        .editable-tweet-text:hover {
          background-color: rgba(147, 51, 234, 0.08);
        }
        
        .editable-tweet-text:hover::after {
          content: "Click to edit";
          position: absolute;
          top: -24px;
          right: 4px;
          font-size: 11px;
          color: #826bff;
          font-weight: 500;
          pointer-events: none;
          background: rgba(255, 255, 255, 0.9);
          backdrop-filter: blur(4px);
          padding: 2px 6px;
          border-radius: 4px;
          border: 1px solid rgba(147, 51, 234, 0.2);
        }
        
        .dark .editable-tweet-text:hover::after {
          background: rgba(0, 0, 0, 0.8);
          color: #a78bfa;
          border: 1px solid rgba(168, 85, 247, 0.3);
        }
      `;
      document.head.appendChild(style);
    }

    // Cleanup on component unmount - only if no other instances are present
    return () => {
      // Check if there are any TweetPreviewBox components still in the DOM
      if (!document.querySelector("[data-tweet-preview-box]")) {
        const styleElement = document.getElementById(styleId);
        if (styleElement) {
          document.head.removeChild(styleElement);
        }
      }
    };
  }, []);

  // Function to format text with URL highlighting
  const formatTweetText = (text: string) => {
    const urlRegex = /(https?:\/\/[^\s]+)/g;

    // Split by new lines first to preserve line breaks
    return text.split("\n\n").map((line, lineIndex) => {
      // Then replace URLs with styled spans
      const formattedLine = line.replace(urlRegex, (url) => {
        return `<span class="tweet-url">${url}</span>`;
      });

      return (
        <span
          key={lineIndex}
          className={lineIndex > 0 ? "block mt-1" : ""}
          dangerouslySetInnerHTML={{ __html: formattedLine }}
        />
      );
    });
  };

  const handleEditClick = () => {
    setIsEditing(true);
    setTempText(editedText);
  };

  const handleSave = () => {
    setEditedText(tempText);
    setIsEditing(false);
  };

  const handleBlur = () => {
    setEditedText(tempText);
    setIsEditing(false);
  };

  const handleShare = () => {
    // Use the current text being edited if in edit mode, otherwise use saved text
    const currentText = isEditing ? tempText : editedText;

    // If we're editing, save the current text first
    if (isEditing) {
      setEditedText(tempText);
      setIsEditing(false);

      // Add a small delay to ensure state is updated before calling onShare
      setTimeout(() => {
        onShare(tempText);
      }, 100);
    } else {
      onShare(currentText);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      handleSave();
    } else if (e.key === "Escape") {
      setTempText(editedText);
      setIsEditing(false);
    }
  };

  return (
    <Card
      className="mb-6 min-h-[220px] flex flex-col hover:shadow-md transition-all duration-300 bg-gradient-to-br from-blue-100 to-indigo-50 dark:from-indigo-950 dark:to-purple-900 border-2 border-purple-500/60 dark:border-purple-600/80 relative overflow-hidden shadow-[0_0_20px_rgba(147,51,234,0.6)] dark:shadow-[0_0_25px_rgba(168,85,247,0.7)]"
      data-tweet-preview-box
    >
      <div className="absolute inset-0 bg-gradient-to-r from-purple-500/20 via-blue-500/20 to-purple-500/20 dark:from-purple-500/30 dark:via-blue-500/25 dark:to-purple-500/30"></div>
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(168,85,247,0.25),transparent_70%)] dark:bg-[radial-gradient(circle_at_50%_50%,rgba(168,85,247,0.4),transparent_70%)]"></div>
      <CardContent className="p-6 flex-1 flex flex-col relative z-10">
        <div className="flex items-start mb-3 justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold">Your share preview</h3>
            <p className="text-xs text-muted-foreground">
              {isEditing ? "Editing tweet" : "Share on socials to spark the next wave of support"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsEditing(true)}
            className="text-xs font-medium text-purple-600 underline underline-offset-2 hover:text-purple-700"
          >
            Edit
          </button>
        </div>

        <div className="border border-gray-200 dark:border-gray-800 rounded-lg p-4 mb-4 bg-white dark:bg-gray-950 overflow-hidden">
          {isEditing ? (
            <div className="space-y-2">
              <Textarea
                value={tempText}
                onChange={(e) => setTempText(e.target.value)}
                onKeyDown={handleKeyDown}
                onBlur={handleBlur}
                className="text-sm resize-none min-h-[100px] border-purple-200 dark:border-purple-800 focus:border-purple-500 dark:focus:border-purple-400"
                placeholder="Edit your tweet..."
                autoFocus
              />
              <div className="text-xs text-muted-foreground">
                {tempText.length}/280 characters
                <span className="ml-2">
                  Press Cmd/Ctrl+Enter to save, Esc to cancel
                </span>
              </div>
            </div>
          ) : (
            <div
              className="editable-tweet-text text-sm break-words tweet-text-wrap rounded"
              onClick={handleEditClick}
            >
              {formatTweetText(editedText)}
            </div>
          )}

          {/* Social Share Image Preview */}
          <div className="mt-3 rounded-md overflow-hidden border border-gray-200 dark:border-gray-700">
            <div className="relative w-full aspect-[16/9]">
              {imageUrl ? (
                <Image
                  src={imageUrl}
                  alt="Petition image"
                  fill
                  className="object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-gray-200 to-gray-300 dark:from-gray-800 dark:to-gray-900 animate-pulse flex items-center justify-center">
                  <svg 
                    className="w-16 h-16 text-gray-400 dark:text-gray-600" 
                    fill="none" 
                    stroke="currentColor" 
                    viewBox="0 0 24 24"
                  >
                    <path 
                      strokeLinecap="round" 
                      strokeLinejoin="round" 
                      strokeWidth={1.5} 
                      d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" 
                    />
                  </svg>
                </div>
              )}
            </div>
          </div>
        </div>

        {extraFooter}
        <Button
          variant="outline"
          className="flex items-center justify-center gap-2 px-6 py-3 transition-all duration-200 border border-gray-300 dark:border-gray-700 text-gray-600 dark:text-white bg-white/80 dark:bg-gray-950/70 hover:bg-gray-50 dark:hover:bg-gray-900/80 hover:border-gray-400 dark:hover:border-gray-600 hover:text-gray-800 dark:hover:text-gray-300"
          onClick={handleShare}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
          </svg>
          Share on X
        </Button>
      </CardContent>
    </Card>
  );
} 

import { ReloadIcon } from "@radix-ui/react-icons";

/**
 * The two screens every OAuth callback shows, with the Pages callbacks' markup
 * and copy: a spinner while the session is exchanged, and an error with one
 * way out. Rendered by the callback islands (client), so no server-only code.
 */

export function CallbackPending({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen">
      <ReloadIcon className="h-10 w-10 animate-spin mb-4" />
      <div className="text-center">
        <h2 className="text-2xl font-bold mb-4">{title}</h2>
        <p className="text-muted-foreground">{body}</p>
      </div>
    </div>
  );
}

/** `messages[0]` gets the Pages callbacks' `mb-2`; a second one (the hook's error) doesn't. */
export function CallbackError({
  title,
  messages,
  action,
  onAction,
}: {
  title: string;
  messages: (string | null | undefined)[];
  action: string;
  onAction: () => void;
}) {
  const [first, second] = messages;
  return (
    <div className="flex flex-col items-center justify-center min-h-screen">
      <div className="text-center">
        <h2 className="text-2xl font-bold mb-4 text-red-500">{title}</h2>
        <div className="text-muted-foreground mb-6">
          {first && <p className="mb-2">{first}</p>}
          {second && <p>{second}</p>}
        </div>
        <button onClick={onAction} className="px-4 py-2 bg-primary text-white rounded-md">
          {action}
        </button>
      </div>
    </div>
  );
}

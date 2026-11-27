import type { ReactNode } from "react";

/** One look for every error and 404 body (docs/playbooks/page.md §12). */
export function StatusMessage({
  eyebrow,
  title,
  body,
  action,
}: {
  eyebrow?: string;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-24 text-center" role="status">
      {eyebrow ? <p className="text-base font-semibold text-indigo-600">{eyebrow}</p> : null}
      <h1 className="mt-2 text-2xl font-semibold text-gray-900 dark:text-white sm:text-3xl">{title}</h1>
      {body ? <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">{body}</p> : null}
      {action ? <div className="mt-8">{action}</div> : null}
    </div>
  );
}

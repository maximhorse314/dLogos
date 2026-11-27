import { useCallback, useMemo, useState } from "react";
import { z } from "zod";
import { N8nWebhookKey } from "@/lib/n8n";
import { useAccessToken } from "@/hooks/useAccessToken";

type ApiResult<Data = unknown> =
  | { success: true; data: Data | null; error?: string | null; message?: string }
  | { success: false; data?: null; error: string | null; message?: string };

interface UseN8nWebhookOptions<
  Schema extends z.ZodTypeAny,
  Result = unknown,
> {
  key: N8nWebhookKey;
  schema: Schema;
  /**
   * Optional message shown when the webhook call fails without an explicit error.
   * Defaults to "Failed to trigger webhook."
   */
  fallbackErrorMessage?: string;
  /**
   * Normalize or post-process the response data before returning it.
   */
  transform?: (data: unknown | null) => Result;
}

interface UseN8nWebhookState<Result> {
  trigger: (input: unknown) => Promise<Result>;
  isLoading: boolean;
  error: string | null;
  reset: () => void;
}

const DEFAULT_ERROR_MESSAGE = "Failed to trigger webhook.";

export function useN8nWebhook<Schema extends z.ZodTypeAny, Result = unknown>({
  key,
  schema,
  fallbackErrorMessage = DEFAULT_ERROR_MESSAGE,
  transform,
}: UseN8nWebhookOptions<Schema, Result>): UseN8nWebhookState<Result> {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { accessToken, isLoading: isTokenLoading } = useAccessToken();

  const normalizedTransform = useMemo(
    () =>
      transform ??
      ((data: unknown | null) => data as Result),
    [transform],
  );

  const trigger = useCallback(
    async (input: unknown) => {
      const payload = schema.parse(input);

      if (isTokenLoading) {
        throw new Error("Authenticating… please try again in a moment.");
      }

      if (!accessToken) {
        throw new Error("You must be signed in to trigger this webhook.");
      }

      try {
        setIsLoading(true);
        setError(null);

        const response = await fetch("/api/v2/n8n/webhook", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          credentials: "include",
          body: JSON.stringify({ key, payload }),
        });

        let parsed: ApiResult;
        try {
          parsed = (await response.json()) as ApiResult;
        } catch (parseError) {
          const errorMessage =
            parseError instanceof Error
              ? parseError.message
              : "Unable to parse webhook response.";
          throw new Error(errorMessage);
        }

        if (!response.ok || !parsed.success) {
          const errorMessage =
            parsed.message ??
            parsed.error ??
            (response.status === 401
              ? "You must be signed for  this action."
              : fallbackErrorMessage);

          throw new Error(
            response.ok
              ? errorMessage
              : `${errorMessage} (status ${response.status})`,
          );
        }

        return normalizedTransform(parsed.data ?? null);
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : fallbackErrorMessage;
        setError(errorMessage);
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [
      accessToken,
      fallbackErrorMessage,
      isTokenLoading,
      key,
      normalizedTransform,
      schema,
    ],
  );

  const reset = useCallback(() => {
    setError(null);
    setIsLoading(false);
  }, []);

  return {
    trigger,
    isLoading,
    error,
    reset,
  };
}


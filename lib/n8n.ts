export const N8N_WEBHOOK_ROUTES = {
  SCRAPE_SPEAKER_DATA_BY_X_HANDLE: "scrape-speaker-data-by-x-handle",
} as const;

export type N8nWebhookKey = keyof typeof N8N_WEBHOOK_ROUTES;

export const resolveN8nWebhookPath = (key: N8nWebhookKey) =>
  N8N_WEBHOOK_ROUTES[key];


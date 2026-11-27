CREATE TABLE IF NOT EXISTS app_configs (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE app_configs IS 'Application configuration storage in key-value format';
COMMENT ON COLUMN app_configs.key IS 'Unique configuration key identifier';
COMMENT ON COLUMN app_configs.value IS 'Configuration value stored as TEXT'; 

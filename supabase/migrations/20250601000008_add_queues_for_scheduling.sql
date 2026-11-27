-- Create the extension if not exists
CREATE EXTENSION IF NOT EXISTS "pgmq";

-- Create the email_queue
SELECT pgmq.create('email_queue');

-- Create pgmq_public schema if not exists
CREATE SCHEMA IF NOT EXISTS pgmq_public;

-- Create wrapper functions in pgmq_public schema to expose via PostgREST
CREATE OR REPLACE FUNCTION pgmq_public.send(queue_name text, message jsonb, sleep_seconds int DEFAULT 0)
RETURNS bigint AS $$
  SELECT pgmq.send(queue_name, message, sleep_seconds);
$$ LANGUAGE SQL SECURITY DEFINER;

CREATE OR REPLACE FUNCTION pgmq_public.send_batch(queue_name text, messages jsonb[], sleep_seconds int DEFAULT 0)
RETURNS bigint AS $$
  SELECT pgmq.send_batch(queue_name, messages, sleep_seconds);
$$ LANGUAGE SQL SECURITY DEFINER;

CREATE OR REPLACE FUNCTION pgmq_public.read(queue_name text, sleep_seconds int DEFAULT 30, n int DEFAULT 1)
RETURNS SETOF pgmq.message_record AS $$
  SELECT pgmq.read(queue_name, sleep_seconds, n);
$$ LANGUAGE SQL SECURITY DEFINER;

CREATE OR REPLACE FUNCTION pgmq_public.pop(queue_name text)
RETURNS pgmq.message_record AS $$
  SELECT pgmq.pop(queue_name);
$$ LANGUAGE SQL SECURITY DEFINER;

CREATE OR REPLACE FUNCTION pgmq_public.archive(queue_name text, message_id bigint)
RETURNS void AS $$
  SELECT pgmq.archive(queue_name, message_id);
$$ LANGUAGE SQL SECURITY DEFINER;

CREATE OR REPLACE FUNCTION pgmq_public.delete(queue_name text, message_id bigint)
RETURNS void AS $$
  SELECT pgmq.delete(queue_name, message_id);
$$ LANGUAGE SQL SECURITY DEFINER;

-- Grant access to the pgmq_public schema and its functions
GRANT USAGE ON SCHEMA pgmq_public TO anon, authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pgmq_public TO anon, authenticated, service_role;

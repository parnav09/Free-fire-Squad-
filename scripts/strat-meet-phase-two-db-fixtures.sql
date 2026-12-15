CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;

CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

CREATE SCHEMA storage;
CREATE TABLE storage.buckets (
 id text PRIMARY KEY,
 name text NOT NULL,
 public boolean NOT NULL DEFAULT false,
 file_size_limit bigint,
 allowed_mime_types text[]
);
CREATE TABLE storage.objects (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 bucket_id text NOT NULL REFERENCES storage.buckets(id),
 name text NOT NULL,
 owner_id uuid,
 metadata jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(bucket_id,name)
);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA storage TO authenticated,anon;
GRANT SELECT,INSERT,DELETE ON storage.objects TO authenticated;
-- Supabase Storage exposes this helper in hosted/local Supabase.
-- The disposable PostgreSQL fixture mirrors its folder-only path semantics
-- so Storage RLS policies can be replayed without the Storage extension.
CREATE OR REPLACE FUNCTION storage.foldername(name text)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
  SELECT CASE
    WHEN position('/' in name) > 0
      THEN (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
    ELSE ARRAY[]::text[]
  END
$$;
GRANT EXECUTE ON FUNCTION storage.foldername(text) TO authenticated, anon, service_role;

CREATE SCHEMA realtime;
CREATE TABLE realtime.messages (extension text NOT NULL, topic text NOT NULL, payload jsonb NOT NULL DEFAULT '{}'::jsonb);
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION realtime.topic() RETURNS text
LANGUAGE sql STABLE
AS $$ SELECT current_setting('realtime.topic', true) $$;

CREATE TABLE public.teams (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES auth.users(id)
);
CREATE TABLE public.team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  status text NOT NULL DEFAULT 'active',
  membership_role text NOT NULL DEFAULT 'member',
  display_name text,
  assigned_role text,
  player_number integer
);
CREATE TABLE public.team_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id),
  setting_key text NOT NULL,
  setting_value jsonb NOT NULL,
  UNIQUE(team_id, setting_key)
);

GRANT USAGE ON SCHEMA public, auth, realtime, storage TO authenticated, anon, service_role;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
GRANT EXECUTE ON FUNCTION realtime.topic() TO authenticated, anon;
GRANT SELECT ON public.teams, public.team_members TO authenticated;
GRANT SELECT, INSERT ON realtime.messages TO authenticated;

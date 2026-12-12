CREATE TABLE public.personal_wa_connection_read_cache (instance_id text NOT NULL, method text NOT NULL CHECK (method IN ('getWaSettings','getStateInstance')), response jsonb NOT NULL, expires_at timestamptz NOT NULL, PRIMARY KEY(instance_id,method));
GRANT ALL ON public.personal_wa_connection_read_cache TO service_role;
ALTER TABLE public.personal_wa_connection_read_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.personal_wa_connection_read_cache FROM anon,authenticated;
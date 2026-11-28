CREATE TABLE public.media_vision_cache (
  cache_key text PRIMARY KEY,
  verdict jsonb NOT NULL,
  model text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.media_vision_cache TO service_role;
ALTER TABLE public.media_vision_cache ENABLE ROW LEVEL SECURITY;
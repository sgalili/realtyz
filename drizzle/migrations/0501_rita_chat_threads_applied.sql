-- Several separate conversations with Rita in the in-app chat. Each message belongs to one thread;
-- messages written by the server without a thread (Rita invitations, replays) land in the user's latest thread.
CREATE TABLE IF NOT EXISTS public.ai_chat_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  workspace_owner_id uuid,
  title text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_chat_threads_user_idx ON public.ai_chat_threads(user_id, workspace_owner_id, last_message_at DESC);
ALTER TABLE public.ai_chat_threads ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own chat threads read" ON public.ai_chat_threads;
CREATE POLICY "own chat threads read" ON public.ai_chat_threads FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own chat threads insert" ON public.ai_chat_threads;
CREATE POLICY "own chat threads insert" ON public.ai_chat_threads FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own chat threads update" ON public.ai_chat_threads;
CREATE POLICY "own chat threads update" ON public.ai_chat_threads FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own chat threads delete" ON public.ai_chat_threads;
CREATE POLICY "own chat threads delete" ON public.ai_chat_threads FOR DELETE TO authenticated USING (auth.uid() = user_id);

ALTER TABLE public.ai_drawer_history ADD COLUMN IF NOT EXISTS thread_id uuid REFERENCES public.ai_chat_threads(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS ai_drawer_history_thread_idx ON public.ai_drawer_history(thread_id, created_at);

-- Existing history becomes one thread per user and workspace.
INSERT INTO public.ai_chat_threads(user_id, workspace_owner_id, title, created_at, last_message_at)
SELECT h.user_id, h.workspace_owner_id,
       left(coalesce((SELECT h2.content FROM public.ai_drawer_history h2 WHERE h2.user_id = h.user_id AND h2.workspace_owner_id IS NOT DISTINCT FROM h.workspace_owner_id AND h2.role = 'user' ORDER BY h2.created_at LIMIT 1), 'שיחה עם ריטה'), 40),
       min(h.created_at), max(h.created_at)
  FROM public.ai_drawer_history h
 WHERE h.thread_id IS NULL
   AND NOT EXISTS (SELECT 1 FROM public.ai_chat_threads t WHERE t.user_id = h.user_id AND t.workspace_owner_id IS NOT DISTINCT FROM h.workspace_owner_id)
 GROUP BY h.user_id, h.workspace_owner_id;
UPDATE public.ai_drawer_history h SET thread_id = t.id
  FROM public.ai_chat_threads t
 WHERE h.thread_id IS NULL AND t.user_id = h.user_id AND t.workspace_owner_id IS NOT DISTINCT FROM h.workspace_owner_id;

CREATE OR REPLACE FUNCTION public.ai_drawer_history_thread()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t uuid;
BEGIN
  IF NEW.thread_id IS NULL THEN
    SELECT id INTO _t FROM public.ai_chat_threads
     WHERE user_id = NEW.user_id AND workspace_owner_id IS NOT DISTINCT FROM NEW.workspace_owner_id
     ORDER BY last_message_at DESC LIMIT 1;
    IF _t IS NULL THEN
      INSERT INTO public.ai_chat_threads(user_id, workspace_owner_id, title) VALUES (NEW.user_id, NEW.workspace_owner_id, NULL) RETURNING id INTO _t;
    END IF;
    NEW.thread_id := _t;
  ELSIF NOT EXISTS (SELECT 1 FROM public.ai_chat_threads WHERE id = NEW.thread_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'thread does not belong to user' USING ERRCODE = '42501';
  END IF;
  UPDATE public.ai_chat_threads
     SET last_message_at = greatest(last_message_at, coalesce(NEW.created_at, now())),
         title = coalesce(title, CASE WHEN NEW.role = 'user' THEN left(regexp_replace(NEW.content, '\s+', ' ', 'g'), 40) END)
   WHERE id = NEW.thread_id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS ai_drawer_history_thread ON public.ai_drawer_history;
CREATE TRIGGER ai_drawer_history_thread BEFORE INSERT ON public.ai_drawer_history FOR EACH ROW EXECUTE FUNCTION public.ai_drawer_history_thread();

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218070000_rita_chat_threads') ON CONFLICT DO NOTHING;

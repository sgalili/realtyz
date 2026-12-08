CREATE TABLE public.personal_wa_reply_permissions (
 workspace_owner_id uuid NOT NULL,
 instance_id text NOT NULL CHECK (instance_id ~ '^[0-9]+$'),
 days integer[] NOT NULL DEFAULT ARRAY[0,1,2,3,4],
 start_time time NOT NULL DEFAULT '09:00',
 end_time time NOT NULL DEFAULT '20:00',
 identity text NOT NULL DEFAULT 'rita' CHECK (identity IN ('self','rita')),
 mode text NOT NULL DEFAULT 'notify' CHECK (mode IN ('notify','copilot','autopilot')),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (workspace_owner_id, instance_id),
 CHECK (cardinality(days) BETWEEN 1 AND 7 AND days <@ ARRAY[0,1,2,3,4,5,6]),
 CHECK (start_time < end_time)
);
GRANT SELECT, INSERT, UPDATE ON public.personal_wa_reply_permissions TO authenticated;
GRANT ALL ON public.personal_wa_reply_permissions TO service_role;
ALTER TABLE public.personal_wa_reply_permissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY owner_reply_permissions ON public.personal_wa_reply_permissions FOR ALL TO authenticated
 USING (workspace_owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.workspace_whatsapp_settings s WHERE s.workspace_owner_id = auth.uid() AND s.green_api_instance_id = instance_id AND s.qr_status = 'connected'))
 WITH CHECK (workspace_owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.workspace_whatsapp_settings s WHERE s.workspace_owner_id = auth.uid() AND s.green_api_instance_id = instance_id AND s.qr_status = 'connected'));

import { supabase } from '@/integrations/supabase/client';

export const SAMPLE_TEXT = 'שלום, רציתי לעדכן שמצאתי דירה שיכולה להתאים לך. אשמח לתאם ביקור בנכס ולענות על כל שאלה. מתי נוח לך לדבר?';

export async function synthesize(text: string, voiceId: string, sample = false): Promise<Blob> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('נדרשת התחברות');
  const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ivr-broadcast`, { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}`, apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ source: 'tts', text, voice_id: voiceId, generate_only: true, preview_only: sample }) });
  if (!response.ok) throw new Error('audio_failed');
  if (response.headers.get('content-type')?.startsWith('audio/')) return response.blob();
  const data = await response.json() as { audio_url?: string };
  if (!data.audio_url) throw new Error('audio_missing');
  const audio = await fetch(data.audio_url);
  if (!audio.ok) throw new Error('audio_download_failed');
  return audio.blob();
}

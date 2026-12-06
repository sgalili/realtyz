import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Mic, Plus, Square, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AddVoiceDialog } from '@/components/voice/AddVoiceDialog';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { IVR_DEFAULT_VOICES, RITA_DEFAULT_VOICE_ID } from '../../../supabase/functions/_shared/ivrVoices';
import { listElevenLabsAccountVoices } from '@/lib/elevenLabsVoices.functions';

type VoiceRow = { id: string; name: string; voice_id: string; source: string | null };
const voicePriority = (name: string) => /^קרינית$|^karinit$/i.test(name.trim()) ? 0 : /^קרין$|^karin$/i.test(name.trim()) ? 1 : 2;

/** Compact preparation only: no agent, webhook or campaign dispatch configuration. */
export function CompactIvrStrip() {
  const workspace = useActiveWorkspaceOwnerId();
  const readAccountVoices = useServerFn(listElevenLabsAccountVoices);
  const [voice, setVoice] = useState<string>(RITA_DEFAULT_VOICE_ID);
  const [uploadName, setUploadName] = useState('');
  const [recording, setRecording] = useState(false);
  const [recordedReady, setRecordedReady] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [addVoiceOpen, setAddVoiceOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const recordedUrlRef = useRef<string | null>(null);
  const savedVoices = useQuery({
    queryKey: ['compact-ivr-voices', workspace], enabled: !!workspace, staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('cloned_voices').select('id,name,voice_id,source').eq('workspace_owner_id', workspace ?? '').order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      return (data ?? []) as VoiceRow[];
    },
  });
  const accountVoices = useQuery({
    queryKey: ['elevenlabs-account-voices', workspace], enabled: !!workspace, staleTime: 300_000, retry: false,
    queryFn: () => readAccountVoices({ data: { workspace: workspace ?? '' } }),
  });
  const customClone = savedVoices.data?.find(row => row.source === 'upload') ?? null;
  const dynamicVoices = [...(accountVoices.data ?? [])].sort((a, b) => voicePriority(a.name) - voicePriority(b.name) || a.name.localeCompare(b.name, 'he'));
  const shownDynamic = dynamicVoices.filter(row => !IVR_DEFAULT_VOICES.some(defaultVoice => defaultVoice.voice_id === row.id));
  const shownSaved = (savedVoices.data ?? []).filter(row => row.voice_id && !IVR_DEFAULT_VOICES.some(defaultVoice => defaultVoice.voice_id === row.voice_id) && !dynamicVoices.some(dynamic => dynamic.id === row.voice_id));

  useEffect(() => () => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    if (recordedUrlRef.current) URL.revokeObjectURL(recordedUrlRef.current);
  }, []);

  async function toggleRecording() {
    if (recording) { recorderRef.current?.stop(); setRecording(false); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = event => { if (event.data.size) chunksRef.current.push(event.data); };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (recordedUrlRef.current) URL.revokeObjectURL(recordedUrlRef.current);
        recordedUrlRef.current = URL.createObjectURL(blob);
        stream.getTracks().forEach(track => track.stop());
        setRecordedReady(true);
        toast.success('ההקלטה מוכנה');
      };
      recorderRef.current = recorder;
      recorder.start(); setSeconds(0); setRecordedReady(false); setRecording(true);
    } catch { toast.error('לא ניתן לגשת למיקרופון'); }
  }

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => setSeconds(value => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  return <>
    <div className="flex min-w-0 flex-wrap items-center gap-2" dir="rtl" aria-label="אפשרויות IVR">
      <Select value={voice} onValueChange={value => { if (value === '__add_voice') { setAddVoiceOpen(true); return; } setVoice(value); }}>
        <SelectTrigger className="h-10 min-w-36 flex-1 font-bold" aria-label="בחירת קול ל-IVR"><SelectValue placeholder="בחירת קול" /></SelectTrigger>
        <SelectContent dir="rtl">
          {IVR_DEFAULT_VOICES.map(row => <SelectItem key={row.voice_id} value={row.voice_id}>{row.label}</SelectItem>)}
          {shownDynamic.map(row => <SelectItem key={row.id} value={row.id}>{row.name}</SelectItem>)}
          {shownSaved.map(row => <SelectItem key={row.id} value={row.voice_id}>{row.name}</SelectItem>)}
          {!customClone && <SelectItem value="__add_voice"><span className="inline-flex items-center gap-1"><Plus className="h-4 w-4" />שיבוט קול אישי</span></SelectItem>}
        </SelectContent>
      </Select>
      <input ref={fileRef} type="file" accept="audio/*" className="sr-only" onChange={event => { const file = event.target.files?.[0]; if (file) { setUploadName(file.name); toast.success('קובץ האודיו מוכן'); } event.target.value = ''; }} />
      <Button type="button" variant="outline" size="icon" className="wa-rita-action h-10 w-10 shrink-0" data-active={!!uploadName} aria-pressed={!!uploadName} aria-label="העלאת קובץ אודיו" title={uploadName || 'העלאת קובץ אודיו'} onClick={() => fileRef.current?.click()}><Upload className="h-5 w-5" /></Button>
      <Button type="button" variant="outline" size="icon" className="wa-rita-action h-10 w-10 shrink-0" data-active={recording || recordedReady} aria-pressed={recording} aria-label={recording ? 'עצירת הקלטה' : 'הקלטת אודיו'} title={recording ? `מקליט ${seconds} שניות` : 'הקלטת אודיו'} onClick={() => void toggleRecording()}>{recording ? <Square className="h-4 w-4" /> : <Mic className="h-5 w-5" />}</Button>
    </div>
    {accountVoices.isError && <p className="text-xs text-muted-foreground">ספריית החשבון אינה זמינה כרגע; הקולות השמורים עדיין ניתנים לבחירה.</p>}
    <AddVoiceDialog open={addVoiceOpen} onClose={() => setAddVoiceOpen(false)} onAdded={row => { setVoice(row.voice_id); setAddVoiceOpen(false); void savedVoices.refetch(); }} />
  </>;
}

import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Loader2, Mic, Pause, Play, Plus, Square, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AddVoiceDialog } from '@/components/voice/AddVoiceDialog';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { IVR_DEFAULT_VOICES } from '../../../supabase/functions/_shared/ivrVoices';
import { deleteOwnVoiceClone, listElevenLabsAccountVoices } from '@/lib/elevenLabsVoices.functions';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { canCreatePersonalVoiceClone, PERSONAL_VOICE_CLONE_SECONDS } from '@/lib/voiceClonePolicy';

type VoiceRow = { id: string; name: string; voice_id: string; source: string | null };
const voicePriority = (name: string) => /^קרין$|^karin$/i.test(name.trim()) ? 0 : /^קרינית$|^karinit$/i.test(name.trim()) ? 1 : 2;
const SAMPLE_TEXT = 'שלום, כאן ריטה מ-TORAFF. אשמח לספר לכם בקצרה על נכס שמתאים לכם.';

/** Compact preparation only: no agent, webhook or campaign dispatch configuration. */
export function CompactIvrStrip({ onAudio }: { onAudio?: (file: File) => void } = {}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const workspace = useActiveWorkspaceOwnerId();
  const { user } = useAuth();
  const readAccountVoices = useServerFn(listElevenLabsAccountVoices);
  const deleteClone = useServerFn(deleteOwnVoiceClone);
  const [voice, setVoice] = useState<string>('');
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const previewCache = useRef(new Map<string, string>());
  const previewRequest = useRef(0);
  const [uploadName, setUploadName] = useState('');
  const [recording, setRecording] = useState(false);
  const [recordedReady, setRecordedReady] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [addVoiceOpen, setAddVoiceOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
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
  const ownClone = useQuery({
    queryKey: ['own-upload-voice-clone', user?.id], enabled: !!user, staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('cloned_voices').select('id,name,voice_id,source').eq('user_id', user!.id).eq('source', 'upload').limit(1);
      if (error) throw error;
      return (data?.[0] as VoiceRow | undefined) ?? null;
    },
  });
  const accountVoices = useQuery({
    queryKey: ['elevenlabs-account-voices', workspace], enabled: !!workspace, staleTime: 300_000, retry: false,
    queryFn: () => readAccountVoices({ data: { workspace: workspace ?? '' } }),
  });
  const customClone = ownClone.data ?? savedVoices.data?.find(row => row.source === 'upload') ?? null;
  const dynamicVoices = [...(accountVoices.data ?? [])].sort((a, b) => voicePriority(a.name) - voicePriority(b.name) || a.name.localeCompare(b.name, 'he'));
  const shownDynamic = dynamicVoices.filter(row => !IVR_DEFAULT_VOICES.some(defaultVoice => defaultVoice.voice_id === row.id));
  const featured = shownDynamic.filter(row => voicePriority(row.name) < 2);
  const otherDynamic = shownDynamic.filter(row => voicePriority(row.name) >= 2);
  const cloneId = customClone?.voice_id ?? null;
  const shownSaved = (savedVoices.data ?? []).filter(row => row.id !== customClone?.id && row.voice_id && !IVR_DEFAULT_VOICES.some(defaultVoice => defaultVoice.voice_id === row.voice_id) && !dynamicVoices.some(dynamic => dynamic.id === row.voice_id));

  useEffect(() => () => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    if (recordedUrlRef.current) URL.revokeObjectURL(recordedUrlRef.current);
    audioRef.current?.pause();
    for (const url of previewCache.current.values()) URL.revokeObjectURL(url);
  }, []);

  async function preview(voiceId: string, directUrl?: string | null) {
    const request = ++previewRequest.current;
    audioRef.current?.pause();
    if (previewing === voiceId) { setPreviewing(null); return; }
    setPreviewing(null); setLoadingPreview(voiceId);
    try {
      let url = directUrl || previewCache.current.get(voiceId) || null;
      if (!url) {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error('נדרשת התחברות');
        const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ivr-broadcast`, { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}`, apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ source: 'tts', text: SAMPLE_TEXT, voice_id: voiceId, generate_only: true, preview_only: true }) });
        if (!response.ok || !response.headers.get('content-type')?.startsWith('audio/')) throw new Error('preview_failed');
        url = URL.createObjectURL(await response.blob());
        previewCache.current.set(voiceId, url);
      }
      if (request !== previewRequest.current) return;
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => { if (audioRef.current === audio) setPreviewing(null); };
      audio.onerror = () => { if (audioRef.current === audio) { setPreviewing(null); toast.error('השמעת הדוגמה נכשלה'); } };
      await audio.play();
      setPreviewing(voiceId);
    } catch { if (request === previewRequest.current) toast.error('השמעת הדוגמה נכשלה'); }
    finally { if (request === previewRequest.current) setLoadingPreview(null); }
  }
  const option = (id: string, voiceId: string, label: string, directUrl?: string | null) => <SelectItem key={id} value={voiceId} className="pe-10 [&>span:nth-of-type(2)]:min-w-0 [&>span:nth-of-type(2)]:flex-1 [&>span:nth-of-type(2)]:overflow-hidden">
    <span className="block truncate text-right">{label}</span>
    <button type="button" aria-label={`השמעת דוגמה: ${label}`} className="absolute left-2 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted" onPointerDown={event => { event.preventDefault(); event.stopPropagation(); }} onPointerUp={event => { event.preventDefault(); event.stopPropagation(); }} onClick={event => { event.preventDefault(); event.stopPropagation(); void preview(voiceId, directUrl); }}>
      {loadingPreview === voiceId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : previewing === voiceId ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
    </button>
  </SelectItem>;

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
        setPreviewUrl(recordedUrlRef.current);
        onAudio?.(new File([blob], `recording-${Date.now()}.webm`, { type: blob.type }));
        toast.success('ההקלטה מוכנה');
      };
      recorderRef.current = recorder;
      recorder.start(); setSeconds(0); setRecordedReady(false); setRecording(true);
    } catch { toast.error('לא ניתן לגשת למיקרופון'); }
  }

  async function removeClone() {
    if (!customClone) return;
    setDeleting(true);
    try {
      await deleteClone({ data: { id: customClone.id } });
      if (voice === customClone.voice_id) setVoice('');
      setDeleteOpen(false);
      await Promise.all([ownClone.refetch(), savedVoices.refetch(), accountVoices.refetch()]);
      toast.success('שיבוט הקול נמחק. אפשר להקליט שיבוט חדש');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'מחיקת שיבוט הקול נכשלה'); }
    finally { setDeleting(false); }
  }

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => setSeconds(value => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  return <>
    <div className="flex min-w-0 flex-nowrap items-center gap-2" dir="rtl" aria-label="אפשרויות IVR">
      <Select value={voice} onValueChange={value => { if (value === '__add_voice') { setAddVoiceOpen(true); return; } setVoice(value); }}>
        <SelectTrigger className="h-10 min-w-0 flex-1 text-[17px] font-bold" aria-label="בחירת קול להקלטה"><SelectValue placeholder="בחירת קול להקלטה" /></SelectTrigger>
        <SelectContent dir="rtl" align="start" collisionPadding={8} className="w-[min(24rem,calc(100vw-1rem))] max-w-[calc(100vw-1rem)] [&_[data-radix-select-viewport]]:h-auto [&_[data-radix-select-viewport]]:max-h-80 [&_[data-radix-select-viewport]]:overflow-y-auto">
          {IVR_DEFAULT_VOICES.map(row => option(row.voice_id, row.voice_id, row.label, dynamicVoices.find(dynamic => dynamic.id === row.voice_id)?.previewUrl))}
          {customClone && cloneId && !IVR_DEFAULT_VOICES.some(row => row.voice_id === cloneId) && option(customClone.id, cloneId, `${customClone.name} · הקול שלי`, dynamicVoices.find(row => row.id === cloneId)?.previewUrl)}
          {featured.map(row => option(row.id, row.id, row.name, row.previewUrl))}
          {otherDynamic.filter(row => row.id !== cloneId).map(row => option(row.id, row.id, row.name, row.previewUrl))}
          {shownSaved.filter(row => row.voice_id !== cloneId).map(row => option(row.id, row.voice_id, row.name))}
          {canCreatePersonalVoiceClone(customClone) && <SelectItem value="__add_voice"><span className="inline-flex items-center gap-1"><Plus className="h-4 w-4" />שיבוט קול אישי בהקלטת {PERSONAL_VOICE_CLONE_SECONDS} שניות</span></SelectItem>}
        </SelectContent>
      </Select>
      <input ref={fileRef} type="file" accept="audio/*" className="sr-only" onChange={event => { const file = event.target.files?.[0]; if (file) { setUploadName(file.name); setPreviewUrl(URL.createObjectURL(file)); onAudio?.(file); toast.success('קובץ האודיו מוכן'); } event.target.value = ''; }} />
      <Button type="button" variant="outline" size="icon" className="wa-rita-action h-10 w-10 shrink-0" data-active={!!uploadName} aria-pressed={!!uploadName} aria-label="העלאת קובץ אודיו" title={uploadName || 'העלאת קובץ אודיו'} onClick={() => fileRef.current?.click()}><Upload className="h-5 w-5" /></Button>
      <Button type="button" variant="outline" size="icon" className="wa-rita-action h-10 w-10 shrink-0" data-active={recording || recordedReady} aria-pressed={recording} aria-label={recording ? 'עצירת הקלטה' : 'הקלטת אודיו'} title={recording ? `מקליט ${seconds} שניות` : 'הקלטת אודיו'} onClick={() => void toggleRecording()}>{recording ? <Square className="h-4 w-4" /> : <Mic className="h-5 w-5" />}</Button>
    </div>
    {customClone && <div className="flex justify-start"><Button type="button" variant="ghost" size="sm" className="h-8 gap-2 text-xs text-muted-foreground" onClick={() => setDeleteOpen(true)}><Trash2 className="h-3.5 w-3.5" />מחיקת השיבוט הקיים לפני יצירת חדש</Button></div>}
    {previewUrl && <audio controls src={previewUrl} className="h-10 w-full" aria-label="האזנה להקלטה לפני שליחה" />}
    {accountVoices.isError && <p className="text-xs text-muted-foreground">ספריית החשבון אינה זמינה כרגע; הקולות השמורים עדיין ניתנים לבחירה.</p>}
    <AddVoiceDialog open={addVoiceOpen} onClose={() => setAddVoiceOpen(false)} onAdded={row => { setVoice(row.voice_id); setAddVoiceOpen(false); void ownClone.refetch(); void savedVoices.refetch(); void accountVoices.refetch(); }} cloneOnly recordingLimitSeconds={PERSONAL_VOICE_CLONE_SECONDS} />
    <AlertDialog open={deleteOpen} onOpenChange={open => { if (!deleting) setDeleteOpen(open); }}>
      <AlertDialogContent dir="rtl"><AlertDialogHeader><AlertDialogTitle>למחוק את שיבוט הקול הקיים?</AlertDialogTitle><AlertDialogDescription>הקול יימחק מ-ElevenLabs ומהחשבון. רק לאחר המחיקה יהיה אפשר ליצור שיבוט חדש.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter className="flex-row justify-between gap-2"><AlertDialogCancel className="mt-0">ביטול</AlertDialogCancel><AlertDialogAction disabled={deleting} onClick={event => { event.preventDefault(); void removeClone(); }}>{deleting ? 'מוחק…' : 'מחיקה'}</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
    </AlertDialog>
  </>;
}

import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, Copy, Loader2, Mic, Pause, Play, Plus, Square, Tags, Trash2, Upload, Wand2 } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { audibleAudio } from '@/lib/audiblePlayback';
import { personalizationTagsFor } from '@/lib/waTemplateCatalog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AddVoiceDialog } from '@/components/voice/AddVoiceDialog';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { IVR_DEFAULT_VOICES, RITA_DEFAULT_VOICE_ID } from '../../../supabase/functions/_shared/ivrVoices';
import { deleteOwnVoiceClone, listElevenLabsAccountVoices } from '@/lib/elevenLabsVoices.functions';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { canCreatePersonalVoiceClone, PERSONAL_VOICE_CLONE_SECONDS } from '@/lib/voiceClonePolicy';
import { loadSavedRecordings, saveRecording, deleteSavedRecording } from '@/lib/savedRecordings';
import { synthesize, SAMPLE_TEXT } from '@/lib/voiceSample';
import ritaAvatar from '@/assets/rita-avatar.jpg';
import sarahAvatar from '@/assets/voices/sarah.jpg';
import danitAvatar from '@/assets/voices/danit.jpg';
import luluAvatar from '@/assets/voices/lulu.jpg';
import itamarAvatar from '@/assets/voices/itamar.jpg';
import nimrodAvatar from '@/assets/voices/nimrod.jpg';
import gadAvatar from '@/assets/voices/gad.jpg';
const CURATED_AVATARS: Record<string, string> = { sarah: sarahAvatar, danit: danitAvatar, lulu: luluAvatar, itamar: itamarAvatar, nimrod: nimrodAvatar, gad: gadAvatar };
/** Cloned voices show a round clone icon instead of a portrait. */
const CLONE_AVATAR = 'clone';
function VoiceAvatar({ avatar, size = 'h-6 w-6' }: { avatar?: string | undefined; size?: string }) {
  if (avatar === CLONE_AVATAR) return <span className={`${size} inline-flex shrink-0 items-center justify-center rounded-full bg-muted text-foreground`} aria-hidden><Copy className="h-3.5 w-3.5" /></span>;
  return avatar ? <img src={avatar} alt="" className={`${size} shrink-0 rounded-full object-cover`} /> : <span className={`${size} shrink-0`} aria-hidden />;
}

type VoiceRow = { id: string; name: string; voice_id: string; source: string | null };
type Generated = { id: string; label: string; url: string; file: File; createdAt?: number; durationSeconds?: number };

/** Recipients ("למי שולחים?") open only once a voice has text to speak or a saved recording is chosen. */
export function ivrReadyFor(mode: 'voice' | 'record' | 'clone', voice: string, script: string, chosen: string | null) {
  if (mode === 'clone') return false;
  return (mode === 'voice' && !!voice && !!script.trim()) || !!chosen;
}

/** Recorded-message tools: one voice menu (Rita, personal clone, self-recording, upload, curated and workspace voices), text-to-recording and a saved list. */
export function CompactIvrStrip({ onAudio, hideScript = false, scriptValue, validationAttempt = 0 }: { onAudio?: (file: File) => void; hideScript?: boolean; scriptValue?: string; validationAttempt?: number } = {}) {
  const workspace = useActiveWorkspaceOwnerId();
  const { user } = useAuth();
  const readAccountVoices = useServerFn(listElevenLabsAccountVoices);
  const deleteClone = useServerFn(deleteOwnVoiceClone);
  const [voice, setVoice] = useState<string>('');
  const [mode, setMode] = useState<'voice' | 'record' | 'clone'>('voice');
  const [script, setScript] = useState('');
  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated] = useState<Generated[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const previewCache = useRef(new Map<string, string>());
  const previewRequest = useRef(0);
  const [recording, setRecording] = useState(false);
  const [latest, setLatest] = useState<string | null>(null);
  const scriptRef = useRef<HTMLTextAreaElement>(null);
  const [seconds, setSeconds] = useState(0);
  const [playing, setPlaying] = useState<string | null>(null);
  const [playback, setPlayback] = useState({ elapsed: 0, total: 0 });
  const [addVoiceOpen, setAddVoiceOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const urls = useRef<string[]>([]);
  const track = (url: string) => { urls.current.push(url); return url; };

  const savedVoices = useQuery({
    queryKey: ['compact-ivr-voices', workspace], enabled: !!workspace, staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('cloned_voices').select('id,name,voice_id,source').eq('workspace_owner_id', workspace ?? '').order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      return (data ?? []) as VoiceRow[];
    },
  });
  const ownClone = useQuery({
    queryKey: ['own-upload-voice-clone', user?.id, workspace], enabled: !!user, staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('cloned_voices').select('id,name,voice_id,source').eq('user_id', user?.id ?? '').eq('source', 'upload').eq('workspace_owner_id', workspace ?? '').limit(1);
      if (error) throw error;
      return (data?.[0] as VoiceRow | undefined) ?? null;
    },
  });
  const accountVoices = useQuery({
    queryKey: ['elevenlabs-account-voices', workspace], enabled: !!workspace, staleTime: 300_000, retry: false,
    queryFn: () => readAccountVoices({ data: { workspace: workspace ?? '' } }),
  });
  const library = accountVoices.data ?? [];
  const customClone = ownClone.data ?? null;
  // Workspace voices (e.g. a broker's own recorded voice) come only from this workspace's saved rows.
  const workspaceVoices = (savedVoices.data ?? []).filter(row => row.voice_id && row.id !== customClone?.id && row.voice_id !== RITA_DEFAULT_VOICE_ID);
  const exclude = new Set<string>([RITA_DEFAULT_VOICE_ID, ...(customClone ? [customClone.voice_id] : []), ...workspaceVoices.map(row => row.voice_id)]);
  // Fixed curated list: three female then three male voices, Hebrew names only; never depends on provider gender labels.
  const curated = (['female', 'male'] as const).flatMap(gender => IVR_DEFAULT_VOICES.filter(row => row.voice_id !== RITA_DEFAULT_VOICE_ID && row.gender === gender && !exclude.has(row.voice_id)))
    .map(row => ({ id: row.voice_id, label: row.label as string, avatar: CURATED_AVATARS[row.id], previewUrl: library.find(item => item.id === row.voice_id)?.previewUrl ?? null }));

  useEffect(() => () => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    audioRef.current?.pause();
    for (const url of [...urls.current, ...previewCache.current.values()]) URL.revokeObjectURL(url);
  }, []);
  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => setSeconds(value => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  async function preview(voiceId: string, _directUrl?: string | null) {
    const request = ++previewRequest.current;
    audioRef.current?.pause();
    if (previewing === voiceId) { setPreviewing(null); return; }
    setPlaying(null); setPreviewing(null); setLoadingPreview(voiceId);
    try {
      let url = previewCache.current.get(voiceId) || null;
      if (!url) { url = URL.createObjectURL(await synthesize(SAMPLE_TEXT, voiceId, true)); previewCache.current.set(voiceId, url); }
      if (request !== previewRequest.current) return;
      const audio = audibleAudio(url);
      audioRef.current = audio;
      audio.onended = () => { if (audioRef.current === audio) setPreviewing(null); };
      await audio.play();
      setPreviewing(voiceId);
    } catch { if (request === previewRequest.current) toast.error('השמעת הדוגמה נכשלה'); }
    finally { if (request === previewRequest.current) setLoadingPreview(null); }
  }

  const item = (key: string, voiceId: string, label: string, directUrl?: string | null, avatar?: string) => <SelectPrimitive.Item key={key} value={voiceId} className="relative flex w-full cursor-default select-none items-center gap-2 rounded-sm py-1.5 pe-16 ps-2 text-[17px] outline-hidden focus:bg-accent focus:text-accent-foreground">
    <span className="absolute end-2 flex h-3.5 w-3.5 items-center justify-center"><SelectPrimitive.ItemIndicator><Check className="h-4 w-4" /></SelectPrimitive.ItemIndicator></span>
    <SelectPrimitive.ItemText><span className="inline-flex min-w-0 items-center gap-2"><VoiceAvatar avatar={avatar} /><span className="truncate">{label}</span></span></SelectPrimitive.ItemText>
    <button type="button" aria-label={`השמעת דוגמה: ${label}`} className="absolute left-6 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted" onPointerDown={event => { event.preventDefault(); event.stopPropagation(); }} onPointerUp={event => { event.preventDefault(); event.stopPropagation(); }} onClick={event => { event.preventDefault(); event.stopPropagation(); void preview(voiceId, directUrl); }}>
      {loadingPreview === voiceId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : previewing === voiceId ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
    </button>
  </SelectPrimitive.Item>;

  const storeKey = user?.id && workspace ? `${user.id}:${workspace}` : null;
  useEffect(() => {
    setGenerated([]); setChosen(null); setPlaying(null); audioRef.current?.pause();
    if (!storeKey) return;
    let live = true;
    void loadSavedRecordings(storeKey).then(rows => { if (live) setGenerated(rows.map(row => ({ ...row, url: track(URL.createObjectURL(row.file)) }))); }).catch(() => undefined);
    return () => { live = false; };
  }, [storeKey]);

  function addRecording(file: File, label: string, durationSeconds?: number) {
    const row = { id: crypto.randomUUID(), label, createdAt: Date.now(), ...(durationSeconds === undefined ? {} : { durationSeconds }), url: track(URL.createObjectURL(file)), file };
    setGenerated(rows => [row, ...rows].slice(0, 20));
    if (storeKey) void saveRecording(storeKey, { id: row.id, label, file, createdAt: row.createdAt, ...(durationSeconds === undefined ? {} : { durationSeconds }) }).catch(() => toast.error('שמירת ההקלטה ברשימה נכשלה'));
    setChosen(row.id); setLatest(row.id);
    onAudio?.(file);
  }

  function insertTag(tag: string) {
    const el = scriptRef.current;
    const start = el?.selectionStart ?? script.length; const end = el?.selectionEnd ?? script.length;
    setScript(value => `${value.slice(0, start)}${tag}${value.slice(end)}`.slice(0, 1000));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(start + tag.length, start + tag.length); });
  }

  const spokenScript = scriptValue ?? script;
  const ivrReady = ivrReadyFor(mode, voice, spokenScript, chosen);
  useEffect(() => { window.dispatchEvent(new CustomEvent<boolean>('toraff:wa-ivr-ready', { detail: ivrReady })); }, [ivrReady]);
  useEffect(() => () => { window.dispatchEvent(new CustomEvent<boolean>('toraff:wa-ivr-ready', { detail: false })); }, []);
  async function generate() {
    if (!voice || !spokenScript.trim()) return;
    setGenerating(true);
    try {
      const blob = await synthesize(spokenScript.trim(), voice);
      addRecording(new File([blob], `rita-${Date.now()}.mp3`, { type: blob.type || 'audio/mpeg' }), spokenScript.trim().slice(0, 40));
      toast.success('ההקלטה נוצרה ונוספה לרשימה');
    } catch { toast.error('יצירת ההקלטה נכשלה'); }
    finally { setGenerating(false); }
  }

  async function toggleRecording() {
    if (recording) { recorderRef.current?.stop(); setRecording(false); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const startedAt = performance.now();
      chunksRef.current = [];
      recorder.ondataavailable = event => { if (event.data.size) chunksRef.current.push(event.data); };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        stream.getTracks().forEach(t => t.stop());
        const file = new File([blob], `recording-${Date.now()}.webm`, { type: blob.type });
        addRecording(file, 'הקלטה שלי', Math.floor((performance.now() - startedAt) / 1000));
      };
      recorderRef.current = recorder;
      recorder.start(); setSeconds(0); setRecording(true);
    } catch { toast.error('לא ניתן לגשת למיקרופון'); }
  }

  function exitRecordMode() {
    if (recording) { recorderRef.current?.stop(); setRecording(false); }
    setMode('voice');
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

  function playRecording(row: Generated) {
    audioRef.current?.pause(); setPreviewing(null); ++previewRequest.current; setLoadingPreview(null);
    if (playing === row.id) { setPlaying(null); return; }
    const audio = audibleAudio(row.url);
    audioRef.current = audio;
    setPlayback({ elapsed: 0, total: 0 });
    const update = () => { if (audioRef.current === audio) setPlayback({ elapsed: Math.floor(audio.currentTime), total: Number.isFinite(audio.duration) ? Math.floor(audio.duration) : row.durationSeconds ?? 0 }); };
    audio.onloadedmetadata = update; audio.ontimeupdate = update;
    audio.onended = () => { if (audioRef.current === audio) setPlaying(null); };
    setPlaying(row.id);
    void audio.play().catch(() => { setPlaying(null); toast.error('ההשמעה נכשלה'); });
  }
  const voiceAvatar = voice === RITA_DEFAULT_VOICE_ID ? ritaAvatar : curated.find(row => row.id === voice)?.avatar ?? (voice ? CLONE_AVATAR : undefined);
  const voiceName = voice === RITA_DEFAULT_VOICE_ID ? 'ריטה' : curated.find(row => row.id === voice)?.label ?? workspaceVoices.find(row => row.voice_id === voice)?.name ?? customClone?.name ?? 'הקול שבחרת';
  const ritaPreview = library.find(row => row.id === RITA_DEFAULT_VOICE_ID)?.previewUrl;

  return <div className="space-y-2" dir="rtl">
    <input ref={fileRef} type="file" accept="audio/*" className="sr-only" onChange={event => { const file = event.target.files?.[0]; if (file) { addRecording(file, file.name); toast.success('קובץ האודיו נוסף'); } event.target.value = ''; }} />
    <Select value={mode === 'clone' ? '__add_voice' : mode === 'record' ? '__record' : voice} onValueChange={value => {
      if (value === '__add_voice') { exitRecordMode(); audioRef.current?.pause(); setPreviewing(null); setChosen(null); setVoice(''); setMode('clone'); setAddVoiceOpen(true); return; }
      setAddVoiceOpen(false);
      if (value === '__record') { setMode('record'); setVoice(''); return; }
      if (value === '__upload') { fileRef.current?.click(); return; }
      // Choosing a voice always clears a history recording, so only one audio source is active.
      exitRecordMode(); setChosen(null); setVoice(value);
    }}>
      <SelectTrigger className={`h-11 w-full min-w-0 text-[17px] font-bold ${validationAttempt && !voice && !generated.length ? 'border-destructive/50' : ''}`} aria-label="בחירת קול להקלטה"><SelectValue placeholder="בחירת קול להקלטה" /></SelectTrigger>
      <SelectContent dir="rtl" align="start" collisionPadding={8} className="w-[min(24rem,calc(100vw-1rem))] max-w-[calc(100vw-1rem)] [&_[data-radix-select-viewport]]:h-auto [&_[data-radix-select-viewport]]:max-h-80 [&_[data-radix-select-viewport]]:overflow-y-auto">
        {customClone ? item(customClone.id, customClone.voice_id, `${customClone.name} · הקול שלי`, library.find(row => row.id === customClone.voice_id)?.previewUrl, CLONE_AVATAR)
          : canCreatePersonalVoiceClone(customClone) && <SelectItem value="__add_voice" className="text-[17px]"><span className="inline-flex items-center gap-2"><span className="inline-flex h-6 w-6 shrink-0 items-center justify-center"><Plus className="h-4 w-4" /></span>שיבוט קול אישי</span></SelectItem>}
        <SelectItem value="__record" className="text-[17px]"><span className="inline-flex items-center gap-2"><span className="inline-flex h-6 w-6 shrink-0 items-center justify-center"><Mic className="h-4 w-4" /></span>הקלטה שלי</span></SelectItem>
        <SelectItem value="__upload" className="text-[17px]"><span className="inline-flex items-center gap-2"><span className="inline-flex h-6 w-6 shrink-0 items-center justify-center"><Upload className="h-4 w-4" /></span>העלאת הקלטה מקובץ</span></SelectItem>
        <SelectSeparator />
        {item('rita', RITA_DEFAULT_VOICE_ID, 'ריטה', ritaPreview, ritaAvatar)}
        {curated.map(row => item(row.id, row.id, row.label, row.previewUrl, row.avatar))}
        {workspaceVoices.map(row => item(row.id, row.voice_id, row.name, library.find(lib => lib.id === row.voice_id)?.previewUrl, CLONE_AVATAR))}
      </SelectContent>
    </Select>
    {mode === 'record' && <div className="flex justify-center pt-3" aria-label="הקלטה שלי">
      <Button type="button" variant="outline" className="h-11 gap-2 px-6" aria-pressed={recording} onClick={() => void toggleRecording()}>{recording ? <><Square className="h-4 w-4 text-destructive" />סיום הקלטה · {seconds} שנ׳</> : <><span className="h-3 w-3 rounded-full bg-destructive" aria-hidden />התחלת הקלטה</>}</Button>
    </div>}

    {!hideScript && mode === 'voice' && voice && <div className="relative">
      <Textarea ref={scriptRef} dir="rtl" rows={3} value={script} onChange={event => setScript(event.target.value)} placeholder={`הקלד טקסט לתמלול הודעה קולית בקול של ${voiceName}… הטקסט שתכתוב כאן יהפוך להקלטה מדוברת. למשל: שלום, מצאתי נכס שיכול להתאים לך. מתי נוח לך להגיע לביקור?`} maxLength={1000} className="pb-12 wa-message-content placeholder:text-muted-foreground/70" aria-label="טקסט להקלטה" />
      <Popover><PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" className="wa-tags-trigger wa-bare-icon absolute bottom-2 right-12 h-8 w-8 rounded-none !border-0 !bg-transparent !bg-none !shadow-none focus-visible:!ring-0 focus-visible:!ring-offset-0 focus-visible:text-primary hover:!bg-transparent data-[state=open]:!bg-transparent" aria-label="תגיות חכמות" title="תגיות חכמות"><Tags className="h-5 w-5" /></Button></PopoverTrigger>
        <PopoverContent dir="rtl" align="start" className="w-48 p-1">{personalizationTagsFor('broker').map(tag => <button key={tag} type="button" className="block w-full rounded-sm px-2 py-1.5 text-right text-sm hover:bg-muted" onClick={() => insertTag(tag)}>{tag}</button>)}</PopoverContent></Popover>
      <Button type="button" variant="success" size="sm" data-primary-action={script.trim() ? "true" : "false"} className={`wa-recording-create absolute bottom-2 left-2 h-9 gap-1.5 border-0 px-2 ${script.trim() ? '!bg-success !bg-none !text-success-foreground hover:!bg-success/90' : '!bg-muted !bg-none !text-muted-foreground disabled:opacity-100 [&_img]:grayscale [&_img]:opacity-50'}`} disabled={generating || !script.trim()} onClick={() => void generate()}>{generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <VoiceAvatar avatar={voiceAvatar} />}יצירת הקלטה בקול של {voiceName}</Button>
    </div>}

    {hideScript && voice && mode === 'voice' && <Button type="button" variant="success" size="sm" data-primary-action={spokenScript.trim() ? 'true' : 'false'} className={spokenScript.trim() ? '!bg-success !bg-none !text-success-foreground' : '!bg-muted !bg-none !text-muted-foreground disabled:opacity-100 [&_img]:grayscale [&_img]:opacity-50'} disabled={generating || !spokenScript.trim()} onClick={() => void generate()}><VoiceAvatar avatar={voiceAvatar} />יצירת הקלטה בקול של {voiceName}</Button>}
    {generated.length > 0 && <ul className="space-y-1 rounded-xl border border-border p-2" aria-label="הקלטות שנוצרו">
      {generated.map((row, index) => <li key={row.id} className={`min-h-16 rounded-lg border px-3 py-3 ${chosen === row.id ? 'border-success bg-success/10' : index === 0 && row.id === latest ? 'border-primary bg-primary/5' : 'border-transparent'}`}><div className="flex min-w-0 flex-wrap items-center gap-2">
        <button type="button" className="flex min-h-10 min-w-0 flex-1 flex-wrap items-center gap-2 text-right text-sm" aria-pressed={chosen === row.id} onClick={() => { if (chosen === row.id) { setChosen(null); return; } setChosen(row.id); setVoice(''); onAudio?.(row.file); }}>
          <span className={`h-3 w-3 shrink-0 rounded-full border ${chosen === row.id ? 'border-success bg-success' : 'border-muted-foreground/50'}`} aria-hidden />
          <span className="min-w-0 flex-1 break-words whitespace-normal leading-relaxed">{row.label}</span>{row.createdAt && <time className="shrink-0 text-[11px] text-muted-foreground" dateTime={new Date(row.createdAt).toISOString()}>{new Date(row.createdAt).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</time>}
        </button>
        <span dir="ltr" className="shrink-0 text-xs tabular-nums" aria-live="off">{playing === row.id ? `${playback.elapsed}/${playback.total}` : null}</span><Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label={`השמעה: ${row.label}`} aria-pressed={playing === row.id} onClick={() => playRecording(row)}>{playing === row.id ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</Button>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground" aria-label={`מחיקה: ${row.label}`} onClick={() => { if (playing === row.id) { audioRef.current?.pause(); setPlaying(null); } setGenerated(rows => rows.filter(item => item.id !== row.id)); if (storeKey) void deleteSavedRecording(storeKey, row.id); if (chosen === row.id) setChosen(null); }}><Trash2 className="h-4 w-4" /></Button>
      </div></li>)}
    </ul>}

    {customClone && mode === 'voice' && <div className="flex justify-start"><Button type="button" variant="ghost" size="sm" className="h-8 gap-2 text-xs text-muted-foreground" onClick={() => setDeleteOpen(true)}><Trash2 className="h-3.5 w-3.5" />מחיקת השיבוט הקיים לפני יצירת חדש</Button></div>}
    {accountVoices.isError && <p className="text-xs text-muted-foreground">ספריית הקולות אינה זמינה כרגע; ריטה והקולות השמורים עדיין ניתנים לבחירה.</p>}
    <AddVoiceDialog inline open={addVoiceOpen} onClose={() => { setAddVoiceOpen(false); setMode('voice'); }} onAdded={row => { setMode('voice'); setVoice(row.voice_id); setAddVoiceOpen(false); void ownClone.refetch(); void savedVoices.refetch(); void accountVoices.refetch(); }} cloneOnly recordingLimitSeconds={PERSONAL_VOICE_CLONE_SECONDS} />
    <AlertDialog open={deleteOpen} onOpenChange={open => { if (!deleting) setDeleteOpen(open); }}>
      <AlertDialogContent dir="rtl"><AlertDialogHeader><AlertDialogTitle>למחוק את שיבוט הקול הקיים?</AlertDialogTitle><AlertDialogDescription>הקול יימחק מהחשבון. רק לאחר המחיקה יהיה אפשר ליצור שיבוט חדש.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter className="flex-row justify-between gap-2"><AlertDialogCancel className="mt-0">ביטול</AlertDialogCancel><AlertDialogAction disabled={deleting} onClick={event => { event.preventDefault(); void removeClone(); }}>{deleting ? 'מוחק…' : 'מחיקה'}</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
    </AlertDialog>
  </div>;
}

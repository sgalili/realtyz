import { useCampaignFollowup } from '@/hooks/useCampaignFollowup';
import ritaAvatar from '@/assets/rita-avatar.jpg';
import sarahAvatar from '@/assets/voices/sarah.jpg';
import danitAvatar from '@/assets/voices/danit.jpg';
import luluAvatar from '@/assets/voices/lulu.jpg';
import itamarAvatar from '@/assets/voices/itamar.jpg';
import nimrodAvatar from '@/assets/voices/nimrod.jpg';
import gadAvatar from '@/assets/voices/gad.jpg';
/** The same voice photos as the recorded messages; a cloned voice shows a copy mark. */
const VOICE_AVATARS: Record<string, string> = { rita: ritaAvatar, sarah: sarahAvatar, danit: danitAvatar, lulu: luluAvatar, itamar: itamarAvatar, nimrod: nimrodAvatar, gad: gadAvatar };
import { CampaignFollowupControls } from './CampaignFollowupControls';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Phone, Loader2, Users, Play, Pause, Check, Copy, ChevronDown } from 'lucide-react';
import * as SelectPrimitive from '@radix-ui/react-select';
import { audibleAudio } from '@/lib/audiblePlayback';
import { synthesize, SAMPLE_TEXT } from '@/lib/voiceSample';
import { useAuth } from '@/hooks/useAuth';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useCampaignPricing } from '@/hooks/useCampaignPricing';
import { supabase } from '@/integrations/supabase/client';
import { aiCallCampaignEstimate, aiCallCampaignReady } from '@/lib/aiCallCampaign';
import { formatCampaignCredits } from '@/lib/campaignServicePricing';
import { IVR_DEFAULT_VOICES } from '../../../supabase/functions/_shared/ivrVoices';
import { Button } from '@/components/ui/button';
import { startRitaCall } from '@/lib/ritaVoice.functions';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { WaAudiencePanel } from '@/components/whatsapp/WaAudiencePanel';

type Target = { id: string; name: string; leadId: string; city: string | null };

export function AiCallCampaignPanel() {
  const { user } = useAuth();
  const workspace = useActiveWorkspaceOwnerId();
  const followup = useCampaignFollowup(workspace, 'ai-call-campaign', 'ai-call');
  const call = useServerFn(startRitaCall);
  const { data: prices = [] } = useCampaignPricing();
  const [voice, setVoice] = useState('');
  const [topic, setTopic] = useState('');
  const [points, setPoints] = useState('');
  const [goal, setGoal] = useState('');
  const [targets, setTargets] = useState<Target[]>([]);
  const [audienceOpen, setAudienceOpen] = useState(false);
  const [minutes, setMinutes] = useState(3);
  const [confirm, setConfirm] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [failure, setFailure] = useState('');
  const submitted = useRef(new Set<string>());
  const dispatching = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const voices = useQuery({
    queryKey: ['ai-call-campaign-voices', user?.id, workspace], enabled: !!user && !!workspace,
    queryFn: async () => {
      const { data, error } = await supabase.from('cloned_voices').select('id,name,voice_id').eq('workspace_owner_id', workspace ?? '').order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const [testing, setTesting] = useState(false);
  const [testNote, setTestNote] = useState<{ ok: boolean; text: string } | null>(null);
  const testReady = !!voice && !!topic.trim() && !!points.trim() && !!goal.trim();
  async function runTestCall() {
    if (!user || !testReady || testing) return;
    setTesting(true); setTestNote(null);
    try {
      const { data: profile } = await supabase.from('profiles').select('phone').eq('id', user.id).maybeSingle();
      if (!profile?.phone) { setTestNote({ ok: false, text: 'אין מספר טלפון בפרופיל. הוסיפו מספר בפרופיל כדי לקבל שיחת ניסיון.' }); return; }
      await call({ data: {
        phone_number: profile.phone, source: 'ai_call_campaign_test', record_call: false, voice_id: voice,
        ...(Number.isFinite(minutes) && minutes >= 1 ? { max_duration_seconds: Math.min(30, Math.round(minutes)) * 60 } : {}),
        instructions: `נושא השיחה: ${topic.trim()}\nנקודות מרכזיות: ${points.trim()}\nמטרת השיחה: ${goal.trim()}`,
      } });
      setTestNote({ ok: true, text: 'שיחת הניסיון יצאה לדרך. ריטה מתקשרת למספר שבפרופיל שלך.' });
    } catch {
      setTestNote({ ok: false, text: 'שיחת הניסיון לא יצאה. אל תנסו שוב מיד; ייתכן שהשיחה כבר בדרך.' });
    } finally { setTesting(false); }
  }
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const sampleCache = useRef(new Map<string, string>());
  const sampleRequest = useRef(0);
  const [playingVoice, setPlayingVoice] = useState<string | null>(null);
  const [loadingVoice, setLoadingVoice] = useState<string | null>(null);
  const [sampleError, setSampleError] = useState('');
  useEffect(() => () => { audioRef.current?.pause(); for (const url of sampleCache.current.values()) URL.revokeObjectURL(url); }, []);
  async function playSample(voiceId: string) {
    const request = ++sampleRequest.current;
    audioRef.current?.pause();
    setSampleError('');
    if (playingVoice === voiceId) { setPlayingVoice(null); setLoadingVoice(null); return; }
    setPlayingVoice(null); setLoadingVoice(voiceId);
    try {
      let url = sampleCache.current.get(voiceId);
      if (!url) { url = URL.createObjectURL(await synthesize(SAMPLE_TEXT, voiceId, true)); sampleCache.current.set(voiceId, url); }
      if (request !== sampleRequest.current) return;
      const audio = audibleAudio(url);
      audioRef.current = audio;
      audio.onended = () => { if (audioRef.current === audio) setPlayingVoice(null); };
      await audio.play();
      if (request === sampleRequest.current) setPlayingVoice(voiceId);
    } catch { if (request === sampleRequest.current) setSampleError('השמעת דוגמת הקול נכשלה. נסו שוב.'); }
    finally { if (request === sampleRequest.current) setLoadingVoice(null); }
  }
  const voiceItem = (key: string, voiceId: string, label: string, avatar?: string) => <SelectPrimitive.Item key={key} value={voiceId} className="relative flex w-full cursor-default select-none items-center rounded-sm py-2 pe-16 ps-8 text-base outline-hidden focus:bg-accent focus:text-accent-foreground">
    <span className="absolute start-2 flex h-4 w-4 items-center justify-center"><SelectPrimitive.ItemIndicator><Check className="h-4 w-4" /></SelectPrimitive.ItemIndicator></span>
    <SelectPrimitive.ItemText><span className="inline-flex min-w-0 items-center gap-2">{avatar ? <img src={avatar} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" /> : <span aria-hidden className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted"><Copy className="h-3.5 w-3.5" /></span>}<span className="truncate">{label}</span></span></SelectPrimitive.ItemText>
    <button type="button" aria-label={playingVoice === voiceId ? `עצירת דוגמה: ${label}` : `השמעת דוגמה: ${label}`} className={`absolute end-2 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full ${playingVoice === voiceId ? 'bg-primary text-primary-foreground' : 'text-primary hover:bg-muted'}`} onPointerDown={event => { event.preventDefault(); event.stopPropagation(); }} onPointerUp={event => { event.preventDefault(); event.stopPropagation(); }} onKeyDown={event => event.stopPropagation()} onClick={event => { event.preventDefault(); event.stopPropagation(); void playSample(voiceId); }}>
      {loadingVoice === voiceId ? <Loader2 className="h-4 w-4 animate-spin" /> : playingVoice === voiceId ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
    </button>
  </SelectPrimitive.Item>;
  const recipientsChosen = !!voice && targets.length > 0;
  const remaining = targets.filter(target => !submitted.current.has(target.leadId));
  const estimate = aiCallCampaignEstimate(prices, remaining.length, minutes);
  const ready = !!workspace && !!estimate.price && aiCallCampaignReady(voice, topic, points, goal, remaining.length, minutes);

  async function dispatch() {
    if (!ready || !consent || dispatching.current || !workspace) return;
    dispatching.current = true;
    setBusy(true); setConfirm(false); setFailure(''); setResult('');
    let accepted = 0;
    try {
      await followup.persist();
      for (const target of remaining) {
        if (!mounted.current) break;
        // An uncertain request is never retried automatically or reselected in this launch.
        submitted.current.add(target.leadId);
        const response = await call({ data: {
          lead_id: target.leadId, workspace_owner_id: workspace,
          voice_id: voice, call_role: 'property_lead', source: 'ai_call_campaign',
          max_duration_seconds: minutes * 60,
          instructions: `נושא השיחה: ${topic.trim()}\nנקודות מרכזיות: ${points.trim()}\nמטרת השיחה: ${goal.trim()}`,
        } });
        if (!response.success) throw new Error('השיחה לא אושרה');
        accepted++;
        setResult(`אושרו לשיגור ${accepted} מתוך ${remaining.length} שיחות`);
      }
    } catch {
      setFailure('השיגור נעצר. בדקו את היסטוריית השיחות לפני ניסיון נוסף.');
    } finally {
      setResult(`אושרו לשיגור ${accepted} מתוך ${remaining.length} שיחות`);
      setBusy(false); dispatching.current = false; setConsent(false);
    }
  }

  return <section dir="rtl" className="mx-auto w-full max-w-3xl space-y-6 pb-8">
    <fieldset disabled={busy} className="min-w-0 space-y-6 disabled:opacity-70">
      <div className="space-y-2">
        <Select dir="rtl" value={voice} onValueChange={setVoice}>
          <SelectTrigger id="ai-call-voice" aria-label="בחירת קול לשיחה" className="h-12 w-full text-base font-bold"><SelectValue placeholder="בחירת קול AI או קול משובט" /></SelectTrigger>
          <SelectContent dir="rtl">
            {IVR_DEFAULT_VOICES.map(item => voiceItem(item.voice_id, item.voice_id, item.label, VOICE_AVATARS[item.id]))}
            {(voices.data ?? []).filter(item => !IVR_DEFAULT_VOICES.some(preset => preset.voice_id === item.voice_id)).map(item => voiceItem(item.id, item.voice_id, `${item.name} · קול משובט`))}
          </SelectContent>
        </Select>
        {loadingVoice && <p role="status" className="text-sm text-muted-foreground">מכין דוגמת קול…</p>}
        {playingVoice && !loadingVoice && <p role="status" className="text-sm text-primary">מתנגנת דוגמת קול</p>}
        {sampleError && <p role="alert" className="text-sm text-destructive">{sampleError}</p>}
        {voices.isError && <p role="alert" className="text-sm text-destructive">לא ניתן לטעון קולות משובטים. <Button variant="link" onClick={() => void voices.refetch()}>נסו שוב</Button></p>}
      </div>
      {voice && <div className="space-y-2">
        {/* Opens inline under the button so the list scrolls with the page and the search keeps its place when the keyboard opens. */}
        <Button type="button" variant="outline" aria-expanded={audienceOpen} onClick={() => setAudienceOpen(v => !v)} className="h-12 w-full justify-start gap-2 text-base font-bold"><Users className="h-5 w-5" />{targets.length ? `${targets.length} נמענים לשיחה` : 'למי מתקשרים?'}<ChevronDown className={`ms-auto h-5 w-5 transition-transform ${audienceOpen ? 'rotate-180' : ''}`} /></Button>
        {audienceOpen ? <div dir="rtl" className="rounded-xl border bg-card p-3"><WaAudiencePanel applyInline initialSelection={targets.flatMap(row => row.leadId ? [row.leadId] : [])} onApply={rows => { setTargets(rows); setAudienceOpen(false); setConsent(false); }} /></div> : null}
        {targets.length > 0 && <p className="text-sm text-muted-foreground break-words">{targets.map(target => target.name).join(', ')}</p>}
      </div>}
      {recipientsChosen && <div className="space-y-4 motion-safe:animate-in motion-safe:fade-in">
        <div className="space-y-2"><label htmlFor="ai-call-topic" className="text-base font-bold">נושא השיחה</label><Input id="ai-call-topic" maxLength={200} value={topic} onChange={event => setTopic(event.target.value)} placeholder="למשל: תיאום ביקור בנכס מתאים" className="h-12 text-base" /></div>
        <div className="space-y-2"><label htmlFor="ai-call-points" className="text-base font-bold">הנקודות המרכזיות</label><Textarea id="ai-call-points" maxLength={800} value={points} onChange={event => setPoints(event.target.value)} placeholder="מה חשוב לברר ולהציג בשיחה?" className="min-h-32 text-base" /></div>
        {!!(topic.trim() || points.trim()) && <CampaignFollowupControls value={followup.value} onChange={followup.change} />}
        <div className="space-y-2"><label htmlFor="ai-call-goal" className="text-base font-bold">מטרת השיחה</label><Input id="ai-call-goal" maxLength={300} value={goal} onChange={event => setGoal(event.target.value)} placeholder="למשל: לקבוע מועד לביקור" className="h-12 text-base" /></div>
      </div>}
      {recipientsChosen && <div className="space-y-2">
        <label htmlFor="ai-call-minutes" className="text-base font-bold">משך מרבי לכל שיחה בדקות</label>
        <Input id="ai-call-minutes" type="number" min={1} max={30} step={1} value={Number.isNaN(minutes) ? '' : minutes} onChange={event => setMinutes(event.target.valueAsNumber)} className="h-12 text-base" />
      </div>}
    </fieldset>
    {recipientsChosen && <div className="space-y-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-base"><span>{remaining.length} שיחות נבחרו</span><span className="font-bold">הערכה מרבית: {estimate.total !== null && Number.isFinite(estimate.total) ? formatCampaignCredits(estimate.total) : 'לא זמינה'}</span></div>
      <p className="text-sm text-muted-foreground">האומדן לפי הזמן המרבי שנבחר. לא נשלחת הודעה לפני השיחה.</p>
      <div className="flex flex-wrap justify-center gap-3">{testReady && <Button variant="outline" disabled={testing || busy} onClick={() => void runTestCall()} className="h-12 gap-2 text-base">{testing ? <Loader2 className="h-5 w-5 animate-spin" /> : <Phone className="h-5 w-5 text-red-600" />}שיחת ניסיון</Button>}<Button disabled={!ready || busy} onClick={() => { setConsent(false); setConfirm(true); }} className="h-12 gap-2 text-base">{busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Phone className="h-5 w-5" />}{busy ? 'משגר שיחות…' : 'שיגור שיחות'}</Button></div>
    </div>}
    {testNote && <p role={testNote.ok ? 'status' : 'alert'} className={`text-center text-base ${testNote.ok ? 'text-green-700' : 'text-destructive'}`}>{testNote.text}</p>}
    {result && <p role="status" className="text-center text-base">{result}</p>}
    {failure && <p role="alert" className="text-center text-destructive">{failure}</p>}
    <AlertDialog open={confirm} onOpenChange={setConfirm}><AlertDialogContent dir="rtl"><AlertDialogHeader><AlertDialogTitle>אישור שיגור שיחות AI</AlertDialogTitle><AlertDialogDescription>{remaining.length} שיחות, עד {minutes} דקות לשיחה. הערכה מרבית: {estimate.total !== null ? formatCampaignCredits(estimate.total) : 'לא זמינה'}.</AlertDialogDescription></AlertDialogHeader>
      
      <label className="flex items-start gap-3 text-base"><Checkbox checked={consent} onCheckedChange={checked => setConsent(checked === true)} />קיבלתי את הסכמת הנמענים לשיחת AI ואני מאשר את החיוג כעת.</label>
      <AlertDialogFooter className="flex-row justify-between"><AlertDialogCancel>ביטול</AlertDialogCancel><Button disabled={!consent || !ready || busy} onClick={() => void dispatch()}>אישור וחיוג</Button></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
  </section>;
}
import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, Film, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DEFAULT_TUTORIALS, TUTORIALS, applyTutorialOverrides, openTutorial, type Tutorial, type TutorialIcon, type TutorialOverrides, type TutorialSlide } from '@/lib/tutorials';
import type { Gendered } from '@/lib/explainerText';
import { useSaveSiteContent, useSiteContent } from '@/lib/siteContent';
import { DEFAULT_EDITABLE_WELCOME, WelcomeSlides, type EditableWelcomeSlide, type WelcomeSlidesContent } from '@/components/public/WelcomeSlides';
import { usePlatformMode } from '@/hooks/usePlatformMode';
import { BROKER_GUEST_SLIDES, SLIDE_COLORS } from '@/components/public/BrokerGuestHome';

const ICONS: TutorialIcon[] = ['guide', 'board', 'tasks', 'dashboard', 'campaigns', 'distribution', 'leads', 'users', 'properties', 'ads', 'commissions', 'inbox', 'groups', 'deal', 'affiliate', 'activity', 'developer', 'wallet', 'profile', 'owner', 'rewards', 'clients', 'signatures', 'invite', 'share', 'monitoring', 'auto', 'semi', 'alert', 'whatsapp', 'facebook'];
const MEDALLIONS = ['rotate', 'icon', 'pointing', 'avatar', 'client', 'day', 'groups', 'inquiries', 'intro', 'properties', 'signature'] as const;
const NO_VIDEO = 'none';

/** Every clip under /tutorials/ that the app knows about, with its poster. */
const VIDEOS = [
  { src: '/tutorials/dashboard.mp4', label: 'לוח בקרה' },
  { src: '/tutorials/client-card.mp4', label: 'כרטיס לקוח וסרגל הכלים' },
  { src: '/tutorials/tasks-calendar.mp4', label: 'מטלות ולוח שנה' },
  { src: '/tutorials/wallet.mp4', label: 'ארנק וטעינה' },
];
type VideoRequest = { id: string; video: string | null; tutorialId: string | null; note: string; requested_at: string; done?: boolean };

const male = (g: Gendered | undefined) => (typeof g === 'string' ? g : g?.m ?? '');
const female = (g: Gendered | undefined) => (typeof g === 'string' ? '' : g?.f ?? '');
const gendered = (m: string, f: string): Gendered => (f.trim() ? { m, f } : m);
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

function GenderedField({ label, value, onChange, multiline }: { label: string; value: Gendered | undefined; onChange: (v: Gendered) => void; multiline?: boolean }) {
  const Field = multiline ? Textarea : Input;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="space-y-1 text-sm font-medium">{label}<Field value={male(value)} onChange={e => onChange(gendered(e.target.value, female(value)))} className="text-base" /></label>
      <label className="space-y-1 text-sm font-medium">{label} בלשון נקבה (לא חובה)<Field value={female(value)} onChange={e => onChange(gendered(male(value), e.target.value))} className="text-base" /></label>
    </div>
  );
}

function move<T>(list: T[], i: number, d: -1 | 1) {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

function GuidesTab() {
  const { data: saved } = useSiteContent<TutorialOverrides>('tutorials');
  const save = useSaveSiteContent();
  const ids = useMemo(() => Object.keys(DEFAULT_TUTORIALS), []);
  const [id, setId] = useState(ids[0]);
  const current = (): Tutorial => clone(saved?.[id]?.slides?.length ? { ...DEFAULT_TUTORIALS[id], title: saved[id].title || DEFAULT_TUTORIALS[id].title, slides: saved[id].slides! } : DEFAULT_TUTORIALS[id]);
  const [draft, setDraft] = useState<Tutorial>(current);
  useEffect(() => setDraft(current()), [id, saved]);
  const setSlide = (i: number, patch: Partial<TutorialSlide>) => setDraft(d => ({ ...d, slides: d.slides.map((s, k) => (k === i ? { ...s, ...patch } : s)) }));

  const persist = async (next: TutorialOverrides) => {
    try { await save('tutorials', next); applyTutorialOverrides(next); toast.success('נשמר. המשתמשים יראו את העדכון בכניסה הבאה'); }
    catch { toast.error('השמירה נכשלה'); }
  };
  const onSave = () => {
    if (draft.slides.some(s => !male(s.title).trim() || !male(s.body).trim())) { toast.error('לכל שקופית חייבים כותרת ותוכן'); return; }
    void persist({ ...(saved ?? {}), [id]: { title: draft.title, slides: draft.slides } });
  };
  const onReset = () => { const next = { ...(saved ?? {}) }; delete next[id]; void persist(next); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-56 flex-1 space-y-1 text-sm font-medium">מדריך
          <Select value={id} onValueChange={setId}>
            <SelectTrigger className="h-11 text-base"><SelectValue /></SelectTrigger>
            <SelectContent>{ids.map(k => <SelectItem key={k} value={k}>{DEFAULT_TUTORIALS[k].title}{saved?.[k] ? ' (נערך)' : ''} · {k.slice(5)}</SelectItem>)}</SelectContent>
          </Select>
        </label>
        <Button variant="outline" className="h-11 gap-2" onClick={() => openTutorial(draft)}><Eye className="h-4 w-4" />תצוגה מקדימה</Button>
        <Button className="h-11 gap-2" onClick={onSave}><Save className="h-4 w-4" />שמירה</Button>
        {saved?.[id] && <Button variant="ghost" className="h-11 gap-2" onClick={onReset}><RotateCcw className="h-4 w-4" />שחזור למקור</Button>}
      </div>
      <label className="block space-y-1 text-sm font-medium">כותרת המדריך<Input value={draft.title} onChange={e => setDraft(d => ({ ...d, title: e.target.value }))} className="text-base" /></label>
      {draft.slides.map((slide, i) => (
        <Card key={i} className="border-border/70">
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 py-3">
            <CardTitle className="text-base">שקופית {i + 1}</CardTitle>
            <div className="flex items-center gap-1">
              <Button size="icon" variant="ghost" aria-label="הזזה למעלה" disabled={i === 0} onClick={() => setDraft(d => ({ ...d, slides: move(d.slides, i, -1) }))}><ArrowUp className="h-4 w-4" /></Button>
              <Button size="icon" variant="ghost" aria-label="הזזה למטה" disabled={i === draft.slides.length - 1} onClick={() => setDraft(d => ({ ...d, slides: move(d.slides, i, 1) }))}><ArrowDown className="h-4 w-4" /></Button>
              <Button size="icon" variant="ghost" aria-label="מחיקת שקופית" className="text-destructive" disabled={draft.slides.length === 1} onClick={() => setDraft(d => ({ ...d, slides: d.slides.filter((_, k) => k !== i) }))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <GenderedField label="כותרת" value={slide.title} onChange={v => setSlide(i, { title: v })} />
            <GenderedField label="תוכן" multiline value={slide.body} onChange={v => setSlide(i, { body: v })} />
            <p className="text-xs text-muted-foreground">מילה בין שתי כוכביות תודגש בזהב, לדוגמה **מטלות**.</p>
            <div className="grid gap-2 sm:grid-cols-4">
              <label className="space-y-1 text-sm font-medium">אייקון
                <Select value={slide.icon} onValueChange={v => setSlide(i, { icon: v as TutorialIcon })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{ICONS.map(ic => <SelectItem key={ic} value={ic}>{ic}</SelectItem>)}</SelectContent></Select>
              </label>
              <label className="space-y-1 text-sm font-medium">מדליון
                <Select value={slide.medallion ?? 'rotate'} onValueChange={v => setSlide(i, { medallion: v === 'rotate' ? undefined : v as TutorialSlide['medallion'] })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{MEDALLIONS.map(m => <SelectItem key={m} value={m}>{m === 'rotate' ? 'מתחלף' : m === 'icon' ? 'אייקון המסך' : `ריטה: ${m}`}</SelectItem>)}</SelectContent></Select>
              </label>
              <label className="space-y-1 text-sm font-medium">סרטון
                <Select value={slide.video ?? NO_VIDEO} onValueChange={v => setSlide(i, { video: v === NO_VIDEO ? undefined : v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value={NO_VIDEO}>ללא סרטון</SelectItem>{VIDEOS.map(v => <SelectItem key={v.src} value={v.src}>{v.label}</SelectItem>)}</SelectContent></Select>
              </label>
              <label className="space-y-1 text-sm font-medium">רכיב להדגשה במסך<Input dir="ltr" value={slide.target ?? ''} placeholder=".dashboard-hero" onChange={e => setSlide(i, { target: e.target.value || undefined })} /></label>
            </div>
          </CardContent>
        </Card>
      ))}
      <Button variant="outline" className="h-11 w-full gap-2" onClick={() => setDraft(d => ({ ...d, slides: [...d.slides, { icon: d.slides[0]?.icon ?? 'guide', title: '', body: '' }] }))}><Plus className="h-4 w-4" />הוספת שקופית</Button>
    </div>
  );
}

function VideosTab() {
  const { data: requests } = useSiteContent<VideoRequest[]>('tutorial_video_requests');
  const save = useSaveSiteContent();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const list = requests ?? [];
  const usedBy = (src: string) => Object.values(TUTORIALS).filter(t => t.slides.some(s => s.video === src)).map(t => t.title);
  const request = async (video: string | null) => {
    const note = (notes[video ?? 'new'] ?? '').trim();
    if (!note) { toast.error('כתבו בקצרה מה צריך לצלם או לעדכן'); return; }
    const next = [{ id: crypto.randomUUID(), video, tutorialId: null, note, requested_at: new Date().toISOString() }, ...list];
    try { await save('tutorial_video_requests', next); setNotes(n => ({ ...n, [video ?? 'new']: '' })); toast.success('הבקשה נשמרה'); } catch { toast.error('השמירה נכשלה'); }
  };
  const toggle = async (rid: string) => { try { await save('tutorial_video_requests', list.map(r => (r.id === rid ? { ...r, done: !r.done } : r))); } catch { toast.error('השמירה נכשלה'); } };
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        {VIDEOS.map(v => (
          <Card key={v.src}>
            <CardHeader className="py-3"><CardTitle className="text-base">{v.label}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <video src={v.src} poster={v.src.replace(/\.mp4$/, '.jpg')} controls muted playsInline preload="none" className="mx-auto max-h-96 rounded-lg border bg-black" />
              <p className="text-sm text-muted-foreground">מוצג במדריך: {usedBy(v.src).join(', ') || 'לא משויך כרגע'}</p>
              <div className="flex gap-2"><Input value={notes[v.src] ?? ''} onChange={e => setNotes(n => ({ ...n, [v.src]: e.target.value }))} placeholder="מה השתנה במסך?" className="text-base" /><Button className="shrink-0 gap-2" onClick={() => void request(v.src)}><Film className="h-4 w-4" />בקשת סרטון חדש</Button></div>
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader className="py-3"><CardTitle className="text-base">סרטון למסך חדש</CardTitle></CardHeader>
        <CardContent className="flex gap-2"><Input value={notes.new ?? ''} onChange={e => setNotes(n => ({ ...n, new: e.target.value }))} placeholder="איזה מסך או תהליך לצלם?" className="text-base" /><Button className="shrink-0 gap-2" onClick={() => void request(null)}><Plus className="h-4 w-4" />בקשה</Button></CardContent>
      </Card>
      {list.length > 0 && (
        <Card>
          <CardHeader className="py-3"><CardTitle className="text-base">בקשות סרטונים ({list.filter(r => !r.done).length} פתוחות)</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {list.map(r => (
              <div key={r.id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                <div className={r.done ? 'text-muted-foreground line-through' : ''}><p className="font-medium">{VIDEOS.find(v => v.src === r.video)?.label ?? 'מסך חדש'}: {r.note}</p><p className="text-xs text-muted-foreground">{new Date(r.requested_at).toLocaleString('he-IL')}</p></div>
                <Button size="sm" variant={r.done ? 'ghost' : 'outline'} onClick={() => void toggle(r.id)}>{r.done ? 'פתיחה מחדש' : 'סומן כטופל'}</Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function WelcomeEditor({ mode }: { mode: 'brokers_only' | 'full_marketplace' }) {
  const key = mode === 'full_marketplace' ? 'welcome:full_marketplace' : 'welcome:brokers_only';
  const { data: saved } = useSiteContent<WelcomeSlidesContent>(key);
  const save = useSaveSiteContent();
  const [draft, setDraft] = useState<EditableWelcomeSlide[]>(() => clone(DEFAULT_EDITABLE_WELCOME));
  const [preview, setPreview] = useState(false);
  useEffect(() => setDraft(clone(saved?.slides?.length ? saved.slides : DEFAULT_EDITABLE_WELCOME)), [saved]);
  const set = (i: number, patch: Partial<EditableWelcomeSlide>) => setDraft(d => d.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  const persist = async (value: WelcomeSlidesContent | null) => {
    try { await save(key, value ?? { slides: [] }); toast.success('השקופיות נשמרו'); } catch { toast.error('השמירה נכשלה'); }
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="h-11 gap-2" onClick={() => setPreview(true)}><Eye className="h-4 w-4" />תצוגה מקדימה</Button>
        <Button className="h-11 gap-2" onClick={() => { if (draft.some(s => !s.title.trim() || !s.text.trim())) { toast.error('לכל שקופית חייבים כותרת ותוכן'); return; } void persist({ slides: draft }); }}><Save className="h-4 w-4" />שמירה</Button>
        {saved?.slides?.length ? <Button variant="ghost" className="h-11 gap-2" onClick={() => void persist(null)}><RotateCcw className="h-4 w-4" />שחזור למקור</Button> : null}
      </div>
      {draft.map((s, i) => (
        <Card key={i}>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 py-3">
            <CardTitle className="text-base">שקופית {i + 1}</CardTitle>
            <div className="flex items-center gap-1">
              <Button size="icon" variant="ghost" aria-label="הזזה למעלה" disabled={i === 0} onClick={() => setDraft(d => move(d, i, -1))}><ArrowUp className="h-4 w-4" /></Button>
              <Button size="icon" variant="ghost" aria-label="הזזה למטה" disabled={i === draft.length - 1} onClick={() => setDraft(d => move(d, i, 1))}><ArrowDown className="h-4 w-4" /></Button>
              <Button size="icon" variant="ghost" aria-label="מחיקת שקופית" className="text-destructive" disabled={draft.length === 1} onClick={() => setDraft(d => d.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="space-y-1 text-sm font-medium">כותרת<Input value={s.title} onChange={e => set(i, { title: e.target.value })} className="text-base" /></label>
              <label className="space-y-1 text-sm font-medium">שורת כותרת שנייה באדום (לא חובה)<Input value={s.highlight ?? ''} onChange={e => set(i, { highlight: e.target.value || undefined })} className="text-base" /></label>
            </div>
            <label className="block space-y-1 text-sm font-medium">תוכן (כל שורה פסקה, **מודגש** בין כוכביות)<Textarea rows={5} value={s.text} onChange={e => set(i, { text: e.target.value })} className="text-base" /></label>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="space-y-1 text-sm font-medium">איור רקע
                <Select value={s.icon} onValueChange={v => set(i, { icon: v as EditableWelcomeSlide['icon'] })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="network">רשת בתים</SelectItem><SelectItem value="coins">מטבעות</SelectItem><SelectItem value="rita">ניצוץ ריטה</SelectItem></SelectContent></Select>
              </label>
              <label className="space-y-1 text-sm font-medium">ערכת צבעים
                <Select value={String(s.theme)} onValueChange={v => set(i, { theme: Number(v) as 1 | 2 | 3 })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="1">אדום</SelectItem><SelectItem value="2">זהב</SelectItem><SelectItem value="3">תכלת</SelectItem></SelectContent></Select>
              </label>
            </div>
          </CardContent>
        </Card>
      ))}
      <Button variant="outline" className="h-11 w-full gap-2" onClick={() => setDraft(d => [...d, { title: '', text: '', icon: 'network', theme: 1 }])}><Plus className="h-4 w-4" />הוספת שקופית</Button>
      {preview && (
        <div className="fixed inset-0 z-[80] bg-background p-2">
          <Button size="icon" variant="outline" aria-label="סגירת התצוגה המקדימה" className="absolute end-3 top-3 z-[90] h-11 w-11 rounded-full" onClick={() => setPreview(false)}><X className="h-5 w-5" /></Button>
          <WelcomeSlides preview={draft} onDone={() => setPreview(false)} />
        </div>
      )}
    </div>
  );
}

/** Brokers only mode: the slides visitors really see on the guest home page, in order and color. */
function BrokerGuestSlides() {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">אלה השקופיות שמוצגות עכשיו בעמוד הבית למבקרים שאינם מחוברים.</p>
        <Button variant="outline" className="h-11 gap-2" asChild><a href="/" target="_blank" rel="noopener noreferrer"><Eye className="h-4 w-4" />צפייה בעמוד הבית</a></Button>
      </div>
      {BROKER_GUEST_SLIDES.map((s, i) => (
        <Card key={i} className="overflow-hidden">
          <div className="flex items-stretch gap-3">
            <div className="flex w-24 shrink-0 items-end justify-center" style={{ background: SLIDE_COLORS[i % SLIDE_COLORS.length] }}>
              {s.image && <img src={s.image} alt="" className="h-24 w-full object-contain object-bottom" loading="lazy" />}
            </div>
            <div className="min-w-0 flex-1 space-y-1 py-3 pe-3">
              <p className="text-xs font-semibold text-muted-foreground">שקופית {i + 1}</p>
              <p className="text-base font-bold">{s.title} <span className="text-primary">{s.accent}</span></p>
              <p className="text-sm leading-6 text-muted-foreground">{s.text}</p>
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}

/** One place for the super admin to see and edit every guide, tutorial video and welcome slide. */
export function TutorialsAdmin() {
  const { data: mode } = usePlatformMode();
  return (
    <Tabs defaultValue="guides" dir="rtl" className="space-y-4">
      <TabsList className="grid h-12 w-full grid-cols-3">
        <TabsTrigger value="guides" className="text-base">מדריכים בעמודים</TabsTrigger>
        <TabsTrigger value="videos" className="text-base">סרטוני הדרכה</TabsTrigger>
        <TabsTrigger value="welcome" className="text-base">שקופיות פתיחה</TabsTrigger>
      </TabsList>
      <TabsContent value="guides"><GuidesTab /></TabsContent>
      <TabsContent value="videos"><VideosTab /></TabsContent>
      <TabsContent value="welcome">
        <Tabs defaultValue={mode === 'full_marketplace' ? 'full_marketplace' : 'brokers_only'} dir="rtl" className="space-y-4">
          <TabsList className="grid h-11 w-full grid-cols-2">
            <TabsTrigger value="brokers_only">מצב מתווכים בלבד{mode !== 'full_marketplace' ? ' (פעיל)' : ''}</TabsTrigger>
            <TabsTrigger value="full_marketplace">מצב לוח שותפים פתוח{mode === 'full_marketplace' ? ' (פעיל)' : ''}</TabsTrigger>
          </TabsList>
          <TabsContent value="brokers_only"><BrokerGuestSlides /></TabsContent>
          <TabsContent value="full_marketplace"><WelcomeEditor mode="full_marketplace" /></TabsContent>
        </Tabs>
      </TabsContent>
    </Tabs>
  );
}

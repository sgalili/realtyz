import { RitaModeSelector } from '@/components/RitaModeSelector';
import { RITA_MODE_HINT, workspaceRitaMode, workspaceModePatch, type RitaMode } from '@/lib/ritaMode';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, CircleHelp, Loader2, MessagesSquare, Phone, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { RitaAvatar } from '@/components/RitaAvatar';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { usePlatformSettings, type PlatformSettings } from '@/hooks/usePlatformSettings';
import { cleanFormFields, resolveLeadQuestions, type LeadFormField } from '@/lib/leadTiers';
import { cn } from '@/lib/utils';
import { RitaScreeningGuide, RitaVoiceGuide } from '@/components/RitaScreeningGuide';

export type RitaAutomationModule = 'leads' | 'campaigns' | 'chats';

const MODULES: Array<{ id: RitaAutomationModule; label: string }> = [
  { id: 'leads', label: 'לידים' },
  { id: 'campaigns', label: 'קמפיינים' },
  { id: 'chats', label: 'צ׳אטים' },
];

type LeadScreeningRow = {
  form_fields: LeadFormField[] | null;
  questions: string[] | null;
  questions_phone: string[] | null;
};

function savedModuleQuestions(settings: PlatformSettings, module: RitaAutomationModule): string[] {
  const root = settings.extra?.rita_screening_questions;
  if (!root || typeof root !== 'object' || Array.isArray(root)) return [''];
  const value = (root as Record<string, unknown>)[module];
  return Array.isArray(value) && value.some(item => typeof item === 'string' && item.trim())
    ? value.map(item => String(item ?? ''))
    : [''];
}

function QuestionList({ questions, onChange }: { questions: string[]; onChange: (next: string[]) => void }) {
  return <div className="space-y-2">
    {questions.map((question, index) => <div key={index} className="flex items-center gap-2">
      <span className="w-5 shrink-0 text-xs text-muted-foreground">{index + 1}.</span>
      <Input aria-label={`שאלה ${index + 1}`} value={question} onChange={event => onChange(questions.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} />
      <Button type="button" size="icon" variant="ghost" className="h-9 w-9 shrink-0" aria-label={`מחיקת שאלה ${index + 1}`} onClick={() => onChange(questions.filter((_, itemIndex) => itemIndex !== index))}>
        <Trash2 className="h-4 w-4 text-destructive" />
      </Button>
    </div>)}
    <Button type="button" variant="outline" size="sm" onClick={() => onChange([...questions, ''])}><Plus className="h-4 w-4" />הוספת שאלה</Button>
  </div>;
}

function RitaModuleQuestions({ module, settings, update }: {
  module: RitaAutomationModule;
  settings: PlatformSettings;
  update: (patch: Partial<PlatformSettings>) => Promise<unknown>;
}) {
  const workspace = useActiveWorkspaceOwnerId();
  const queryClient = useQueryClient();
  const [questions, setQuestions] = useState<string[]>(() => savedModuleQuestions(settings, module));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const leadScreening = useQuery({
    queryKey: ['workspace-lead-screening', workspace],
    enabled: module === 'leads' && !!workspace,
    queryFn: async (): Promise<LeadScreeningRow> => {
      const { data, error } = await (supabase as any).from('workspace_lead_screening')
        .select('form_fields,questions,questions_phone').eq('workspace_owner_id', workspace).maybeSingle();
      if (error) throw error;
      return (data ?? { form_fields: [], questions: null, questions_phone: null }) as LeadScreeningRow;
    },
  });

  useEffect(() => {
    if (dirty) return;
    if (module === 'leads') {
      if (leadScreening.data) setQuestions(resolveLeadQuestions(leadScreening.data.questions, null));
    } else {
      setQuestions(savedModuleQuestions(settings, module));
    }
  }, [module, settings, leadScreening.data, dirty]);

  const change = (next: string[]) => { setQuestions(next); setDirty(true); };
  const save = async () => {
    const clean = questions.map(question => question.trim()).filter(Boolean);
    setSaving(true);
    try {
      if (module === 'leads') {
        const current = leadScreening.data;
        if (!current) throw new Error('שאלות הסינון עדיין נטענות');
        const { error } = await (supabase as any).rpc('save_workspace_lead_screening', {
          _form_fields: cleanFormFields(current.form_fields ?? []),
          _questions: clean,
          _questions_phone: current.questions_phone ?? resolveLeadQuestions(undefined, null),
        });
        if (error) throw error;
        await queryClient.invalidateQueries({ queryKey: ['workspace-lead-screening', workspace] });
      } else {
        const existing = settings.extra?.rita_screening_questions;
        const root = existing && typeof existing === 'object' && !Array.isArray(existing) ? existing as Record<string, unknown> : {};
        await update({ extra: { ...settings.extra, rita_screening_questions: { ...root, [module]: clean } } });
      }
      setDirty(false);
      toast.success('שאלות הסינון נשמרו');
    } catch (error) {
      toast.error('שמירת שאלות הסינון נכשלה', { description: error instanceof Error ? error.message : undefined });
    } finally {
      setSaving(false);
    }
  };

  if (module === 'leads' && leadScreening.isPending) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />;
  if (module === 'leads' && leadScreening.isError) return <Button type="button" variant="outline" onClick={() => void leadScreening.refetch()}>טעינה מחדש</Button>;
  return <div className="space-y-3 rounded-lg border border-border p-3">
    <p className="text-sm text-muted-foreground">ריטה תשתמש בשאלות האלה ב{MODULES.find(item => item.id === module)?.label}.</p>
    <QuestionList questions={questions} onChange={change} />
    <div className="flex justify-end"><Button type="button" onClick={() => void save()} disabled={!dirty || saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}שמירת שאלות</Button></div>
  </div>;
}

/** Rita's avatar is the only trigger; all automation settings live in its modal. */
/** Exactly 3px gaps: mode ring (green autopilot / orange semi) and an outer red ring when calls are answered too. */
export function ritaAvatarRings(mode: RitaMode, calls: boolean): string {
  const bg = 'hsl(var(--background))';
  if (mode === 'off') return calls ? `0 0 0 3px ${bg}, 0 0 0 5px hsl(var(--call))` : '0 0 0 2px hsl(var(--muted-foreground) / 0.6)';
  const color = mode === 'autopilot' ? 'hsl(var(--success))' : '#f97316';
  const inner = `0 0 0 3px ${bg}, 0 0 0 5px ${color}`;
  return calls ? `${inner}, 0 0 0 8px ${bg}, 0 0 0 10px hsl(var(--call))` : inner;
}

export function AiResponseToggle({ module = 'chats', className, avatarClassName }: { module?: RitaAutomationModule; className?: string; avatarClassName?: string }) {
  const { settings, update, isUpdating } = usePlatformSettings();
  const [open, setOpen] = useState(false);
  const [questionsOpen, setQuestionsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [voiceGuideOpen, setVoiceGuideOpen] = useState(false);
  const [selectedModule, setSelectedModule] = useState<RitaAutomationModule>(module);
  const active = settings.enable_ai_autopilot === true;
  const callsActive = settings.enable_voice_calls === true;
  void active;
  const ritaMode = workspaceRitaMode(settings);

  useEffect(() => setSelectedModule(module), [module]);
  const changeSetting = async (patch: Partial<PlatformSettings>) => {
    try { await update(patch); }
    catch (error) { toast.error('שמירת ההגדרה נכשלה', { description: error instanceof Error ? error.message : undefined }); }
  };

  return <>
    <Button
      type="button"
      variant="ghost"
      size="icon"
      title="הגדרות ריטה"
      aria-label="הגדרות ריטה"
      aria-haspopup="dialog"
      aria-expanded={open}
      className={cn('h-11 w-11 rounded-md text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground focus-visible:ring-2 focus-visible:ring-primary-foreground/40', className)}
      onClick={() => setOpen(true)}
    >
      <span data-rita-avatar-state={ritaMode === 'off' ? (callsActive ? 'calls' : 'inactive') : callsActive ? `${ritaMode}-and-calls` : ritaMode} className="inline-flex p-[10px] -m-[10px]">
        {/* Rings are bordered wrappers with 1px transparent padding, so the gap shows the hero behind it, not white. */}
        {/* Concentric radii: each 2px border + 1px gap adds exactly 3px to the 6px photo corner. */}
        <span className={cn('inline-flex', callsActive ? (ritaMode === 'off' ? 'rounded-[9px] border-2 border-call p-px' : 'rounded-[12px] border-2 border-call p-px') : '')}>
          <span className={cn('inline-flex', ritaMode === 'off' ? (callsActive ? 'rounded-[6px]' : 'rounded-[8px] border-2 border-muted-foreground/60') : cn('rounded-[9px] border-2 p-px', ritaMode === 'autopilot' ? 'border-success' : 'border-[#f97316]'))}>
            <RitaAvatar className={cn('h-[24px] w-[24px] !rounded-[6px] ring-0', avatarClassName)} imageClassName={cn(ritaMode === 'off' && 'grayscale')} />
          </span>
        </span>
      </span>
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent dir="rtl" className="flex max-h-[calc(100dvh-2rem)] max-w-lg flex-col overflow-hidden p-0">
        <DialogHeader className="sr-only">
          <DialogTitle>הגדרות ריטה</DialogTitle>
          <DialogDescription>מענה אוטומטי, שיחות קוליות ושאלות סינון לפי מודול</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 space-y-4 overflow-y-auto px-4 pb-4 pe-5 pt-14 sm:px-6 sm:pb-6 sm:pe-7">
          <label className="flex items-center justify-between gap-4 rounded-xl border border-border p-3">
            <span className="flex items-center gap-3"><MessagesSquare className="h-5 w-5 shrink-0 text-success" /><span><span className="block font-semibold">בטיפול ריטה</span><span className="block text-sm text-muted-foreground">{RITA_MODE_HINT[workspaceRitaMode(settings)]}</span></span></span>
            </label>
          <RitaModeSelector className="-mt-2 w-full [&>button]:flex-1" value={workspaceRitaMode(settings)} disabled={isUpdating} label="מצב ריטה בכל הפניות" onChange={mode => void changeSetting(workspaceModePatch(mode))} />
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border p-3">
            <span className="flex items-center gap-3"><Phone className="h-5 w-5 shrink-0 text-primary" /><span><span className="block font-semibold">שיחות אוטומטיות עם ריטה</span><span className="block text-sm text-muted-foreground">מענה קולי אוטומטי כשאינך זמין</span></span></span>
            <div className="flex shrink-0 items-center gap-1">
              <Button type="button" variant="ghost" size="icon" className="h-9 w-9 text-primary" aria-label="הסבר על מענה קולי אוטומטי" title="הסבר על מענה קולי אוטומטי" onClick={() => setVoiceGuideOpen(true)}><CircleHelp className="h-5 w-5" /></Button>
              <Switch checked={callsActive} disabled={isUpdating} aria-label="שיחות אוטומטיות עם ריטה" className="data-[state=checked]:!bg-call" onCheckedChange={checked => void changeSetting({ enable_voice_calls: checked })} />
            </div>
          </div>
          <Collapsible open={questionsOpen} onOpenChange={setQuestionsOpen}>
            <div className="flex items-center gap-2">
              <CollapsibleTrigger asChild>
                <Button type="button" variant="outline" className="min-w-0 flex-1 justify-between" aria-expanded={questionsOpen}>
                  <span>שאלות סינון</span><ChevronDown className={cn('h-4 w-4 transition-transform', questionsOpen && 'rotate-180')} />
                </Button>
              </CollapsibleTrigger>
              <Button type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0 text-primary" aria-label="הסבר על שאלות סינון" title="הסבר על שאלות סינון" onClick={() => setGuideOpen(true)}>
                <CircleHelp className="h-5 w-5" />
              </Button>
            </div>
            <CollapsibleContent className="space-y-3 pt-3">
              <div className="grid grid-cols-3 gap-2" role="tablist" aria-label="שאלות סינון לפי מודול">
                {MODULES.map(item => <Button key={item.id} type="button" role="tab" aria-selected={selectedModule === item.id} variant={selectedModule === item.id ? 'default' : 'outline'} onClick={() => setSelectedModule(item.id)}>{item.label}</Button>)}
              </div>
              <RitaModuleQuestions key={selectedModule} module={selectedModule} settings={settings} update={update} />
            </CollapsibleContent>
          </Collapsible>
        </div>
      </DialogContent>
    </Dialog>
    <RitaScreeningGuide open={guideOpen} onOpenChange={setGuideOpen} />
    <RitaVoiceGuide open={voiceGuideOpen} onOpenChange={setVoiceGuideOpen} />
  </>;
}

export default AiResponseToggle;

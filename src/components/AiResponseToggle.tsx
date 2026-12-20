import { RitaModeSelector } from '@/components/RitaModeSelector';
import { clientKindModePatch, clientKindRitaMode, workspaceRitaMode, workspaceModePatch, type RitaClientKindScope, type RitaMode } from '@/lib/ritaMode';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, CircleHelp, Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { RitaAutomationIcon } from '@/components/RitaAutomationIcon';
import { automationRingShadow } from '@/components/AutomationAvatar';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { usePlatformSettings, type PlatformSettings } from '@/hooks/usePlatformSettings';
import { cleanFormFields, resolveLeadQuestions, type LeadFormField } from '@/lib/leadTiers';
import { cn } from '@/lib/utils';
import { RitaScreeningGuide } from '@/components/RitaScreeningGuide';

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
/** The automation frame as a shadow: 2px white, then 2px green (automatic) / orange (semi) / grey (alert only). */
export function ritaAvatarRings(mode: RitaMode, _calls?: boolean): string {
  return automationRingShadow(mode);
}

export function AiResponseToggle({ module = 'chats', className, avatarClassName, clientKind, scopeLabel }: { module?: RitaAutomationModule; className?: string; avatarClassName?: string; clientKind?: RitaClientKindScope; scopeLabel?: string }) {
  const { settings, update, isUpdating } = usePlatformSettings();
  const [open, setOpen] = useState(false);
  const [questionsOpen, setQuestionsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [selectedModule, setSelectedModule] = useState<RitaAutomationModule>(module);
  const active = settings.enable_ai_autopilot === true;
  // No phone answering service exists, so the avatar never shows a red calls ring.
  const callRing = false;
  void active;
  const ritaMode = clientKind ? clientKindRitaMode(settings, clientKind) : workspaceRitaMode(settings);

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
      <span data-rita-avatar-state={ritaMode === 'off' ? (callRing ? 'calls' : 'inactive') : callRing ? `${ritaMode}-and-calls` : ritaMode} className="inline-flex p-[10px] -m-[10px]">
        {/* The shared automation frame: square photo, 2px white gap, 2px border (green automatic, orange semi, grey alert only). */}
        <RitaAutomationIcon mode={ritaMode} frameOff size={32} scopes={clientKind && clientKind !== 'all' ? [`client:${clientKind}`] : []} className={avatarClassName} />
      </span>
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent dir="rtl" className="flex max-h-[calc(100dvh-2rem)] max-w-lg flex-col overflow-hidden p-0">
        <DialogHeader className="sr-only">
          <DialogTitle>הגדרות ריטה</DialogTitle>
          <DialogDescription>מצב ריטה ושאלות סינון</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 space-y-4 overflow-y-auto px-4 pb-4 pe-5 pt-14 sm:px-6 sm:pb-6 sm:pe-7">
          {scopeLabel && <div className="space-y-1 rounded-md bg-muted/50 px-3 py-2 text-center"><p className="text-base font-semibold">ההגדרה חלה על כל הפעילות מול רשימת {scopeLabel}</p><p className="text-sm text-muted-foreground">ריטה פועלת עבור {scopeLabel} בלבד. סוגים אחרים נשמרים לפי הגדרותיהם.</p></div>}
          <RitaModeSelector className="w-full [&_button]:flex-1" value={ritaMode} disabled={isUpdating} label={scopeLabel ? `מצב ריטה עבור ${scopeLabel}` : 'מצב ריטה בכל הפניות'} identityScopes={clientKind && clientKind !== 'all' ? [`client:${clientKind}`] : []} onChange={mode => void changeSetting(clientKind && clientKind !== 'all' ? clientKindModePatch(settings, clientKind, mode) : workspaceModePatch(mode))} />
          {!scopeLabel && <label className="flex items-start gap-2 rounded-md bg-muted/40 px-3 py-2 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[hsl(var(--success))]" checked={(settings.extra as Record<string, unknown> | undefined)?.['personal_inbox_all'] === true} disabled={isUpdating} onChange={e => { void Promise.resolve(update({ extra: { ...((settings.extra as Record<string, unknown> | undefined) ?? {}), personal_inbox_all: e.target.checked } } as Partial<PlatformSettings>)).then(() => toast.success(e.target.checked ? 'ריטה תענה לכל מי שפונה לוואטסאפ האישי' : 'ריטה תענה בוואטסאפ האישי רק ללקוחות')).catch(() => toast.error('השמירה נכשלה')); }} />
            <span><span className="font-semibold">מענה לכל מי שפונה לוואטסאפ האישי</span><br /><span className="text-muted-foreground">גם למי שאינו לקוח במערכת, לפי המצב שנבחר למעלה (חצי אוטומטי: טיוטה לאישורך בצ׳אט, אוטומטי: נשלח בשמך).</span></span>
          </label>}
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
  </>;
}

export default AiResponseToggle;

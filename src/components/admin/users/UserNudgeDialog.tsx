import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { IdentityAvatar } from '@/components/campaigns/IdentityAvatar';
import { AutomationAvatar } from '@/components/AutomationAvatar';
import { sendViaOfficialWaba, waMeLink, cleanIntlPhone, OFFICIAL_WABA_PHONE } from '@/lib/officialWa';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { ChevronDown, LogIn, MessageCircle } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useQueryClient } from '@tanstack/react-query';
import { RitaModeSelector } from '@/components/RitaModeSelector';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { leadModePatch, resolveRitaMode, workspaceRitaMode, type RitaMode } from '@/lib/ritaMode';
import { ritaIdentityFor, ritaIdentityPatch } from '@/lib/ritaIdentity';
import { personalBrokerLink, renderBrokerInvitation } from '@/lib/brokerInvitation';
import { coldInvitationBody } from '../../../../supabase/functions/_shared/brokerInvitationTemplate';
import { OfficialBrokerInvitationPanel } from '@/components/admin/OfficialBrokerInvitationDialog';
import { LOGIN_CTA_LABEL, LOGIN_CUE, createTrackedLink, loginLinkLines, trackedTarget } from '../../../../supabase/functions/_shared/trackedLink';

export type NudgeStatus = 'new' | 'active' | 'dormant' | 'stuck';
/** The next thing a user should do in TORAFF, from what they already did. */
export type NextStep = 'login' | 'rita' | 'listing' | 'whatsapp' | 'buyers' | 'signing' | 'campaign' | 'monitor' | 'automation';
export const NEXT_STEP_LABEL: Record<NextStep, string> = { login: 'כניסה ראשונה', rita: 'שיחה ראשונה עם ריטה', listing: 'נכס ראשון', whatsapp: 'חיבור הוואטסאפ האישי', buyers: 'לקוחות וקונים', signing: 'הסכם ראשון בחתימה דיגיטלית', campaign: 'קמפיין ראשון', monitor: 'ניטור קבוצות', automation: 'ריטה באוטומט' };

/** How the message opens, by where the user stands: new, signed up and stuck, active, or away for a while. */
function opener(status: NudgeStatus | undefined, account: NudgeAccount, credits: number) {
  const g = (m: string, w: string) => (account.gender === 'female' ? w : m);
  if (status === 'new') return `${g('ברוך הבא', 'ברוכה הבאה')} ל TORAFF! 🎉 `;
  if (status === 'stuck') return `ראיתי שנרשמת ועוד לא יצא לך להתחיל, אז באתי לעזור. `;
  if (status === 'active') return `כיף לראות אותך במערכת 🙌 `;
  if (status === 'dormant') return `מזמן לא דיברנו! בינתיים הוספנו המון דברים חדשים${credits > 0 ? `, ומחכים לך ${Math.round(credits)} קרדיטים בארנק` : ''}. `;
  return '';
}

/** The TORAFF address that opens a chat with Rita on the official WhatsApp, the first message already typed (full https, so WhatsApp makes it clickable). */
export const RITA_LINK = 'https://toraff.co.il/rita';

/**
 * One line that moves the user to the next step, opened by their status. Rita speaks of herself ("לי"). In my name,
 * 'here' (from the official number) says to write right here, 'link' points to Rita (the link closes the message),
 * and 'me' keeps the conversation with me on my own WhatsApp.
 */
export function stepLine(step: NextStep, account: NudgeAccount, aboutRita = false, status?: NudgeStatus, credits = 0, ritaAt: 'here' | 'link' | 'me' = 'me') {
  const g = (m: string, w: string) => (account.gender === 'female' ? w : m);
  const r = (mine: string, hers: string) => (aboutRita ? hers : mine);
  const to = !aboutRita || ritaAt === 'me' ? 'לי' : ritaAt === 'here' ? 'כאן לריטה' : 'לריטה';
  // In my name with the conversation kept on my WhatsApp, I do it with Rita's help.
  const she = (mine: string, hers: string) => (aboutRita && ritaAt !== 'me' ? hers : mine);
  const write = `${g('תכתוב', 'תכתבי')} ${to}`;
  const send = `${g('תשלח', 'תשלחי')} ${to}`;
  const body = {
    login: `החשבון שלך מוכן, עם קרדיטים מתנה להתחלה. ${LOGIN_CUE}, ו${r('אני אעשה', 'ריטה תעשה')} איתך את הצעד הראשון.`,
    rita: `${r('אני יכולה', 'ריטה יכולה')} לחסוך לך הרבה עבודה: לענות ללקוחות, להעלות נכסים, להכין הסכמים לחתימה דיגיטלית ולמצוא קונים. ${write} "מה את יודעת לעשות?" ו${g('תראה', 'תראי')} בעצמך.`,
    listing: `רוצה שנעלה יחד את הנכס הראשון? ${send} קישור למודעה או כמה תמונות, ו${she('אני אעלה ואפרסם', 'היא תעלה ותפרסם')} אותו בשבילך תוך דקות.`,
    whatsapp: `כדאי לחבר את הוואטסאפ שלך למערכת: ככה ${r('אני עונה', 'ריטה עונה')} ללקוחות בשמך, שולחת להם נכסים ומזכירה לחזור אליהם, ו${g('אתה רק מאשר', 'את רק מאשרת')} בקליק.`,
    buyers: `יש לך כבר נכסים, עכשיו ${g('בוא', 'בואי')} נמצא להם קונים. ${send} רשימת לקוחות, ו${she('אני אתאים', 'היא תתאים')} לכל אחד נכסים מתאימים.`,
    signing: `ידעת שאפשר לשלוח הסכם תיווך או בלעדיות לחתימה דיגיטלית בקליק? הלקוח חותם מהנייד, והמסמך החתום חוזר לתיק הלקוח. ${write} "תכיני הסכם תיווך ל..." ו${she('אכין', 'היא תכין')} אותו תוך דקה.`,
    campaign: `${g('בוא', 'בואי')} נביא לך לידים: ${r('אני מכינה', 'ריטה מכינה')} קמפיין לנכסים שלך בוואטסאפ, בפייסבוק ובאינסטגרם, ו${g('אתה רק מאשר', 'את רק מאשרת')}. ${write} "תפרסמי את הנכסים שלי".`,
    monitor: `עוד משהו שחוסך שעות: ${r('אני סורקת', 'ריטה סורקת')} את קבוצות הוואטסאפ והפייסבוק שלך ומתריעה מיד כשמישהו מחפש נכס כמו שלך. ${write} "תתחילי לנטר קבוצות".`,
    automation: `הכול מוכן כדי שהמשרד יעבוד לבד: ${r('אני עונה', 'ריטה עונה')} ללקוחות, מפרסמת קמפיינים, שולחת הסכמים לחתימה ומביאה לידים גם ${g('כשאתה ישן', 'כשאת ישנה')}. רוצה שנעביר את הכול לאוטומט?`,
  }[step];
  return `${opener(status, account, credits)}${body}`;
}

export type NudgeAccount = { id: string; full_name: string | null; phone: string | null; gender?: string | null };
type Channel = 'official' | 'personal';
type Who = 'rita' | 'self';

const firstName = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0] ?? '';

/**
 * Our protocol for an account we opened and invited, who has not signed in yet: the next step (sign in) and why.
 * Never "you signed up", because they did not sign up on their own. Rita's automatic non responder reminder is the
 * approved Meta template in brokerReminderTemplates.ts, which keeps its approved wording until a new version is approved.
 */
export function joinReminderLine(account: NudgeAccount, aboutRita = false) {
  const g = (m: string, w: string) => (account.gender === 'female' ? w : m);
  // The next step itself, with a short why. No offer of a recording first.
  return aboutRita
    ? `שמתי לב שעוד לא הספקת להמשיך את ההצטרפות שלך ל TORAFF. הצעד הבא הוא להיכנס לחשבון שכבר פתחנו לך, כי משם ריטה מתחילה לענות ללקוחות שלך ולפרסם את הנכסים שלך, ו${g('אתה רק מאשר', 'את רק מאשרת')}. הכניסה לוקחת דקה, עם קוד שמגיע לטלפון הזה.`
    : `שמתי לב שעוד לא הספקת להמשיך את ההצטרפות שלך. הצעד הבא הוא להיכנס לחשבון שכבר פתחנו לך, כי משם אני מתחילה לענות ללקוחות שלך ולפרסם את הנכסים שלך, ו${g('אתה רק מאשר', 'את רק מאשרת')}. הכניסה לוקחת דקה, עם קוד שמגיע לטלפון הזה.`;
}
export function joinReminderText(account: NudgeAccount, who: Who, channel: Channel, adminFirst: string) {
  const hi = `היי ${firstName(account.full_name)}`.trim();
  const me = who === 'rita' ? ', כאן ריטה מTORAFF' : channel === 'official' ? (adminFirst ? `, כאן ${adminFirst} מצוות TORAFF` : ', כאן צוות TORAFF') : '';
  return `${hi}${me} 👋\n${joinReminderLine(account, who !== 'rita')}`;
}

/** For a broker who stopped using TORAFF: what changed since, and an invitation to hand the office to automation. One line, so it also fits a template variable. */
export function comebackLine(account: NudgeAccount, credits: number, aboutRita = false) {
  const f = account.gender === 'female';
  const g = (m: string, w: string) => (f ? w : m);
  const rita = aboutRita ? 'ריטה יכולה' : 'אני יכולה';
  return `מזמן לא נפגשנו, ובינתיים המערכת עברה שדרוג ענק: ${rita} לענות ללקוחות שלך בוואטסאפ גם בלילה, לייצר פוסטים ולידים חדשים, לפרסם את הנכסים שלך בכל הערוצים ולתאם סיורים, כדי שהמשרד יעבוד לבד ו${g('אתה תישן', 'את תישני')} בשקט.${credits > 0 ? ` ${g('מחכים לך', 'מחכים לך')} ${Math.round(credits)} קרדיטים בארנק.` : ''} ${g('רוצה', 'רוצה')} ש${aboutRita ? 'היא תראה' : 'אראה'} לך איך מעבירים הכול לאוטומט בכמה דקות?`;
}

/** The single line Rita's approved check in template carries for each stage. */
export function nudgeLine(status: NudgeStatus, account: NudgeAccount, credits: number) {
  const f = account.gender === 'female';
  const g = (m: string, w: string) => (f ? w : m);
  if (status === 'dormant') return comebackLine(account, credits);
  if (status === 'stuck') return `ראיתי שנרשמת ועוד לא התחלנו. ${g('רוצה', 'רוצה')} שאעלה בשבילך את הנכסים הראשונים? זה לוקח דקה, רק לכתוב לי "תעלי את הנכסים שלי".`;
  if (status === 'new') return `${g('ברוך הבא', 'ברוכה הבאה')} ל TORAFF! הכי מהיר להתחיל: לכתוב לי "תעלי את הנכסים שלי".`;
  return `רואה ש${g('אתה עובד', 'את עובדת')} יפה במערכת. יש משהו שאוכל לעשות בשבילך היום?`;
}

const CHECKIN_TEMPLATE = 'toraff_rita_checkin_v1';
const CHECKIN_BODY = 'היי {{1}}, כאן ריטה מצוות TORAFF.\n\n{{2}}\n\nאפשר לענות לי כאן בכל שאלה, אני זמינה בשבילך.';
/** The same check in from the official TORAFF number in my own name: {{2}} is my first name, {{3}} the line. */
const TEAM_BODY = 'היי {{1}}, כאן {{2}} מצוות TORAFF.\n\n{{3}}\n\nאפשר לענות לי כאן בכל שאלה.';
const TEMPLATE_STATE: Record<string, string> = { PENDING: 'ממתינה לאישור מטא', IN_APPEAL: 'ממתינה לאישור מטא', REJECTED: 'מטא דחתה את התבנית', PAUSED: 'התבנית מושהית במטא', DISABLED: 'התבנית מושבתת במטא', NOT_REGISTERED: 'נשלחת לאישור מטא…', UNKNOWN: 'לא הצלחתי לבדוק את מצב התבנית' };

/** A ready message per stage, by the user's gender, first name only, in Rita's voice or the Super Admin's. */
export function nudgeText(status: NudgeStatus, account: NudgeAccount, who: Who, adminFirst: string, credits: number) {
  const f = account.gender === 'female';
  const g = (m: string, w: string) => (f ? w : m);
  const hi = `היי ${firstName(account.full_name)}`.trim();
  if (who === 'rita') {
    const me = 'כאן ריטה, הסוכנת הדיגיטלית של TORAFF';
    if (status === 'stuck') return `${hi}, ${me} 👋\nראיתי שנרשמת ועוד לא התחלנו. ${g('רוצה', 'רוצה')} שאעלה בשבילך את הנכסים הראשונים? זה לוקח דקה, רק לכתוב לי "תעלי את הנכסים שלי".`;
    if (status === 'dormant') return `${hi}, ${me} 👋\n${comebackLine(account, credits)}`;
    if (status === 'new') return `${hi}, ${g('ברוך הבא', 'ברוכה הבאה')} ל TORAFF! ${me}.\nהכי מהיר להתחיל: לכתוב לי "תעלי את הנכסים שלי".`;
    return `${hi}, ${me} 💪\nרואה ש${g('אתה עובד', 'את עובדת')} יפה במערכת. יש משהו שאוכל לעשות בשבילך היום?`;
  }
  const me = adminFirst ? `כאן ${adminFirst} מצוות TORAFF` : 'כאן צוות TORAFF';
  if (status === 'stuck') return `${hi}, ${me} 👋\nראיתי שנרשמת ועוד לא התחלת. רוצה שריטה תעלה בשבילך את הנכסים הראשונים? זה לוקח דקה, רק לכתוב לה "תעלי את הנכסים שלי".`;
  if (status === 'dormant') return `${hi}, ${me} 👋\n${comebackLine(account, credits, true)}`;
  if (status === 'new') return `${hi}, ${g('ברוך הבא', 'ברוכה הבאה')} ל TORAFF! ${me}, ואני כאן לכל שאלה.\nהכי מהיר להתחיל: לכתוב לריטה "תעלי את הנכסים שלי".`;
  return `${hi}, ${me} 💪\nרואים ש${g('אתה עובד', 'את עובדת')} יפה במערכת. יש משהו שנוכל לשפר בשבילך?`;
}

/**
 * WhatsApp to a platform user from the Super Admin: by default from my personal WhatsApp in my name; the official number in Rita's name is the alternative.
 * Within 24 hours of the user's last message to Rita a free message goes out; otherwise only an approved template.
 */
export function UserNudgeDialog({ target, adminFirst, onClose, onSent, lead, ensureLead }: {
  /** firstInvite: an account we opened and imported that never signed in gets our standard first invitation, never a reminder. */
  target: { account: NudgeAccount; status: NudgeStatus; credits: number; step?: NextStep; firstInvite?: { roles: string[] }; /** Invited by us and not signed in yet: our join reminder, never a first invitation again. */ reminder?: boolean } | null;
  /** The user's client card in my CRM: its Rita mode says how a reply in this chat is handled. */
  lead?: { id: string; rita_mode: string | null; ai_autopilot: boolean | null } | null;
  /** No client card yet: the first mode change creates it. */
  ensureLead?: () => Promise<string>;
  adminFirst: string;
  onClose: () => void;
  /** opened: the chat was only opened in my WhatsApp, so the send waits for my confirmation on the card. */
  onSent: (account: NudgeAccount, text: string, via: string, opened?: boolean) => void;
}) {
  const [channel, setChannel] = useState<Channel>('official');
  // From my WhatsApp the message ends, by default, with a short TORAFF link to the official number: the user opens the chat there and Rita carries on.
  const [withLink, setWithLink] = useState(true);
  const [identity, setIdentity] = useState<Who>('rita');
  const who: Who = identity;
  const [text, setText] = useState('');
  const [line, setLine] = useState('');
  const [sending, setSending] = useState(false);
  const account = target?.account ?? null;
  // How a reply in this same chat is carried on after the message: notify only, semi or full auto, in my name or Rita's.
  const { settings, update: updateSettings } = usePlatformSettings();
  const queryClient = useQueryClient();
  const [createdLead, setCreatedLead] = useState<string | null>(null);
  const [modeNow, setModeNow] = useState<RitaMode | null>(null);
  // One pending card creation shared by the identity save and the mode save of the same approval (no duplicate cards).
  const creatingLead = useRef<Promise<string> | null>(null);
  useEffect(() => { setCreatedLead(null); setModeNow(null); creatingLead.current = null; }, [target]);
  const leadId = lead?.id ?? createdLead;
  const leadScope = leadId ? [`lead:${leadId}`] : [];
  const replyMode = modeNow ?? resolveRitaMode(lead?.rita_mode, lead?.ai_autopilot, workspaceRitaMode(settings));
  const getLeadId = async () => {
    if (leadId) return leadId;
    if (!ensureLead) throw new Error('no_lead');
    creatingLead.current ??= ensureLead().then(id => { setCreatedLead(id); return id; });
    return creatingLead.current;
  };
  /**
   * The follow-up shown under the message is what answers the reply on my personal line, so it must be saved where the
   * reply engine reads it: with no client card yet, the card is created silently and the shown mode and identity are saved on it.
   */
  async function saveShownFollowup() {
    if (leadId || replyMode === 'off' || !ensureLead) return;
    const identity = ritaIdentityFor(settings.extra as Record<string, unknown> | undefined, leadScope);
    const id = await getLeadId();
    await supabase.from('leads').update(leadModePatch(replyMode) as never).eq('id', id);
    await updateSettings(ritaIdentityPatch(settings.extra as Record<string, unknown> | undefined, `lead:${id}`, identity));
    setModeNow(replyMode);
  }
  async function changeReplyMode(next: RitaMode) {
    try {
      const id = await getLeadId();
      const { error } = await supabase.from('leads').update(leadModePatch(next) as never).eq('id', id);
      if (error) throw error;
      setModeNow(next);
      await queryClient.invalidateQueries();
    } catch { toast.error('שמירת אופן ההמשך נכשלה'); }
  }
  const name = firstName(account?.full_name) || 'המשתמש';
  const phone = cleanIntlPhone(account?.phone);

  useEffect(() => { if (target) { setChannel('official'); setIdentity('rita'); setWithLink(true); } }, [target]);
  useEffect(() => {
    if (!target) return;
    if (target.reminder) { setText(joinReminderText(target.account, who, channel, adminFirst)); return; }
    if (target.firstInvite) { setText(renderBrokerInvitation(coldInvitationBody(target.account.gender, target.firstInvite.roles), { brokerName: firstName(target.account.full_name), authLink: personalBrokerLink(target.account.id) })); return; }
    if (!target.step) { setText(nudgeText(target.status, target.account, who, adminFirst, target.credits)); return; }
    const hi = `היי ${firstName(target.account.full_name)}`.trim();
    // From my own WhatsApp in my name they know who writes: just "היי". Rita, or anyone on the official number, says who she is.
    const me = who === 'rita' ? ', כאן ריטה מצוות TORAFF' : channel === 'official' ? (adminFirst ? `, כאן ${adminFirst} מצוות TORAFF` : ', כאן צוות TORAFF') : '';
    const linked = channel === 'personal' && withLink;
    setText(`${hi}${me} 👋\n${stepLine(target.step, target.account, who !== 'rita', target.status, target.credits, channel === 'official' ? 'here' : linked ? 'link' : 'me')}`);
  }, [target, who, channel, adminFirst, withLink]);
  useEffect(() => { if (target) setLine(target.reminder ? joinReminderLine(target.account, who !== 'rita') : target.step ? stepLine(target.step, target.account, who !== 'rita', target.status, target.credits, 'here') : nudgeLine(target.status, target.account, target.credits)); }, [target, who]);

  // The user's last message to Rita on WhatsApp opens the 24 hour window for a free message.
  const windowOpen = useQuery({ queryKey: ['admin-user-wa-window', account?.id], enabled: !!account, staleTime: 60000, queryFn: async () => {
    const since = new Date(Date.now() - 86400000).toISOString();
    const { data: sessions } = await supabase.from('rita_live_sessions').select('id').eq('user_id', account!.id).eq('channel', 'whatsapp');
    const ids = (sessions ?? []).map(s => (s as { id: string }).id);
    if (!ids.length) return false;
    const { data } = await supabase.from('rita_live_messages').select('created_at').in('session_id', ids).eq('role', 'user').gte('created_at', since).limit(1);
    return !!data?.length;
  } });
  // Outside the 24 hours the official TORAFF number writes with an approved template: Rita's, or the team's in my name.
  const checkin = useQuery({ queryKey: ['rita-checkin-template'], enabled: !!account && channel === 'official' && windowOpen.data === false, staleTime: 300000, queryFn: async () => {
    const { data, error } = await supabase.functions.invoke('rita-engage', { body: { action: 'status' } });
    if (error) throw error;
    const d = (data ?? {}) as { template?: string; team?: string; approved?: { name: string; label: string; body: string; vars: number }[] };
    return { rita: String(d.template ?? 'UNKNOWN'), self: String(d.team ?? 'UNKNOWN'), approved: (d.approved ?? []).filter(t => t.name !== CHECKIN_TEMPLATE && t.name !== 'toraff_team_checkin_v1') };
  } });
  const tplState = checkin.data?.[who] ?? '';
  const mainReady = tplState === 'APPROVED';
  // While the template for this exact action waits for Meta, any other approved template sends right away.
  const [altName, setAltName] = useState<string | null>(null);
  const approvedAlt = checkin.data?.approved ?? [];
  // Another approved template only when I pick it: an unrelated wording (like an ad inquiry) never goes out on its own.
  const alt = altName ? approvedAlt.find(t => t.name === altName) ?? null : null;
  const checkinReady = mainReady || !!alt;
  const body = alt ? alt.body : who === 'self' ? TEAM_BODY.replace('{{2}}', adminFirst || 'צוות').replace('{{3}}', '{{2}}') : CHECKIN_BODY;
  // A template that was never sent, or was rejected, goes to Meta for review on its own (once per open), and again from a button.
  const [submitting, setSubmitting] = useState(false);
  const autoSent = useRef(false);
  const submit = async () => {
    setSubmitting(true);
    try {
      const { data, error } = await supabase.functions.invoke('rita-engage', { body: { action: 'register' } });
      if (error || (data as { error?: string })?.error) throw new Error('fail');
      toast.success('התבניות נשלחו לאישור מטא');
      void checkin.refetch();
    } catch { toast.error('השליחה לאישור מטא נכשלה. נסו שוב'); } finally { setSubmitting(false); }
  };
  useEffect(() => {
    if (!checkin.data || autoSent.current) return;
    if (checkin.data.rita === 'NOT_REGISTERED' || checkin.data.self === 'NOT_REGISTERED') { autoSent.current = true; void submit(); }
  }, [checkin.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const oneLine = (v: string) => v.replace(/\s+/g, ' ').trim();
  const invite = !!target?.firstInvite;
  const free = channel === 'personal' || windowOpen.data === true;
  const preview = free ? text : checkinReady && (oneLine(line) || !body.includes('{{2}}')) ? body.replace('{{1}}', name).replace('{{2}}', oneLine(line)) : '';
  const blocked = !phone || !preview.trim() || (channel === 'official' && windowOpen.isLoading);

  // A message that asks to sign in (and the join reminder, whose next step is signing in) carries a login button (official, free text) or the login link as its last lines (my WhatsApp).
  // Both are tracked short links, made once per open, so we know if the user clicked and what followed.
  const wantsLogin = !invite && (!!target?.reminder || (free ? text : line).includes(LOGIN_CUE));
  // The link to Rita is shown as a button under the bubble, and goes out as its own last line.
  const linkLabel = who === 'rita' ? 'להמשך איתי בוואטסאפ הרשמי' : 'לשיחה עם ריטה';
  const hasLink = channel === 'personal' && withLink && !invite && !target?.reminder && !!target?.step && !wantsLogin;
  const linkPath = wantsLogin ? '/auth' : hasLink ? '/rita' : null;
  const linkSource = wantsLogin ? 'nudge_login' : 'nudge_rita_link';
  const tracked = useQuery({ queryKey: ['tracked-link', account?.id, linkPath], enabled: !!account && !!linkPath && (wantsLogin ? channel === 'personal' || free : true), staleTime: Infinity, gcTime: 600000, queryFn: () => createTrackedLink(supabase as never, { path: linkPath!, source: linkSource, userId: account!.id }) });
  const linkUrl = tracked.data ?? (linkPath ? (linkPath === '/rita' ? RITA_LINK : trackedTarget(linkPath, linkSource)) : '');
  const outgoing = hasLink ? `${text.trim()}\n\n${linkLabel} 👈\n${linkUrl}` : channel === 'personal' && wantsLogin ? `${text.trim()}\n\n${loginLinkLines(linkUrl)}` : text.trim();
  async function send() {
    if (!account) return;
    setSending(true);
    try {
      if (channel === 'personal') {
        window.open(waMeLink(phone, outgoing), '_blank', 'noopener,noreferrer');
        void saveShownFollowup().catch(() => undefined);
        onSent(account, outgoing, who === 'rita' ? 'הוואטסאפ שלי, בשם ריטה' : 'הוואטסאפ שלי', true);
      } else {
        if (free) {
          const sent = await sendViaOfficialWaba({ phone_number: phone, message: preview.trim(), template: null, ...(wantsLogin ? { cta: { url: linkUrl, label: LOGIN_CTA_LABEL } } : {}) });
          if (!sent.ok) throw new Error(sent.error || 'השליחה מהוואטסאפ הרשמי נכשלה');
        } else {
          const { data, error } = await supabase.functions.invoke('rita-engage', { body: { action: 'send', via: 'official', ...(alt ? { template: alt.name } : who === 'self' ? { as_who: 'self', sender: adminFirst || 'צוות' } : { template: CHECKIN_TEMPLATE }), items: [{ user_id: account.id, text: oneLine(line) }] } });
          const r = (data as { results?: { whatsapp: string; error?: string }[] })?.results?.[0];
          if (error || !r?.whatsapp?.startsWith('sent')) throw new Error(r?.error && /[\u0590-\u05FF]/.test(r.error) ? r.error : 'השליחה מהוואטסאפ הרשמי נכשלה');
        }
        toast.success(`ההודעה נשלחה אל ${name} מהוואטסאפ הרשמי של TORAFF`);
        onSent(account, preview.trim(), who === 'rita' ? 'הוואטסאפ הרשמי של TORAFF, בשם ריטה' : 'הוואטסאפ הרשמי של TORAFF');
      }
      onClose();
    } catch (error) {
      toast.error(error instanceof Error && /[\u0590-\u05FF]/.test(error.message) ? error.message : 'השליחה נכשלה. נסו שוב');
    } finally { setSending(false); }
  }

  // Approved templates that fit this exact action only, by short Hebrew names; choosing one also says in whose name it goes.
  const officialNumber = formatPhoneDisplay(OFFICIAL_WABA_PHONE);
  const tplOptions: { key: 'first' | Who; label: string }[] = invite ? [{ key: 'first', label: 'הזמנה ראשונה' }]
    : target?.reminder ? [{ key: 'self', label: 'תזכורת הצטרפות בשמי' }, { key: 'rita', label: 'תזכורת הצטרפות מריטה' }]
    : [{ key: 'self', label: 'הודעה אישית בשמי' }, { key: 'rita', label: 'הודעה מריטה' }];
  const pendingMark = (k: 'first' | Who) => k !== 'first' && checkin.data && checkin.data[k] !== 'APPROVED' ? ' · ממתינה לאישור מטא' : '';
  const tplNow = alt ? { key: 'alt', label: alt.label } : tplOptions.find(o => o.key === (invite ? 'first' : who)) ?? tplOptions[0];
  const officialHeader = free
    ? <p className="text-sm text-muted-foreground">חלון השיחה פתוח, הודעה חופשית · <span dir="ltr">{officialNumber}</span></p>
    : <p className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
      <DropdownMenu dir="rtl">
        <DropdownMenuTrigger asChild><button type="button" className="inline-flex items-center gap-0.5 font-semibold text-primary underline decoration-dotted underline-offset-4" aria-label="בחירת תבנית מאושרת">נשלח בתבנית מאושרת: {tplNow.label}<ChevronDown className="h-3.5 w-3.5" aria-hidden /></button></DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="text-right">
          {tplOptions.map(o => <DropdownMenuItem key={o.key} disabled={!!pendingMark(o.key)} className={o.key === tplNow.key ? 'font-bold' : undefined} onSelect={() => { setAltName(null); if (o.key !== 'first') setIdentity(o.key); }}>{o.label}{pendingMark(o.key)}</DropdownMenuItem>)}
          {!invite && approvedAlt.map(t => <DropdownMenuItem key={t.name} className={alt?.name === t.name ? 'font-bold' : undefined} onSelect={() => setAltName(t.name)}>{t.label}</DropdownMenuItem>)}
        </DropdownMenuContent>
      </DropdownMenu>
      <span>· <span dir="ltr">{officialNumber}</span></span>
    </p>;
  const tile = (active: boolean) => cn('flex min-h-14 items-start gap-2 rounded-xl border px-2.5 py-2 text-right text-sm font-semibold transition-colors disabled:opacity-50', active ? 'border-2 border-success bg-success/10 text-foreground' : 'border-border bg-card text-muted-foreground hover:bg-muted/50');
  const sendLabel = channel === 'official' ? 'שליחה מהרשמי של TORAFF' : 'שליחה מהוואטסאפ שלי';
  // What happens after this message: where the answer lands and who carries the conversation on.
  const after = channel === 'personal' && withLink
    ? `כש${name} ${account?.gender === 'female' ? 'תלחץ' : 'ילחץ'} על הקישור, השיחה תמשיך בוואטסאפ הרשמי של TORAFF, וריטה תענה ותעדכן אותך. תשובה כאן בצ'אט הזה תטופל לפי הבחירה למטה.`
    : channel === 'personal'
    ? `כש${name} ${account?.gender === 'female' ? 'תענה' : 'יענה'}, התשובה תגיע לוואטסאפ שלך${replyMode === 'autopilot' ? ' וריטה תענה לבד' : replyMode === 'semi' ? ' וריטה תכין טיוטת תשובה לאישורך' : ' ותקבל התראה'}.`
    : `כש${name} ${account?.gender === 'female' ? 'תענה' : 'יענה'}, השיחה תמשיך בצ'אטים של ריטה${who === 'rita' ? ', וריטה תענה ותעדכן אותך' : ', ומשם אפשר להשתלט עליה ולענות בעצמך'}.`;

  return <Dialog open={!!target} onOpenChange={o => { if (!o && !sending) onClose(); }}>
    <DialogContent dir="rtl" className="max-h-[calc(100dvh-2rem)] max-w-md overflow-y-auto text-right">
      <DialogHeader className="text-right"><DialogTitle>הודעת וואטסאפ אל {account?.full_name?.trim() || name}</DialogTitle></DialogHeader>
      <section className="space-y-1.5">
        <h3 className="text-sm font-bold">דרך איזה וואטסאפ לשלוח</h3>
        <div role="radiogroup" aria-label="דרך איזה וואטסאפ לשלוח" className="grid grid-cols-1 gap-2">
          <button type="button" role="radio" aria-checked={channel === 'personal'} className={tile(channel === 'personal')} onClick={() => setChannel('personal')}>
            <IdentityAvatar who="self" className="h-8 w-8 shrink-0 rounded-full object-cover" />
            <span className="min-w-0 self-center"><span className="block">הוואטסאפ שלי</span><span className="block text-[12px] font-normal text-muted-foreground">ייפתח בוואטסאפ שלך, מוכן לשליחה</span></span>
          </button>
          <button type="button" role="radio" aria-checked={channel === 'official'} className={tile(channel === 'official')} onClick={() => setChannel('official')}>
            <img src="/favicon.ico" alt="" className="h-8 w-8 shrink-0 rounded-full border object-contain p-0.5" />
            <span className="min-w-0 self-center"><span className="block">הוואטסאפ הרשמי של TORAFF</span><span className="block text-[12px] font-normal text-muted-foreground">{windowOpen.isLoading ? 'בודקת את חלון השיחה…' : windowOpen.data ? 'חלון פתוח, הודעה חופשית' : 'בתבנית מאושרת'}</span></span>
          </button>
        </div>
      </section>
      {invite && channel === 'official' && account ? <OfficialBrokerInvitationPanel header={officialHeader} broker={{ id: account.id, full_name: account.full_name }} useDiscoveredWhatsApp onClose={onClose} onSent={() => onSent(account, 'הזמנה ראשונה', 'הוואטסאפ הרשמי של TORAFF')} /> : <>
      {channel === 'official' && officialHeader}
      {!invite && !(channel === 'official' && !free) && <section className="space-y-1.5">
        <h3 className="text-sm font-bold">בשם מי נשלחת ההודעה</h3>
        <div role="radiogroup" aria-label="בשם מי נשלחת ההודעה" className="grid grid-cols-2 gap-2">
          {(['self', 'rita'] as const).map(w => <button key={w} type="button" role="radio" aria-checked={who === w} className={tile(who === w)} onClick={() => setIdentity(w)}>
            <AutomationAvatar mode={who === w ? replyMode : 'off'} who={w} size={36} />{w === 'self' ? 'בשמי' : 'בשם ריטה'}
          </button>)}
        </div>
      </section>}
      <section className="space-y-1.5">
        <h3 className="text-sm font-bold">{invite ? 'הזמנה ראשונה' : 'ההודעה'}</h3>
        {!free && !checkin.isLoading && !checkinReady
          ? <div role="status" className="flex items-center gap-2 rounded-lg bg-amber-500/15 px-2.5 py-2 text-sm">
            <span className="min-w-0 flex-1">{submitting ? 'נשלחת לאישור מטא…' : TEMPLATE_STATE[tplState] ?? 'התבנית עוד לא מאושרת'}. בינתיים אפשר לשלוח מהוואטסאפ שלי.</span>
            {['REJECTED', 'PAUSED', 'NOT_REGISTERED', 'UNKNOWN'].includes(tplState) && <Button size="sm" variant="outline" className="h-7 shrink-0 px-2.5 text-xs" disabled={submitting} onClick={() => void submit()}>שליחה לאישור</Button>}
          </div>
          : <div dir="rtl" className="overflow-hidden rounded-xl border border-black/5">
            {/* Exactly as it looks in WhatsApp: the chat header, the wallpaper and the sent bubble, edited in place. */}
            <div className="flex items-center gap-2 bg-[#008069] px-2.5 py-1.5 text-white">
              <IdentityAvatar who={who} className="h-8 w-8 shrink-0 rounded-full object-cover" />
              <span className="min-w-0 leading-tight"><span className="block text-[13px] font-semibold">{account?.full_name?.trim() || name}</span><span className="block text-[10px] opacity-80">{who === 'rita' ? 'בשם ריטה' : 'בשמי'} · {channel === 'official' ? <span dir="ltr">{officialNumber}</span> : 'מהוואטסאפ שלי'}</span></span>
            </div>
            <div className="bg-[#efeae2] p-2.5" style={{ backgroundImage: 'radial-gradient(rgba(0,0,0,.035) 1px, transparent 1px)', backgroundSize: '14px 14px' }}>
              {checkin.isLoading && !free ? <p role="status" className="text-sm">טוענת…</p> : <div className="relative ms-6 rounded-lg rounded-tl-none bg-[#d9fdd3] px-2.5 pb-4 pt-1.5 text-[14px] leading-relaxed text-[#111b21] shadow-[0_1px_0.5px_rgba(11,20,26,.13)]">
                <span aria-hidden className="absolute -left-2 top-0 h-0 w-0 border-r-[8px] border-t-[8px] border-r-transparent border-t-[#d9fdd3]" />
                {free
                  ? <><textarea dir="rtl" aria-label="תוכן ההודעה" className="w-full resize-none bg-transparent text-[14px] leading-relaxed outline-none [field-sizing:content]" rows={6} value={text} disabled={sending} onChange={e => setText(e.target.value)} />{(hasLink || wantsLogin) && <span className="mt-1 flex items-center justify-center gap-1.5 border-t border-black/10 pt-1.5 text-[14px] font-semibold text-[#027eb5]">{wantsLogin ? <LogIn className="h-4 w-4" aria-hidden /> : <MessageCircle className="h-4 w-4" aria-hidden />}{wantsLogin ? LOGIN_CTA_LABEL : linkLabel}</span>}</>
                  : (() => { const [head, tail] = body.replace('{{1}}', name).split('{{2}}'); return <>
                    <p className="whitespace-pre-line">{head.trim()}</p>
                    {body.includes('{{2}}') && <textarea dir="rtl" aria-label="השורה האישית" className="my-1 w-full resize-none rounded-md border border-dashed border-[#008069]/40 bg-white/60 p-1.5 text-[14px] leading-relaxed outline-none [field-sizing:content] focus:border-solid focus:border-[#008069]" rows={4} value={line} disabled={sending} onChange={e => setLine(e.target.value)} />}
                    {wantsLogin && <p dir="rtl" className="mb-1 text-[14px]">{LOGIN_CTA_LABEL} 👈 <span dir="ltr" className="text-[#027eb5] underline">toraff.co.il/l/…</span></p>}
                    <p className="whitespace-pre-line">{(tail ?? '').trim()}</p>
                  </>; })()}
                <span className="absolute bottom-1 right-2 text-[10px] text-[#667781]">{new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}</span>
              </div>}
            </div>
          </div>}
      </section>
      {channel === 'personal' && !invite && <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="h-4 w-4 accent-[#25D366]" checked={withLink} onChange={e => setWithLink(e.target.checked)} />
        קישור להמשך השיחה בוואטסאפ הרשמי של TORAFF
      </label>}
      {channel === 'personal' && (lead || ensureLead) && <section className="space-y-1.5">
        <h3 className="text-sm font-bold">איך להמשיך אם {name} {account?.gender === 'female' ? 'תענה' : 'יענה'} בצ'אט הזה</h3>
        <RitaModeSelector label="אופן ההמשך בצ'אט הנוכחי" value={replyMode} identityScopes={leadScope} resolveScope={async () => `lead:${await getLeadId()}`} onChange={next => changeReplyMode(next)} />
      </section>}
      <p className="text-xs text-muted-foreground">{invite ? `ההזמנה הראשונה הקבועה, כמו מיבוא המתווכים. כש${name} ${account?.gender === 'female' ? 'תענה' : 'יענה'}, ריטה תשלח קישור כניסה אישי.` : after}{target?.step ? ` הצעד שמקדמים: ${NEXT_STEP_LABEL[target.step]}.` : ''}</p>
      <DialogFooter className="flex-row justify-between gap-2 sm:justify-between">
        <Button variant="outline" disabled={sending} onClick={onClose}>ביטול</Button>
        {/* One button: on my WhatsApp it opens the chat with the message ready to send; on the official number it sends now. */}
        <Button className="min-w-0 gap-2 whitespace-nowrap bg-success text-success-foreground hover:bg-success/90" disabled={blocked || sending || tracked.isFetching} onClick={() => void send()}><IdentityAvatar who={who} className="h-6 w-6 shrink-0 rounded-full object-cover ring-1 ring-white/70" />{sending ? 'שולחת…' : sendLabel}</Button>
      </DialogFooter>
      </>}
    </DialogContent>
  </Dialog>;
}

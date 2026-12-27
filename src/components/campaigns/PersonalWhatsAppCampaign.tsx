import { createPortal } from 'react-dom';
import { healPersonalWaPause } from '@/lib/personalWhatsAppCampaign.functions';
import { listingFromUrl, recordListingCampaign } from '@/lib/listingCampaigns';
import { mergePersonalWaRecipients, personalWaRecipientMatches, personalWaRecipientName, type PersonalWaRecipient } from '@/lib/personalWaRecipients';
import { useCampaignFollowup } from '@/hooks/useCampaignFollowup';
import { CampaignFollowupControls } from './CampaignFollowupControls';
import { RITA_ACTION_EVENT } from '@/lib/whatsappRitaActionEvents';
import { WaRecipientList } from '@/components/whatsapp/WaRecipientList';
import { WaAudiencePanel } from '@/components/whatsapp/WaAudiencePanel';
import { WaGroupDiscovery, decodeName } from '@/components/social/WaGroupDiscovery';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ShieldCheck, Send, FileSpreadsheet, Users, Pause, Play, Trash2, AlertTriangle, Clock, Check, Loader2, Hourglass, Paperclip, X, Repeat, RefreshCw, Settings, ChevronDown, ChevronLeft, ChevronRight, Sparkles, Plus, ChevronUp, FolderInput } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { waCampaignStep, waCampaignRequiredReady, waCampaignSwipe, waCampaignCanOpenStep } from '@/lib/waCampaignNavigation';
import { WA_FEATURES, WaFeatureTile, WaFeatureIcon } from './waFeatureIcons';
import { WaCampaignStepper } from './WaCampaignStepper';
import { WaRecipientHeader, WaSelectionFilterChips, CornerClose, type WaSelectionFilter } from './WaRecipientHeader';
import { WhatsAppScanIcon } from '@/components/leads/cardTools/CardTools';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { generatePersonalWaVariations } from '@/lib/personalWaVariations.functions';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { OPT_OUT_FOOTER } from '../../../supabase/functions/_shared/waOptOut';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { usePersonalLanguage } from '@/i18n/personalLanguage';
import { readPersonalWaSnapshot, writePersonalWaSnapshot } from '@/lib/personalWaSnapshots';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { getPersonalWaCampaign, getPersonalWaGroups, getPersonalWaGroupDetails, getPersonalWaContacts, getPersonalWaContactDetails, launchPersonalWaCampaign, controlPersonalWaCampaign, deletePersonalWaGroup } from '@/lib/personalWhatsAppCampaign.functions';
import type { PersonalWaSendResultJob } from '@/lib/personalWaSendResult';
import { PERSONAL_WA_LIMITS, personalWaContactId } from '@/lib/personalWhatsAppCampaignPolicy';
import { ScheduledCountdown } from './ScheduledCountdown';
import { PersonalWhatsAppSubscriptionCard, usePersonalWhatsAppSetup, PERSONAL_WA_RULES_EVENT } from '@/components/profile/PersonalWhatsAppSubscriptionCard';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { DeliverySettings } from '@/components/DeliverySettings';
import { campaignPropertyPhotos, type CampaignMessageProperty } from '@/lib/campaignMessageProperty';
import { acceptsWaMedia, waMediaProblem, emptyWhatsAppActions, WA_MEDIA_TYPES, type WaCampaignMedia } from '@/lib/whatsappCampaignOptions';
import { WhatsAppRitaActions } from './WhatsAppRitaActions';
import { supabase } from '@/integrations/supabase/client';
import { extractWhatsAppNumbers } from '@/lib/waTemplateCatalog';
import { personalWaRecipientKey, type PersonalWaEntryIntent } from '@/lib/personalWhatsAppEntryPolicy';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { WhatsAppAccountIdentity } from './WhatsAppAccountIdentity';
import { WaTemplatePicker, type WaTemplateSelection } from '@/components/whatsapp/WaTemplatePicker';
import { campaignNameFromContent } from '@/lib/whatsappCampaignOptions';
import { useUserRole } from '@/hooks/useUserRole';
import { personalWaOutcomes } from '@/lib/personalWaOutcome';
import { personalWaDraftKey, personalWaDraftForEntry, readPersonalWaLocalDraft, type PersonalWaLocalDraft } from '@/lib/personalWaLocalDraft';
import { PersonalWaSendResult } from './PersonalWaSendResult';
import { PersonalWaReplyPermissions } from './PersonalWaReplyPermissions';
import { usePersonalWaGroups } from '@/hooks/usePersonalWaGroups';
import { defaultPersonalWaRepeatEngines, updatePersonalWaRepeat, type PersonalWaRepeatEngines, type PersonalWaRepeatSettings } from '@/lib/personalWaRepeatSettings';
import { BottomActionSheet } from '@/components/ui/bottom-action-sheet';
import { confirmedPersonalWaChoice, personalWaSummaryVisible, personalWaMissing, personalWaContentWarningVisible } from '@/lib/personalWaApproval';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';
import { getPersonalWaAccounts, preparePersonalWaAdditionalAccount } from '@/lib/personalWhatsAppAccounts.functions';
import { PersonalWaAccountSelector } from './PersonalWaAccountSelector';
import { isPersonalWaAccountUsable, planPersonalWaAccountTargets } from '@/lib/personalWhatsAppAccounts';
import { useSearchParams } from '@/lib/router-compat';
import { usePersonalWaGroupLists } from '@/hooks/usePersonalWaGroupLists';
import { watermarkImageFile } from '@/lib/imageWatermark';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

export function PersonalWhatsAppCampaign({ workspace: selectedWorkspace, direct, onSourceChange, backRequest = 0, onStepChange, newCampaignEntry = false, onLaunched }: { workspace: string; direct: React.ReactNode; onSourceChange?: (source: 'personal' | 'official') => void; backRequest?: number; onStepChange?: (step: number) => void; newCampaignEntry?: boolean; /** Called once a launch is accepted, with its first batch, to open the campaigns view on its card. */ onLaunched?: (batch: string) => void }) {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  // A completed additional-account checkout restores its exact account and settings continuation.
  const checkoutAccountId = searchParams.get('account');
  const checkoutSettings = searchParams.get('settings') === '1';
  const [settingsOpenRequest] = useState(checkoutSettings ? 1 : 0);
  // A personal connection belongs to this account, not an unrelated active office.
  const workspace = user?.id ?? selectedWorkspace;
  // The public group search stays open (and where it was) after leaving the step or the page.
  const [discoverOpen, setDiscoverOpenState] = useState(() => typeof window !== 'undefined' && window.localStorage.getItem('wa-discover-open') === '1');
  const setDiscoverOpen = useCallback((next: boolean | ((value: boolean) => boolean)) => setDiscoverOpenState(value => { const v = typeof next === 'function' ? next(value) : next; try { window.localStorage.setItem('wa-discover-open', v ? '1' : '0'); } catch { /* private mode */ } return v; }), []);
  // Arriving from "הוואטסאפ של ריטה" (?wa=official) opens on Rita's tab.
  const [channel, setChannel] = useState(() => searchParams.get('wa') === 'official' ? 'official' : 'personal');
  const [showResult, setShowResult] = useState(false);
  const [resultError, setResultError] = useState<string | null>(null);
  useEffect(() => { onSourceChange?.(channel === 'official' ? 'official' : 'personal'); }, [channel, onSourceChange]);
  const [personalOpenRequest, setPersonalOpenRequest] = useState(0);
  const [kind, setKind] = useState('contact');
  const [message, setMessage] = useState('');
  const [contentTouched, setContentTouched] = useState(false);
  const [contentValidationAttempted, setContentValidationAttempted] = useState(false);
  useEffect(() => { if (message.trim()) setContentTouched(true); }, [message]);
  const [selected, setSelected] = useState<string[]>([]);
  const [selectedByAccount, setSelectedByAccount] = useState<Record<string, string[]>>({});
  const [activeAccountId, setActiveAccountId] = useState<string | null>(checkoutAccountId);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [recentAll, setRecentAll] = useState(false);
  const [addingAccount, setAddingAccount] = useState(false);
  const [addInfoOpen, setAddInfoOpen] = useState(false);
  const [addInline, setAddInline] = useState(searchParams.get('add') === '1');
  const [accountsMenuOpen, setAccountsMenuOpen] = useState(false);
  const [confirm, setConfirm] = useState<'resume' | null>(null);
  const [acknowledged, setAcknowledged] = useState(true);
  const [busy, setBusy] = useState(false);
  const [batch, setBatch] = useState<string | null>(null);
  const [contactSource, setContactSource] = useState<'whatsapp' | 'excel'>('whatsapp');
  const [excelContacts, setExcelContacts] = useState<{ id: string; name: string }[]>([]);
  const [filter, setFilter] = useState('');
  const [visibleRecipientIds, setVisibleRecipientIds] = useState<string[]>([]);
  const onVisibleRecipientIds = useCallback((ids: string[]) => setVisibleRecipientIds(previous => previous.join(',') === ids.join(',') ? previous : ids), []);
  const [source, setSource] = useState('');
  // No audience tile shows as chosen until the user taps one on this visit, even when a saved draft has a source.
  const [audiencePicked, setAudiencePicked] = useState(false);
  const [contentChoice, setContentChoice] = useState('');
  const [storyAll, setStoryAll] = useState(true);
  const [storyPicked, setStoryPicked] = useState<string[]>([]);
  const [storySearch, setStorySearch] = useState('');
  const [recipientsOpen, setRecipientsOpen] = useState(false);
  const [callReady, setCallReady] = useState<boolean | null>(null);
  const [template, setTemplate] = useState<WaTemplateSelection | null>(null);
  const [paste, setPaste] = useState('');
  const campaignName = campaignNameFromContent(message);
  const [property, setProperty] = useState<CampaignMessageProperty | null>(null);
  const [actions, setActions] = useState({ ...emptyWhatsAppActions });
  const [media, setMedia] = useState<WaCampaignMedia | undefined>();
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [mediaFull, setMediaFull] = useState(false);
  const [mediaDeleteAsk, setMediaDeleteAsk] = useState(false);
  // Back in the browser closes the full-screen media, like every full-screen view.
  useEffect(() => {
    if (!mediaFull) return;
    window.history.pushState({ mediaFull: true }, '');
    const onPop = () => setMediaFull(false);
    window.addEventListener('popstate', onPop);
    // Full screen means nothing behind it scrolls.
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; window.removeEventListener('popstate', onPop); if (window.history.state?.mediaFull) window.history.back(); };
  }, [mediaFull]);
  useEffect(() => () => { if (mediaPreview) URL.revokeObjectURL(mediaPreview); }, [mediaPreview]);
  const [uploading, setUploading] = useState(false);
  const filesRef = useRef<HTMLInputElement>(null);
  const { isSuperAdmin } = useUserRole();
  const readQueue = useServerFn(getPersonalWaCampaign);
  const readGroups = useServerFn(getPersonalWaGroups);
  const readContacts = useServerFn(getPersonalWaContacts);
  const readContactDetails = useServerFn(getPersonalWaContactDetails);
  const readGroupDetails = useServerFn(getPersonalWaGroupDetails);
  const launch = useServerFn(launchPersonalWaCampaign);
  const control = useServerFn(controlPersonalWaCampaign);
  const heal = useServerFn(healPersonalWaPause);
  const healing = useRef(false);
  const client = useQueryClient();
  const readAccounts = useServerFn(getPersonalWaAccounts);
  const prepareAccount = useServerFn(preparePersonalWaAdditionalAccount);
  const accountsQuery = useQuery({ queryKey: ['personal-wa-accounts', user?.id], enabled: channel === 'personal' && !!user, queryFn: () => readAccounts(), refetchInterval: 30000 });
  const accounts = accountsQuery.data ?? [];
  const primaryAccount = accounts.find(account => !account.secondary);
  const usableAccounts = accounts.filter(account => !!account.phone && isPersonalWaAccountUsable(account));
  const resolvedAccountId = activeAccountId ?? primaryAccount?.id ?? null;
  const activeAccount = accounts.find(account => account.id === resolvedAccountId);
  const setupAccountId = activeAccount?.secondary ? activeAccount.id : undefined;
  useEffect(() => {
    if (!primaryAccount) return;
    if (!resolvedAccountId) setActiveAccountId(primaryAccount.id);
    if (!selectedAccountIds.length) setSelectedAccountIds([primaryAccount.id]);
  }, [primaryAccount?.id, resolvedAccountId, selectedAccountIds.length]);
  const changeSelected = (update: string[] | ((current: string[]) => string[])) => {
    const next = typeof update === 'function' ? update(selected) : update;
    setSelected(next);
    if (resolvedAccountId) setSelectedByAccount(current => ({ ...current, [resolvedAccountId]: next }));
  };
  const activateAccount = (accountId: string) => {
    setActiveAccountId(accountId);
    setSelected(selectedByAccount[accountId] ?? []);
    setBatch(null);
  };
  useEffect(() => {
    if (resolvedAccountId) setSelectedByAccount(current => ({ ...current, [resolvedAccountId]: selected }));
  }, [resolvedAccountId, selected]);
  const addAccount = async () => {
    setAddingAccount(true);
    try {
      const { accountId } = await prepareAccount();
      await accountsQuery.refetch();
      setActiveAccountId(accountId);
      setSelectedAccountIds(current => [...new Set([...current, accountId])]);
      setSelected([]);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'הוספת החשבון נכשלה'); }
    finally { setAddingAccount(false); }
  };
  const key = ['personal-wa-campaign', workspace, user?.id, resolvedAccountId];
  const queue = useQuery({ queryKey: key, queryFn: () => readQueue({ data: { workspace, accountId: resolvedAccountId ?? undefined } }), enabled: channel === 'personal' && !!resolvedAccountId, refetchInterval: channel === 'personal' ? 10000 : false });
  const personalSetup = usePersonalWhatsAppSetup(setupAccountId);
  const connected = personalSetup.data?.stage === 'connected';
  // The last known instance keeps the saved device lists visible on entry, before the connection check finishes.
  const instanceKey = `personal-wa-last-instance:${workspace}:${resolvedAccountId ?? 'primary'}`;
  const liveInstance = personalSetup.data?.instanceId;
  const [savedInstance] = useState(() => { try { return typeof window === 'undefined' ? null : window.localStorage.getItem(instanceKey); } catch { return null; } });
  useEffect(() => { if (liveInstance) try { window.localStorage.setItem(instanceKey, liveInstance); } catch { /* storage full */ } }, [liveInstance, instanceKey]);
  const instanceId = liveInstance ?? (personalSetup.isPending ? savedInstance : null) ?? undefined;
  const groupLists = usePersonalWaGroupLists(workspace, instanceId);
  // No device copy yet: show the saved cloud copy of the contacts right away while the live list refreshes.
  useEffect(() => {
    if (!user?.id || !instanceId || readRecipientCache('contacts', workspace, instanceId)) return;
    const key = personalWaRecipientKey('contacts', workspace, user.id, instanceId);
    void readPersonalWaSnapshot('contacts', workspace, user.id, instanceId).then(rows => { if (!rows) return; const current = client.getQueryData<unknown[]>(key); if (!current || current.length === 0) { client.setQueryData(key, rows, { updatedAt: 0 }); writeRecipientCache('contacts', workspace, instanceId, rows); } });
  }, [workspace, user?.id, instanceId]);
  const groups = usePersonalWaGroups({ workspace, user: user?.id, instance: instanceId, enabled: channel === 'personal' && (kind === 'group' || kind === 'status') && connected, read: () => readGroups({ data: { workspace, accountId: resolvedAccountId ?? undefined } }), backgroundSync: true });
  const waContacts = useQuery({ queryKey: personalWaRecipientKey('contacts', workspace, user?.id, instanceId), queryFn: async () => { const rows = await readContacts({ data: { workspace, accountId: resolvedAccountId ?? undefined } }); writeRecipientCache('contacts', workspace, instanceId, rows); return rows; }, initialData: () => readRecipientCache('contacts', workspace, instanceId), initialDataUpdatedAt: 0, enabled: channel === 'personal' && ((kind === 'contact' && source === 'whatsapp') || kind === 'status') && connected && !!instanceId, retry: 1, retryDelay: 3000, staleTime: 60000, refetchInterval: 15000, refetchOnWindowFocus: false });

  const contactIds = contactSource === 'excel' ? [] : visibleRecipientIds.filter(id => id.endsWith('@c.us')).map(id => id.split('@')[0] ?? '').filter(Boolean);
  const contactInfo = useQuery({ queryKey: ['personal-wa-contact-info', workspace, user?.id, instanceId, contactIds.join(',')], enabled: recipientsOpen && kind === 'contact' && contactIds.length > 0, staleTime: 60000, queryFn: () => loadPersonalContactInfo(workspace, contactIds) });
  const detailIds = kind === 'group' ? visibleRecipientIds.filter(id => id.endsWith('@g.us')) : [];
  const groupDetails = useQuery({ queryKey: ['personal-wa-group-details', workspace, instanceId, detailIds.join(',')], enabled: !showResult && recipientsOpen && kind === 'group' && detailIds.length > 0, staleTime: 600000, retry: false, queryFn: async () => new Map((await readGroupDetails({ data: { workspace, ids: detailIds, accountId: resolvedAccountId ?? undefined } })).map(row => [row.id, row])) });
  const [repeatEngines, setRepeatEngines] = useState<PersonalWaRepeatEngines>(defaultPersonalWaRepeatEngines);
  const [repeatOpen, setRepeatOpen] = useState(false);
  const [repeatConfirmation, setRepeatConfirmation] = useState<boolean | null>(null);
  const repeatDestination = kind === 'status' ? 'status' : 'group';
  const repeatSettings = repeatEngines[repeatDestination];
  const { enabled: repeatOn, every: repeatEvery, unit: repeatUnit, times: repeatTimes } = repeatSettings;
  const updateRepeat = (patch: Partial<PersonalWaRepeatSettings>) => setRepeatEngines(value => updatePersonalWaRepeat(value, repeatDestination, patch));
  const setRepeatOn = (enabled: boolean) => updateRepeat({ enabled });
  const setRepeatEvery = (every: number) => updateRepeat({ every });
  const setRepeatUnit = (unit: 'hours' | 'days') => updateRepeat({ unit });
  const setRepeatTimes = (times: number) => { updateRepeat({ times }); setVariationsAccepted(false); };

  function openEntry(intent: Exclude<PersonalWaEntryIntent, 'personal'>) {
    setKind(intent);
    setSelected([]);
    setBatch(null);

  }
  const [activeConversation, setActiveConversation] = useState(false);
  const [systemContacts, setSystemContacts] = useState<{ id: string; name: string; leadId?: string }[]>([]);
  const [sendNow, setSendNow] = useState(false);
  const [pendingSendNow, setPendingSendNow] = useState<boolean | null>(null);
  const [selectionFilter, setSelectionFilter] = useState<WaSelectionFilter>('all');
  const [selectionFilterOpen, setSelectionFilterOpen] = useState(false);
  const [step, setStep] = useState(0);
  // The recipients error waits for an attempt to move on, or for recipients that were chosen and then removed.
  const [recipientsTouched, setRecipientsTouched] = useState(false);
  const hadRecipients = useRef(false);
  const [reachedStep, setReachedStep] = useState(0);
  // A connection that completes while this screen is open lands on the first of the four campaign steps.
  const sawDisconnected = useRef(false);
  useEffect(() => {
    if (!personalSetup.data) return;
    if (!connected) { sawDisconnected.current = true; return; }
    if (sawDisconnected.current) { sawDisconnected.current = false; setStep(0); }
  }, [connected, personalSetup.data]);
  useEffect(() => { setReachedStep(current => Math.max(current, step)); }, [step]);
  const previousBackRequest = useRef(backRequest);
  useEffect(() => { onStepChange?.(step); }, [step, onStepChange]);
  useEffect(() => {
    const requests = backRequest - previousBackRequest.current;
    if (requests > 0) {
      if (step === 3 && !message.trim() && !media) setContentValidationAttempted(true);
      setStep(current => waCampaignStep(current, -requests));
      setRecipientsOpen(true);
    }
    previousBackRequest.current = backRequest;
  }, [backRequest, step, message, media]);
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [groupList, setGroupList] = useState('all');
  const [listNaming, setListNaming] = useState<string | null>(null);
  const [groupSort, setGroupSort] = useState<'none' | 'members' | 'recent'>('none');
  const [bulkDeleteAsk, setBulkDeleteAsk] = useState(false);
  // Member counts and photos already read stay on screen while scrolling (a new visible range never blanks them).
  const [detailCache, setDetailCache] = useState<Map<string, { photo: string | null; members: number | null }>>(() => new Map());
  const [listDeleteAsk, setListDeleteAsk] = useState(false);
  const [variationStyles, setVariationStyles] = useState<('wording' | 'angle' | 'detail')[]>(['wording']);
  const [variations, setVariations] = useState<{ base: string; texts: string[] }>({ base: '', texts: [] });
  const [variationsBusy, setVariationsBusy] = useState(false);
  const [variationsAccepted, setVariationsAccepted] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const stepperRef = useRef<HTMLDivElement>(null);
  const stepAnchorRef = useRef<HTMLDivElement>(null);
  // Content titles stick right under the steps, so the steps' live height is shared as a CSS variable.
  useEffect(() => {
    const el = stepperRef.current; const host = el?.parentElement;
    if (!el || !host || typeof ResizeObserver === 'undefined') return;
    const sync = () => { host.style.setProperty('--wa-steps-h', `${el.offsetHeight}px`); host.style.setProperty('--wa-steps-lift', '10px'); };
    sync(); const observer = new ResizeObserver(sync); observer.observe(el);
    return () => observer.disconnect();
  }, [connected, showResult]);
  const leftFirstStep = useRef(false);
  const scrollToSteps = useCallback(() => {
    const el = stepperRef.current;
    const anchor = stepAnchorRef.current;
    const content = contentRef.current;
    const main = el?.closest('main');
    if (!el || !anchor || !content || !main) return;
    leftFirstStep.current = true;
    const bar = document.getElementById('personal-wa-trial-bar');
    if (bar) bar.style.display = 'none';
    const dock = document.querySelector('.wa-campaign-send-dock')?.getBoundingClientRect().height ?? 80;
    content.style.minHeight = `${Math.max(120, main.clientHeight - el.offsetHeight - dock - 16)}px`;
    content.style.paddingBottom = `${dock + 16}px`;
    const top = anchor.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop;
    main.scrollTo({ top: Math.max(0, top), behavior: 'instant' });
  }, []);
  // The send summary opens with the source tabs scrolled out of view; scrolling up reveals them.
  useEffect(() => { if (!showResult) return; const frame = requestAnimationFrame(scrollToSteps); return () => cancelAnimationFrame(frame); }, [showResult, scrollToSteps]);
  // The trial countdown bar hides while the circles are pinned under the hero, and returns when the page is scrolled back to the tabs.
  useEffect(() => {
    const bar = document.getElementById('personal-wa-trial-bar'); const el = stepperRef.current; const main = el?.closest('main');
    if (!bar || !el || !main) return;
    const sync = () => { const pinned = (leftFirstStep.current || el.getBoundingClientRect().top - main.getBoundingClientRect().top <= 4) && main.scrollTop > 0; bar.style.display = pinned ? 'none' : ''; };
    sync(); main.addEventListener('scroll', sync, { passive: true });
    return () => { main.removeEventListener('scroll', sync); bar.style.display = ''; };
  });
  const { text: genderText } = usePersonalLanguage();
  useEffect(() => {
    if (step === 0 && !leftFirstStep.current) return;
    const frame = requestAnimationFrame(scrollToSteps);
    window.addEventListener('resize', scrollToSteps);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', scrollToSteps); };
  }, [step, connected, scrollToSteps]);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    contentRef.current?.animate([{ opacity: 0, transform: 'translateX(-28px)' }, { opacity: 1, transform: 'translateX(0)' }], { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }, [step]);
  const [draftReady, setDraftReady] = useState<string | null>(null);
  const [pickerReset, setPickerReset] = useState(0);
  const [submitted, setSubmitted] = useState<PersonalWaLocalDraft['submitted']>(null);
  const submittedQueue = useQuery({ queryKey: ['personal-wa-campaign', workspace, user?.id, 'all-accounts'], queryFn: () => readQueue({ data: { workspace } }), enabled: !!submitted, refetchInterval: submitted ? 5000 : false });
  const draftKey = user && instanceId ? personalWaDraftKey(user.id, workspace, instanceId) : null;
  const draft: PersonalWaLocalDraft = { source, kind: kind === 'group' || kind === 'status' ? kind : 'contact', message, selected, contactSource, excelContacts, systemContacts, filter, paste, repeatOn, repeatEvery, repeatUnit, repeatTimes, repeatEngines, template, property, actions, ...(media ? { media } : {}), activeConversation, batch, submitted, session: { step, reachedStep, contentChoice, contentValidationAttempted, storyAll, storyPicked, storySearch, sendNow, recipientsOpen, selectedByAccount, selectedAccountIds } };
  const followup = useCampaignFollowup(workspace, draftKey ?? `personal:${resolvedAccountId ?? 'primary'}`, 'personal_whatsapp');
  const fingerprint = JSON.stringify({ ...draft, session: null, submitted: null, batch: null });
  const sessionFingerprint = JSON.stringify(draft.session);
  useEffect(() => {
    setDraftReady(null);
    if (!draftKey) return;
    const stored = readPersonalWaLocalDraft(window.localStorage, draftKey);
    const saved = personalWaDraftForEntry(stored, newCampaignEntry);
    if (!saved && stored?.submitted) { window.localStorage.removeItem(`${draftKey}:composer`); leftFirstStep.current = false; }
    setSource(saved?.source ?? ''); setStep(saved?.submitted ? 3 : saved?.session?.step ?? (saved?.source ? (saved.kind === 'status' || saved.selected.length ? 2 : 1) : 0)); setShowResult(!!saved?.submitted); setResultError(null); setKind(saved?.kind ?? 'contact'); setMessage(saved?.message ?? ''); setSelected(saved?.selected ?? []);
    setContactSource(saved?.contactSource ?? 'whatsapp'); setExcelContacts(saved?.excelContacts ?? []); setSystemContacts(saved?.systemContacts ?? []);
    setFilter(saved?.filter ?? ''); setPaste(saved?.paste ?? ''); setRepeatEngines(saved?.repeatEngines ?? { ...defaultPersonalWaRepeatEngines(), ...(saved && (saved.kind === 'group' || saved.kind === 'status') ? { [saved.kind]: { enabled: saved.repeatOn, every: saved.repeatEvery, unit: saved.repeatUnit, times: saved.repeatTimes } } : {}) });
    setTemplate(saved?.template ?? null); setProperty(saved?.property ?? null); setActions(saved?.actions ?? { ...emptyWhatsAppActions }); setMedia(saved?.media); setActiveConversation(saved?.activeConversation ?? false); setBatch(saved?.batch ?? null); setSubmitted(saved?.submitted ?? null);
    setReachedStep(saved?.session?.reachedStep ?? saved?.session?.step ?? 0); setContentChoice(saved?.session?.contentChoice ?? ''); setContentValidationAttempted(saved?.session?.contentValidationAttempted ?? false); setStoryAll(saved?.session?.storyAll ?? true); setStoryPicked(saved?.session?.storyPicked ?? []); setStorySearch(saved?.session?.storySearch ?? ''); setSendNow(saved?.session?.sendNow ?? false);
    if (saved?.session?.selectedByAccount) setSelectedByAccount(saved.session.selectedByAccount);
    if (saved?.session?.selectedAccountIds) setSelectedAccountIds(saved.session.selectedAccountIds);
    setConfirm(null); setAcknowledged(false); setRecipientsOpen(saved?.session?.recipientsOpen ?? false); setMediaPreview(null); setDraftReady(draftKey);
  }, [draftKey]);
  useEffect(() => {
    if (!draftKey || draftReady !== draftKey) return;
    try { window.localStorage.setItem(draftKey, JSON.stringify(draft)); } catch { /* retain in-memory draft when storage is unavailable */ }
  }, [draftKey, draftReady, fingerprint, sessionFingerprint, submitted, batch]);
  useEffect(() => {
    if (!media || !user || !media.path.startsWith(`${user.id}/`)) return;
    let active = true;
    void supabase.storage.from('personal-wa-media').createSignedUrl(media.path, 3600).then(({ data }) => { if (active && data?.signedUrl) setMediaPreview(data.signedUrl); });
    return () => { active = false; };
  }, [media?.path, user?.id]);
  function revealContent() { setStep(2); }

  const pickProperty = useCallback((value: CampaignMessageProperty | null) => { setProperty(value); setBatch(null); if (!value) setMessage(''); }, []);
  // A property post to groups or a story carries at least one photo of the property, unless a file is already attached.
  const attachedFor = useRef<string | null>(null);
  useEffect(() => {
    const url = property?.image_url;
    if (!property || !url || !/^https:\/\//i.test(url) || media || (kind !== 'group' && kind !== 'status') || attachedFor.current === property.id) return;
    attachedFor.current = property.id;
    void (async () => {
      try {
        const response = await fetch(url);
        const blob = await response.blob();
        if (!response.ok || !blob.type.startsWith('image/')) return;
        const extension = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
        await uploadMedia(new File([blob], `property.${extension}`, { type: blob.type }));
      } catch { /* The post goes out as text; the broker can still attach a photo. */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [property?.id, kind, media]);
  // A property promoted with repeats: each repeat carries another photo of the property (cycling when there are fewer photos).
  const repeatPhotosRef = useRef<{ key: string; media: WaCampaignMedia[] } | null>(null);
  async function propertyRepeatPhotos(value: CampaignMessageProperty, count: number): Promise<WaCampaignMedia[] | undefined> {
    const photos = campaignPropertyPhotos(value).slice(1);
    if (!photos.length || !user || !media) return undefined;
    const key = `${value.id}:${count}:${media.path}`;
    if (repeatPhotosRef.current?.key === key) return repeatPhotosRef.current.media;
    const out: WaCampaignMedia[] = [];
    for (let index = 0; index < count; index += 1) {
      try {
        const response = await fetch(photos[index % photos.length]);
        const blob = await response.blob();
        if (!response.ok || !blob.type.startsWith('image/') || !acceptsWaMedia(blob.type, blob.size, kind === 'status')) { out.push(media); continue; }
        const extension = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
        const path = `${user.id}/${crypto.randomUUID()}.${extension}`;
        const { error } = await supabase.storage.from('personal-wa-media').upload(path, blob, { contentType: blob.type, upsert: false });
        out.push(error ? media : { path, name: `property-${index + 2}.${extension}`, mime: blob.type as WaCampaignMedia['mime'], size: blob.size });
      } catch { out.push(media); }
    }
    repeatPhotosRef.current = { key, media: out };
    return out;
  }
  async function uploadMedia(input: File) {
    const baseType = input.type.split(';')[0] ?? '';
    const typed = baseType && baseType !== input.type ? new File([input], input.name, { type: baseType }) : input;
    // Every image that leaves the system carries the TORAFF watermark.
    const file = await watermarkImageFile(typed, typed.name) as File;
    const problem = waMediaProblem(file.type, file.size, kind === 'status');
    if (!user || problem) { toast.error(problem ?? 'יש להתחבר מחדש'); return; }
    setUploading(true);
    try { const extension = file.name.split('.').pop()?.toLowerCase(); if (!extension || !/^[a-z0-9]{1,8}$/.test(extension)) throw new Error('שם הקובץ אינו תקין'); const path = `${user.id}/${crypto.randomUUID()}.${extension}`; const { error } = await supabase.storage.from('personal-wa-media').upload(path, file, { contentType: file.type, upsert: false }); if (error) throw error; setMediaPreview(URL.createObjectURL(file)); setMedia({ path, name: file.name.slice(0,200), mime: file.type as WaCampaignMedia['mime'], size: file.size }); setBatch(null); } catch { toast.error('העלאת הקובץ נכשלה'); } finally { setUploading(false); }
  }
  const contactList = source === 'system' ? systemContacts : contactSource === 'excel' ? excelContacts : (waContacts.data ?? []);
  // Every contact photo comes from the durable full-account sync, never a scroll-triggered request.
  const contactDetails = useMemo(() => ({ data: new Map((waContacts.data ?? []).map(row => [row.id, { id: row.id, name: row.name, photo: row.photo ?? null }])) }), [waContacts.data]);
  useEffect(() => {
    if (!groupDetails.data || !instanceId) return;
    const key = personalWaRecipientKey('groups', workspace, user?.id, instanceId);
    const current = client.getQueryData<RecipientRow[]>(key);
    if (!current) return;
    let changed = false;
    const next = current.map(row => { const photo = groupDetails.data?.get(row.id)?.photo; if (!photo || photo === row.photo) return row; changed = true; return { ...row, photo }; });
    if (changed) { client.setQueryData(key, next); writePersonalWaSnapshot('groups', workspace, user?.id, instanceId, next); try { localStorage.setItem(`toraff:personal-wa-groups:${user?.id}:${workspace}:${instanceId}`, JSON.stringify(next)); } catch { /* optional device cache */ } }
  }, [groupDetails.data, instanceId, workspace, user?.id, client]);
  useEffect(() => {
    if (!groupDetails.data?.size) return;
    setDetailCache(previous => { const next = new Map(previous); for (const [id, row] of groupDetails.data!) next.set(id, { photo: row.photo, members: row.members }); return next; });
  }, [groupDetails.data]);
  useEffect(() => { setDetailCache(new Map()); }, [instanceId]);
  // Sorting by members reads the counts not yet seen, 40 groups at a time, only after that sort is picked.
  useEffect(() => {
    if (groupSort !== 'members' || kind !== 'group' || !workspace) return;
    const missing = (groups.data ?? []).filter(row => !row.archived && !detailCache.has(row.id)).map(row => row.id).slice(0, 40);
    if (!missing.length) return;
    let live = true;
    void readGroupDetails({ data: { workspace, ids: missing, accountId: resolvedAccountId ?? undefined } }).then(rows => {
      if (!live) return;
      setDetailCache(previous => { const next = new Map(previous); for (const id of missing) { const row = rows.find(item => item.id === id); next.set(id, { photo: row?.photo ?? null, members: row?.members ?? null }); } return next; });
    }, () => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupSort, kind, workspace, groups.data, detailCache.size, resolvedAccountId]);
  // Recently joined groups (joined through the group finder), newest first, matched by name.
  const joinedOrder = useQuery({ queryKey: ['wa-joined-order', workspace], enabled: groupSort === 'recent' && !!workspace, staleTime: 60000, queryFn: async () => {
    const { data } = await supabase.from('wa_group_discoveries').select('title, joined_at').eq('workspace_owner_id', workspace).eq('status', 'joined').order('joined_at', { ascending: false }).limit(500);
    return (data ?? []).map(row => (decodeName(String(row.title ?? '')) ?? '').trim()).filter(Boolean);
  } });
  async function loadExcel(file: File) {
    try {
      const XLSX = await import('xlsx');
      const book = XLSX.read(await file.arrayBuffer());
      const sheet = book.Sheets[book.SheetNames[0] ?? ''];
      const rows = sheet ? XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false }) : [];
      const seen = new Map<string, string>();
      for (const row of rows) {
        const cells = (Array.isArray(row) ? row : []).map(cell => String(cell ?? '').trim());
        const phoneIndex = cells.findIndex(cell => personalWaContactId(cell));
        if (phoneIndex < 0) continue;
        const id = personalWaContactId(cells[phoneIndex]);
        if (!id) continue;
        const name = cells.find((cell, i) => i !== phoneIndex && cell && !/^[\d\s+()-]+$/.test(cell)) ?? cells[phoneIndex] ?? id;
        if (!seen.has(id)) seen.set(id, name.slice(0, 200));
      }
      const list = [...seen].map(([id, name]) => ({ id, name }));
      setExcelContacts(list); setSelected([]); setBatch(null);
      if (list.length) toast.success(`נטענו ${list.length} אנשי קשר מהקובץ`); else toast.error('לא נמצאו בקובץ מספרי נייד ישראליים');
    } catch { toast.error('לא ניתן לקרוא את הקובץ. יש להעלות קובץ Excel או CSV'); }
  }
  const limits = queue.data?.limits ?? [];
  const paused = limits.some(limit => limit.paused);
  // A safety pause clears itself quietly (connection check, stuck sends closed), so sending never stays stuck.
  useEffect(() => {
    if (!paused || healing.current || limits.every(limit => !limit.paused || (limit as { pause_reason?: string | null }).pause_reason === 'user_paused')) return;
    healing.current = true;
    void heal({ data: { workspace, accountId: resolvedAccountId ?? undefined } }).then(() => client.invalidateQueries({ queryKey: key })).catch(() => {}).finally(() => { setTimeout(() => { healing.current = false; }, 30000); });
  }, [paused, limits, heal, workspace, resolvedAccountId, client, key]);
  const jobs = queue.data?.jobs ?? [];
  // An empty, unpaused queue sends right away; with messages waiting, the switch lets the user jump the queue.
  const queueIdle = queue.isSuccess && !paused && !jobs.some(job => job.status === 'pending' || job.status === 'processing');
  const immediateSend = queueIdle || sendNow;
  const completionJobs = submitted ? (submittedQueue.data?.jobs ?? []) : jobs;
  const resultJobs = completionJobs.filter(job => submitted?.batches.includes(job.batch ?? '') || job.batch === batch);
  const resultPhotos = useQuery({ queryKey: ['personal-wa-result-photos', workspace, resultJobs.map(job => `${job.instanceId}:${job.targetRef}`).join(',')], enabled: showResult && resultJobs.length > 0 && accounts.length > 0, staleTime: 600000, retry: false, queryFn: async () => {
    const photos = new Map<string, string | null>();
    for (const account of accounts) {
      const targets = [...new Set(resultJobs.filter(job => job.instanceId === account.instanceId).map(job => job.targetRef).filter((id): id is string => !!id))];
      for (const id of targets.slice(0, 25)) {
        const cached = account.instanceId === instanceId ? groupDetails.data?.get(id)?.photo ?? contactDetails.data?.get(id)?.photo : null;
        if (cached) { photos.set(`${account.instanceId}:${id}`, cached); continue; }
        try {
          const rows = /@g\.us$/.test(id) ? await readGroupDetails({ data: { workspace, ids: [id], accountId: account.id } }) : /@c\.us$/.test(id) ? await readContactDetails({ data: { workspace, ids: [id], accountId: account.id } }) : [];
          photos.set(`${account.instanceId}:${id}`, rows[0]?.photo ?? null);
        } catch { /* Missing/private photos never block the result. */ }
      }
    }
    return photos;
  } });
  const pending = jobs.filter(job => job.status === 'pending' || job.status === 'processing').sort((a, b) => a.scheduled.localeCompare(b.scheduled));
  function clearComposer() { setSource(''); setKind('contact'); setMessage(''); setContentTouched(false); setSelected([]); setSystemContacts([]); setExcelContacts([]); setContactSource('whatsapp'); setFilter(''); setPaste(''); setMedia(undefined); setMediaPreview(null); setTemplate(null); setProperty(null); setActions({ ...emptyWhatsAppActions }); setActiveConversation(false); setRepeatEngines(defaultPersonalWaRepeatEngines()); setBatch(null); setPickerReset(value => value + 1); }
  // A group that refuses posts can be deleted from the whole system: every list, the monitor, and every waiting or scheduled send.
  const [deleteGroupAsk, setDeleteGroupAsk] = useState<PersonalWaSendResultJob | null>(null);
  const [deletingGroup, setDeletingGroup] = useState(false);
  const deleteGroupFn = useServerFn(deletePersonalWaGroup);
  const bulkDelete = async () => {
    const ids = selected.filter(id => /@g\.us$/.test(id));
    if (!ids.length || !workspace) return;
    setDeletingGroup(true);
    try {
      const list = groupLists.lists.find(row => row.id === groupList);
      if (list) { await groupLists.setGroups(list.id, list.group_ids.filter(id => !ids.includes(id))); toast.success(`${ids.length} קבוצות הוסרו מהרשימה`); }
      else {
        const account = accounts.find(row => row.id === resolvedAccountId);
        for (const chat of ids) await deleteGroupFn({ data: { workspace, ...(account?.secondary ? { accountId: account.id } : {}), chat, reason: null } });
        toast.success(`${ids.length} קבוצות נמחקו מהמערכת`);
        void client.invalidateQueries();
      }
      setSelected(current => current.filter(id => !ids.includes(id)));
      setBulkDeleteAsk(false);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'המחיקה נכשלה'); }
    finally { setDeletingGroup(false); }
  };
  const confirmDeleteGroup = async () => {
    const job = deleteGroupAsk; if (!job?.targetRef || !workspace) return;
    const account = accounts.find(row => row.instanceId === job.instanceId);
    setDeletingGroup(true);
    try {
      const result = await deleteGroupFn({ data: { workspace, ...(account?.secondary ? { accountId: account.id } : {}), chat: job.targetRef, reason: job.error?.slice(0, 60) ?? null } });
      toast.success(result.cancelled ? `הקבוצה ${job.target} נמחקה ו־${result.cancelled} שליחות ממתינות בוטלו` : `הקבוצה ${job.target} נמחקה מכל המערכת`);
      setSelected(current => current.filter(id => id !== job.targetRef));
      setDeleteGroupAsk(null);
      void client.invalidateQueries();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'מחיקת הקבוצה נכשלה'); }
    finally { setDeletingGroup(false); }
  };
  const launchedRef = useRef<string[]>([]);
  const multiLaunchRef = useRef<{ fingerprint: string; batches: Record<string, { launch: string; repeat: string[] }> }>({ fingerprint: '', batches: {} });
  const notifiedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const batches = launchedRef.current;
    if (!batches.length) return;
    for (const row of personalWaOutcomes(completionJobs, batches, notifiedRef.current)) {
      notifiedRef.current.add(row.id);
      if (row.outcome === 'sent') toast.success(`ההודעה אל ${row.target} התקבלה בוואטסאפ`);
      else toast.error(`השליחה אל ${row.target} נכשלה: ${row.reason}`, { duration: 15000 });
    }
  }, [queue.data, submittedQueue.data, submitted]);
  const maxLength = kind === 'status' ? 500 : 4000;
  const generateVariations = useServerFn(generatePersonalWaVariations);
  const variationsValid = variations.base === message && variations.texts.length === repeatTimes - 1 && variations.texts.every(text => text.trim());
  async function makeVariations() {
    if (kind !== 'group' && kind !== 'status') return;
    setVariationsBusy(true);
    try { const result = await generateVariations({ data: { workspace, message, count: Math.min(9, Math.max(1, repeatTimes - 1)), kind, styles: variationStyles } }); setVariations({ base: message, texts: result.variations }); setVariationsAccepted(false); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'הפקת הניסוחים נכשלה'); }
    finally { setVariationsBusy(false); }
  }
  const stepLabels = ['יעד', 'נמענים', 'תוכן', 'שליחה'];
  const summaryVisible = personalWaSummaryVisible(step);
  const selectedCount = (accountId: string) => accountId === resolvedAccountId ? selected.length : (selectedByAccount[accountId] ?? []).length;
  // The campaign sends from every existing account that has recipients, including the one on screen,
  // so a stale account id from a saved draft can never hide the continue button.
  const knownAccountIds = [...new Set([...selectedAccountIds, ...(resolvedAccountId ? [resolvedAccountId] : [])])].filter(id => accounts.some(account => account.id === id));
  const withRecipients = knownAccountIds.filter(id => selectedCount(id) > 0);
  const campaignAccountIds = kind === 'status' ? (knownAccountIds.filter(id => selectedAccountIds.includes(id)).length ? knownAccountIds.filter(id => selectedAccountIds.includes(id)) : resolvedAccountId ? [resolvedAccountId] : []) : withRecipients.length ? withRecipients : resolvedAccountId ? [resolvedAccountId] : [];
  const selectedTotal = campaignAccountIds.reduce((sum, accountId) => sum + selectedCount(accountId), 0);
  const ownAccountSources = campaignAccountIds.length <= 1 || source === 'whatsapp' || source === 'group' || source === 'status';
  const allAccountRecipientsReady = kind === 'status' ? (storyAll || storyPicked.length > 0) : campaignAccountIds.length > 0 && campaignAccountIds.every(accountId => selectedCount(accountId) > 0 && selectedCount(accountId) <= PERSONAL_WA_LIMITS.batch);
  const destinationHint = source === 'group' ? 'קבוצות' : source === 'status' ? 'סטורי' : source === 'system' ? 'לקוחות' : source ? 'אנשי קשר' : null;
  const contentLabels: Record<string, string> = { free: 'הודעה חופשית', property: 'קידום נכס', recorded: 'מוקלטת', drafts: 'טיוטה', sent: 'הודעה שנשלחה' };
  const recipientsHint = kind === 'status' ? (storyAll ? 'כולם' : storyPicked.length ? String(storyPicked.length) : null) : selectedTotal ? String(selectedTotal) : null;
  const recipientsMissing = !!source && !allAccountRecipientsReady;
  useEffect(() => { setRecipientsTouched(false); hadRecipients.current = allAccountRecipientsReady; }, [source, kind]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (allAccountRecipientsReady) hadRecipients.current = true; else if (hadRecipients.current) setRecipientsTouched(true); }, [allAccountRecipientsReady]);
  const recipientsError = recipientsMissing && recipientsTouched ? (kind === 'status' ? 'יש לבחור מי יראה את הסטורי' : source === 'group' ? 'יש לבחור לפחות קבוצה אחת' : source === 'system' ? 'יש לבחור לפחות לקוח אחד' : 'יש לבחור לפחות איש קשר אחד') : null;
  const stepHints = [destinationHint, source ? recipientsHint : null, contentLabels[contentChoice] ?? null, null];
  const stepErrors = [null, recipientsError, null, null];
  const totalMessages = (kind === 'status' ? campaignAccountIds.length : selectedTotal) * (repeatOn && kind !== 'contact' ? repeatTimes : 1);
  // Content counts as done only after at least one recipient: clearing them returns it to an unseen step.
  // A recorded message is ready only once a recording was created or chosen; typed script text alone is not.
  const contentReady = contentChoice === 'recorded' ? !!media?.mime.startsWith('audio/') : !!(message.trim() || media);
  const stepDone = [!!source, !!source && allAccountRecipientsReady, !!source && allAccountRecipientsReady && contentReady, false];
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const requiredReady = waCampaignRequiredReady(source, selectedTotal, kind === 'status', message, !!media) && contentReady && allAccountRecipientsReady && ownAccountSources;
  const advance = () => setStep(current => waCampaignStep(current, 1));
  // Back always goes one step back. Next appears only for a step already seen whose minimum is met,
  // and never on recipients, where the green continue button already moves forward.
  const prevStep = step > 0 ? () => { scrollToSteps(); setRecipientsOpen(true); setStep(current => waCampaignStep(current, -1)); } : undefined;
  const nextAllowed = step < 3 && step !== 1 && reachedStep > step && (step === 2 ? !!contentChoice : waCampaignCanOpenStep(step, step + 1, stepDone));
  const nextStep = nextAllowed ? () => { scrollToSteps(); setRecipientsOpen(true); setStep(current => waCampaignStep(current, 1)); } : undefined;
  const openConfirmation = (action: 'resume') => { setAcknowledged(true); setConfirm(action); };
  async function setControl(action: 'pause' | 'resume' | 'cancel') {
    setBusy(true);
    let retry = false;
    try { await control({ data: { workspace, action, acknowledged, accountId: resolvedAccountId ?? undefined } }); await Promise.all([client.invalidateQueries({ queryKey: key }), client.invalidateQueries({ queryKey: ['wa-group-monitor', workspace] })]); setConfirm(null); if (action === 'resume') { toast.success('השליחה חודשה'); retry = showResult && !!resultError; } }
    catch (error) { toast.error(error instanceof Error ? error.message : 'הפעולה נכשלה'); }
    finally { setBusy(false); }
    // After a resume from the send summary, the same campaign is sent again (same batch, so nothing is sent twice).
    if (retry) void submit(true);
  }
  async function submit(ack = acknowledged) {
    if (!requiredReady || !ack || busy || (kind !== 'group' && kind !== 'status' && kind !== 'contact')) return;
    const selections = campaignAccountIds.map(accountId => ({ accountId, targetIds: kind === 'status' ? ['status'] : accountId === resolvedAccountId ? selected : (selectedByAccount[accountId] ?? []) }));
    const planned = kind === 'status' ? { plans: selections, duplicateTargetIds: [] } : planPersonalWaAccountTargets(selections);
    if (planned.duplicateTargetIds.length) {
      toast.error('אותו נמען נבחר ביותר מחשבון אחד. יש להשאיר כל נמען בחשבון אחד בלבד');
      setConfirm(null);
      return;
    }
    setBusy(true); setShowResult(true); setResultError(null); setStep(3);
    try {
      if (paused) await heal({ data: { workspace, accountId: resolvedAccountId ?? undefined } }).catch(() => null);
      await followup.persist();
      const allBatches: string[] = [];
      let expected = 0;
      let accepted = 0; let failed = 0; let waiting = 0;
      const multi = planned.plans.length > 1;
      const launchFingerprint = JSON.stringify({ fingerprint, selections });
      if (multi && multiLaunchRef.current.fingerprint !== launchFingerprint) multiLaunchRef.current = { fingerprint: launchFingerprint, batches: {} };
      for (const plan of planned.plans) {
        const isActive = plan.accountId === resolvedAccountId;
        const savedLaunch = multi ? multiLaunchRef.current.batches[plan.accountId] : undefined;
        const launchId = isActive ? batch ?? savedLaunch?.launch ?? crypto.randomUUID() : savedLaunch?.launch ?? crypto.randomUUID();
        if (isActive) setBatch(launchId);
        const targets = kind === 'status' ? [{ id: 'status', name: 'סטורי' }] : await (async () => {
          if (kind === 'group') {
            const rows = await readGroups({ data: { workspace, accountId: plan.accountId } });
            return rows.filter(target => plan.targetIds.includes(target.id)).map(target => ({ id: target.id, name: target.name }));
          }
          if (source === 'whatsapp') {
            const rows = await readContacts({ data: { workspace, accountId: plan.accountId } });
            return rows.filter(target => plan.targetIds.includes(target.id));
          }
          return contactList.filter(target => plan.targetIds.includes(target.id));
        })();
        if (targets.length !== plan.targetIds.length) throw new Error('חלק מהנמענים כבר לא זמינים באחד החשבונות. יש לרענן את הרשימה ולבחור מחדש');
        const repeatBatches = savedLaunch?.repeat ?? Array.from({ length: Math.min(9, Math.max(1, repeatTimes - 1)) }, () => crypto.randomUUID());
        const repeatPhotos = repeatOn && kind !== 'contact' && property && media?.name.startsWith('property.') ? await propertyRepeatPhotos(property, repeatBatches.length) : undefined;
        const repeat = repeatOn && kind !== 'contact' ? { engine: kind, everyHours: Math.max(1, Math.round(repeatEvery)) * (repeatUnit === 'days' ? 24 : 1), batches: repeatBatches, ...(variationsValid ? { variations: variations.texts } : {}), ...(repeatPhotos ? { media: repeatPhotos } : {}) } : undefined;
        if (multi) multiLaunchRef.current.batches[plan.accountId] = { launch: launchId, repeat: repeat?.batches ?? [] };
        const outcome = await launch({ data: { workspace, accountId: plan.accountId, batch: launchId, kind, targets, message, campaignName, acknowledged: true, ...(kind !== 'status' ? { followup: followup.value } : {}), ...(immediateSend ? { immediate: true } : {}), ...(media ? { media } : {}), ...(repeat ? { repeat } : {}), ...(kind === 'status' && !storyAll ? { statusParticipants: storyPicked.filter(id => id.endsWith('@c.us')), statusGroups: storyPicked.filter(id => id.endsWith('@g.us')) } : {}) } });
        accepted += outcome.accepted; failed += outcome.failed; waiting += outcome.pending;
        allBatches.push(launchId, ...(repeat?.batches ?? []));
        expected += targets.length * (1 + (repeat?.batches.length ?? 0));
      }
      launchedRef.current = [...launchedRef.current, ...allBatches];
      // Opened for a property: the campaign is linked to it, so the property card counts and lists it.
      void recordListingCampaign({ listingId: listingFromUrl(), workspace, channel: `personal_${kind}`, batches: allBatches, name: campaignName || null });
      setSubmitted({ batches: allBatches, expected, fingerprint });
      setConfirm(null);
      await client.invalidateQueries({ queryKey: ['personal-wa-campaign', workspace] });
      if (immediateSend) {
        if (accepted > 0) toast.success(`וואטסאפ אישר ${accepted} הודעות`);
        if (failed > 0) toast.error(`${failed} הודעות לא נשלחו. הפרטים בסיכום השליחה`);
        if (waiting > 0) toast.info(`${waiting} הודעות עדיין לא נשלחו וממתינות לקצב החשבון`);
      } else toast.info('הקמפיין נוסף לתור בכל החשבונות שנבחרו');
      await client.invalidateQueries({ queryKey: ['personal-wa-campaign-cards', workspace] });
      await client.invalidateQueries({ queryKey: ['sidebar-counts'] });
      if (allBatches[0]) onLaunched?.(allBatches[0]);
    } catch (error) { const detail = error instanceof Error ? error.message : 'השליחה נעצרה. בדקו את החיבור ואת תור הוואטסאפ'; setResultError(detail); toast.error(detail); await client.invalidateQueries({ queryKey: ['personal-wa-campaign', workspace] }); }
    finally { setBusy(false); }
  }
  // Recipient selection stays above content and repeat settings in every mode.
  const [ivrMode, setIvrMode] = useState(false);
  const [ivrReady, setIvrReady] = useState(false);
  useEffect(() => {
    const onAction = (e: Event) => setIvrMode((e as CustomEvent<string>).detail === 'ivr');
    const onReady = (e: Event) => setIvrReady((e as CustomEvent<boolean>).detail === true);
    window.addEventListener(RITA_ACTION_EVENT, onAction); window.addEventListener('toraff:wa-ivr-ready', onReady);
    return () => { window.removeEventListener(RITA_ACTION_EVENT, onAction); window.removeEventListener('toraff:wa-ivr-ready', onReady); };
  }, []);
  const allGroups = groups.data ?? [];
  const mainGroups = allGroups.filter(row => !row.archived);
  const activeGroupList = groupLists.lists.find(list => list.id === groupList) ?? null;
  const archivedGroups = allGroups.filter(row => row.archived);
  const listRows = kind === 'group' ? mainGroups : contactList;
  const matches = (row: RecipientRow) => { if (selectionFilter === 'selected' && !selected.includes(row.id)) return false; if (selectionFilter === 'unselected' && selected.includes(row.id)) return false; const info = contactInfo.data?.get(row.id.split('@')[0] ?? ''); const detail = contactDetails.data?.get(row.id); const lists = kind === 'group' ? groupLists.lists.filter(list => list.group_ids.includes(row.id)).map(list => list.name).join(' ') : ''; return personalWaRecipientMatches(row, filter, [info?.name, info?.detail, detail?.name, lists].filter(Boolean).join(' ')); };
  const sortGroups = (rows: RecipientRow[]) => {
    if (kind !== 'group' || groupSort === 'none') return rows;
    if (groupSort === 'members') return [...rows].sort((a, b) => (detailCache.get(b.id)?.members ?? -1) - (detailCache.get(a.id)?.members ?? -1));
    const order = joinedOrder.data ?? [];
    const rank = (row: RecipientRow) => { const index = order.indexOf(row.name.trim()); return index < 0 ? Number.MAX_SAFE_INTEGER : index; };
    return [...rows].sort((a, b) => rank(a) - rank(b));
  };
  // Recent recipients first: the latest targets this account sent to, newest first.
  const recentRows = (() => { if (kind !== 'group' && kind !== 'contact') return []; const pattern = kind === 'group' ? /@g\.us$/ : /@c\.us$/; const ids = [...new Set(jobs.map(job => job.targetRef).filter((id): id is string => !!id && pattern.test(id)))]; return ids.flatMap(id => listRows.find(row => row.id === id) ?? []); })();
  const renderRow = (row: RecipientRow) => <label key={row.id} className="flex min-w-0 items-center gap-3 min-h-16 py-2"><Checkbox checked={selected.includes(row.id)} onCheckedChange={checked => { changeSelected(values => checked === true ? [...new Set([...values, row.id])] : values.filter(id => id !== row.id)); setBatch(null); }} />{kind === 'contact' ? <PersonalContactRow name={row.name} photo={row.photo ?? null} id={row.id} info={contactInfo.data?.get(row.id.split('@')[0] ?? '')} details={contactDetails.data?.get(row.id)} /> : <PersonalGroupRow name={row.name} photo={row.photo ?? null} detail={groupDetails.data?.get(row.id) ?? detailCache.get(row.id)} />}</label>;
  const visibleGroupRows = (kind === 'group' ? (archivedOpen ? archivedGroups : activeGroupList ? allGroups.filter(row => activeGroupList.group_ids.includes(row.id)) : listRows) : []).filter(matches);
  const pickAudience = (feature: 'contacts' | 'groups' | 'story' | 'clients') => {
    setAudiencePicked(true);
    const value = feature === 'contacts' ? 'whatsapp' : feature === 'groups' ? 'group' : feature === 'story' ? 'status' : 'system';
    // Picking the same audience again only returns to its list; what was marked stays marked.
    if (feature === audienceFeature) { setRecipientsOpen(true); setStep(1); return; }
    setSource(value); setContentValidationAttempted(false); setSelected([]); setMedia(undefined); setBatch(null); setContactSource('whatsapp'); openEntry(value === 'group' ? 'group' : value === 'status' ? 'status' : 'contact'); setFilter(''); setRecipientsOpen(true); setArchivedOpen(false);
    setStep(1); setStoryAll(true); setStoryPicked([]); setStorySearch('');
  };
  // Arriving from the monitoring page: open the groups list straight away, with the groups just joined already marked.
  const entryHandled = useRef(false);
  const joinedNames = searchParams.get('joined');
  const entryListId = searchParams.get('list');
  const entryListName = searchParams.get('saveList');
  useEffect(() => {
    if (entryHandled.current || searchParams.get('kind') !== 'group' || !draftKey || draftReady !== draftKey) return;
    if ((joinedNames || entryListId) && !groups.data) return;
    if (entryListId && !groupLists.loaded) return;
    entryHandled.current = true;
    pickAudience('groups');
    const known = new Set((groups.data ?? []).map(row => row.id));
    // A saved list picked on the monitoring page: that list, with its groups marked.
    const list = entryListId ? groupLists.lists.find(row => row.id === entryListId) : undefined;
    if (list) {
      const ids = list.group_ids.filter(id => known.has(id));
      window.setTimeout(() => { setGroupList(list.id); if (ids.length) changeSelected(ids); }, 0);
    }
    if (joinedNames) {
      const names = joinedNames.split('|').map(name => name.trim()).filter(Boolean);
      const ids = (groups.data ?? []).filter(row => names.includes(row.name.trim())).map(row => row.id);
      if (ids.length) window.setTimeout(() => changeSelected(ids), 0);
      // Groups just joined, named on the monitoring page: saved as a list for the next campaigns.
      if (ids.length && entryListName?.trim()) void groupLists.save(entryListName, ids).then(() => toast.success(`הרשימה "${entryListName.trim()}" נשמרה`), () => toast.error('שמירת הרשימה נכשלה'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey, draftReady, groups.data, joinedNames, entryListId, groupLists.loaded]);
  const audienceFeature = source === 'whatsapp' || source === 'excel' || source === 'paste' ? 'contacts' : source === 'group' ? 'groups' : source === 'status' ? 'story' : source === 'system' ? 'clients' : null;
  const audienceUi = <div role="group" aria-label="למי שולחים?" className="space-y-3">
    <p className="text-center text-[17px] font-bold">למי שולחים?</p>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {(['contacts', 'groups', 'story', 'clients'] as const).map(feature => <WaFeatureTile key={feature} feature={feature} active={audiencePicked && audienceFeature === feature} onClick={() => pickAudience(feature)} />)}
    </div>
  </div>;
  const storyRows = [...(groups.data ?? []).filter(group => !group.archived).map(group => ({ id: group.id, name: group.name, group: true, photo: group.photo ?? null })), ...(waContacts.data ?? []).map(contact => ({ id: contact.id, name: contact.name, group: false, photo: contact.photo ?? null }))];
  const storyContactCount = (waContacts.data ?? []).length;
  const storyQuery = storySearch.trim().toLowerCase();
  const storyVisible = storyRows.filter(row => personalWaRecipientMatches(row, storyQuery));
  const storyAudienceUi = <div role="region" aria-label="מי יראה את הסטורי" className="space-y-3 pt-[5px]">
    <WaRecipientHeader feature="story" title="מי יראה את הסטורי?" searchable={!storyAll} search={storySearch} onSearch={setStorySearch} searchLabel="חיפוש קבוצות ואנשי קשר" />
    <div className="grid grid-cols-2 gap-2">
      {[{ all: true, label: `כל אנשי הקשר${storyContactCount ? ` (${storyContactCount.toLocaleString('he-IL')})` : ''}` }, { all: false, label: storyPicked.length ? `נבחרים בלבד (${storyPicked.length.toLocaleString('he-IL')})` : 'נבחרים בלבד' }].map(option => <Button key={option.label} type="button" variant="outline" aria-pressed={storyAll === option.all} onClick={() => setStoryAll(option.all)} className={`h-auto min-h-11 gap-1 px-3 py-2 text-sm font-semibold ${storyAll === option.all ? '!border-success !bg-success/10 !text-foreground' : 'border-border text-muted-foreground'}`}>{storyAll === option.all && <Check className="h-4 w-4 shrink-0 text-success" />}{option.label}</Button>)}
    </div>
    {!storyAll && <>
      {storyVisible.length > 0 && <label className="flex items-center gap-2 text-sm"><Checkbox checked={storyVisible.every(row => storyPicked.includes(row.id))} onCheckedChange={checked => setStoryPicked(previous => checked === true ? [...new Set([...previous, ...storyVisible.map(row => row.id)])] : previous.filter(id => !storyVisible.some(row => row.id === id)))} />בחירת כל המוצגים ({storyVisible.length})</label>}
      <div>{(storyVisible.length === 0 && (groups.isFetching || waContacts.isFetching)) ? <p role="status" className="py-2 text-sm text-muted-foreground">טוען קבוצות ואנשי קשר…</p> : storyVisible.length === 0 ? <div className="space-y-2 py-2 text-sm text-muted-foreground"><p>{storyQuery ? 'לא נמצאו תוצאות לחיפוש' : 'הרשימות עדיין אינן זמינות'}</p><Button type="button" variant="outline" onClick={() => { void groups.refetch(); void waContacts.refetch(); }}>רענון הרשימות</Button></div> : <WaRecipientList rows={storyVisible} label="רשימת צופי סטורי" renderRow={row => <label key={row.id} className="flex min-w-0 items-center gap-2 py-1.5 text-sm"><Checkbox checked={storyPicked.includes(row.id)} onCheckedChange={checked => setStoryPicked(previous => checked === true ? [...new Set([...previous, row.id])] : previous.filter(id => id !== row.id))} />{row.group ? <PersonalGroupRow name={row.name} photo={row.photo} detail={undefined} /> : <PersonalContactRow name={row.name} photo={row.photo} id={row.id} info={undefined} details={contactDetails.data?.get(row.id)} />}</label>} />}</div>
    </>}
  </div>;
  // WhatsApp scan icon: opens the public group search; while open it carries an X to close it again.
  const globeButton = <Button type="button" variant="ghost" size="icon" aria-label={discoverOpen ? 'סגירת איתור קבוצות' : 'איתור קבוצות חדשות'} title={discoverOpen ? 'סגירה' : 'איתור קבוצות חדשות'} aria-expanded={discoverOpen} className="wa-bare-icon relative h-10 w-10" onClick={() => setDiscoverOpen(value => !value)}><WhatsAppScanIcon className="h-6 w-6 text-[#25D366]" />{discoverOpen && <CornerClose />}</Button>;
  const recipientsUi = <div id="personal-wa-recipients" role="region" aria-label={kind === 'group' ? 'בחירת קבוצות' : 'בחירת נמענים'} className="space-y-3 pt-[5px]">
      {source === 'excel' && <label className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-border p-3 text-sm"><FileSpreadsheet className="h-5 w-5" />העלאת Excel / CSV<input type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={event => { const file = event.target.files?.[0]; if (file) void loadExcel(file).then(() => setRecipientsOpen(true)); event.target.value = ''; }} /></label>}
      {source === 'paste' && <div className="space-y-2"><Textarea aria-label="הדבקת מספרים" value={paste} onChange={event => setPaste(event.target.value)} placeholder="הדביקו מספרי וואטסאפ" /><Button variant="outline" onClick={() => { const list = extractWhatsAppNumbers(paste).map(phone => ({ id: `${phone}@c.us`, name: phone })); setExcelContacts(list); setSelected(list.slice(0, PERSONAL_WA_LIMITS.batch).map(row => row.id)); setBatch(null); }}>חילוץ מספרים</Button></div>}
        {source === 'system' ? <WaAudiencePanel key={selectedWorkspace} initialSelection={systemContacts.flatMap(target => target.leadId ? [target.leadId] : [])} onApply={targets => { setSystemContacts(targets); setSelected(targets.map(target => target.id)); setBatch(null); if (targets.length) setStep(2); }} /> : <>
        {kind === 'group' && discoverOpen && <>
          <div className="grid min-w-0 grid-cols-[2.5rem_minmax(0,1fr)_2.5rem] items-center gap-1">
            <div className="flex justify-start"><Button type="button" variant="ghost" size="icon" aria-label="קיבוץ חיפוש הקבוצות" title="קיבוץ" className="wa-bare-icon h-10 w-10" onClick={() => setDiscoverOpen(false)}><ChevronDown className="h-5 w-5 rotate-180" /></Button></div>
            <h2 className="flex min-w-0 items-center justify-center gap-2 text-center text-lg font-bold"><WhatsAppIcon className="h-6 w-6 shrink-0 text-[#25D366]" /><span className="min-w-0 truncate">חיפוש קבוצות ציבוריות בוואטסאפ</span></h2>
            <div className="flex justify-end">{globeButton}</div>
          </div>
          <WaGroupDiscovery inline workspace={workspace} onJoined={() => void groups.refetch()} />
        </>}
        <WaRecipientHeader feature={kind === 'group' ? 'groups' : 'contacts'} title={kind === 'group' ? 'בחירת קבוצות להפצה' : <>בחירה מ <span className="tabular-nums">{listRows.length.toLocaleString('he-IL')}</span> אנשי קשר</>}
          row={kind === 'group' ? <>
            <Select value={archivedOpen ? 'archived' : groupList} onValueChange={value => { if (value === '__new') { setArchivedOpen(false); setGroupList('all'); setListNaming(''); } else if (value === 'archived') { setArchivedOpen(true); setGroupList('all'); } else { setArchivedOpen(false); setGroupList(value); } setListDeleteAsk(false); }}>
              <SelectTrigger aria-label="רשימת הקבוצות" className="h-11 min-w-0 flex-1 text-base"><SelectValue /></SelectTrigger>
              <SelectContent dir="rtl">
                <SelectItem value="all">כל הקבוצות ({mainGroups.length.toLocaleString('he-IL')})</SelectItem>
                {archivedGroups.length > 0 && <SelectItem value="archived">ארכיון ({archivedGroups.length.toLocaleString('he-IL')})</SelectItem>}
                {groupLists.lists.map(list => <SelectItem key={list.id} value={list.id}>{list.name} ({list.group_ids.length.toLocaleString('he-IL')})</SelectItem>)}
                <SelectItem value="__new"><span className="flex items-center gap-1.5 text-success"><Plus className="h-4 w-4" />רשימה חדשה</span></SelectItem>
              </SelectContent>
            </Select>
            {activeGroupList && !listDeleteAsk && <Button type="button" variant="ghost" size="icon" aria-label={`מחיקת הרשימה ${activeGroupList.name}`} title="מחיקת הרשימה" className="h-10 w-10 text-muted-foreground" onClick={() => setListDeleteAsk(true)}><Trash2 className="h-5 w-5" /></Button>}
          </> : undefined}
          leading={(selected.length > 0 || kind === 'group') ? <div className="flex items-center gap-1">
            {selected.length > 0 && kind !== 'group' && <Checkbox aria-label={kind === 'contact' ? 'בחירת כל אנשי הקשר' : 'בחירת כל הקבוצות'} checked={listRows.length > 0 && listRows.every(row => selected.includes(row.id))} onCheckedChange={checked => { changeSelected(values => checked === true ? [...new Set([...values, ...listRows.map(row => row.id)])] : values.filter(id => !listRows.some(row => row.id === id))); setBatch(null); }} />}
            {kind === 'group' && !discoverOpen && globeButton}
          </div> : undefined}
          search={filter} onSearch={setFilter} filterActive={selectionFilter !== 'all'} filterOpen={selectionFilterOpen} onFilter={() => setSelectionFilterOpen(value => !value)}>
          {selectionFilterOpen && <div className="flex flex-wrap items-center gap-2"><WaSelectionFilterChips value={selectionFilter} onChange={setSelectionFilter} />
            {kind === 'group' && <div role="group" aria-label="מיון קבוצות" className="flex flex-wrap items-center gap-2">{([['members', 'חברים'], ['recent', 'הצטרפתי לאחרונה']] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={groupSort === value} onClick={() => setGroupSort(current => current === value ? 'none' : value)} className={cn('rounded-full border px-2.5 py-1 text-sm font-semibold', groupSort === value ? 'border-success bg-success/10 text-foreground' : 'border-border text-muted-foreground')}>{label}</button>)}</div>}
          </div>}
          {!filter.trim() && recentRows.length > 0 && <section aria-label={kind === 'group' ? 'קבוצות אחרונות' : 'אנשי קשר אחרונים'} className="rounded-md border border-border px-3 pt-2">
            <h3 className="text-sm font-semibold text-muted-foreground">{kind === 'group' ? 'קבוצות אחרונות' : 'אנשי קשר אחרונים'}</h3>
            {(recentAll ? recentRows : recentRows.slice(0, 5)).map(renderRow)}
            {!recentAll && recentRows.length > 5 && <Button type="button" variant="ghost" className="w-full" onClick={() => setRecentAll(true)}>הבא ({recentRows.length - 5} נוספים)</Button>}
          </section>}
        </WaRecipientHeader>
        {((kind === 'group' ? groups : waContacts).isFetching && source !== 'excel' && source !== 'paste') && <p role="status" className="text-sm text-muted-foreground">{kind === 'group' ? 'טעינת קבוצות' : 'טעינת אנשי קשר'}</p>}
        {/* Groups by list: all, archive, or a saved list; the marked groups can be saved as a new list. */}
        {kind === 'group' && <div className="space-y-2">
          {activeGroupList && listDeleteAsk && <div className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm"><span className="flex-1">למחוק את הרשימה {activeGroupList.name}? הקבוצות עצמן לא נמחקות.</span>
            <Button type="button" variant="ghost" size="icon" aria-label="ביטול" className="h-8 w-8" onClick={() => setListDeleteAsk(false)}><X className="h-4 w-4" /></Button>
            <Button type="button" size="icon" aria-label="אישור מחיקת הרשימה" className="h-8 w-8 text-white" style={{ background: 'hsl(var(--destructive))' }} onClick={() => void groupLists.remove(activeGroupList.id).then(() => { setGroupList('all'); setListDeleteAsk(false); }, error => toast.error(error instanceof Error ? error.message : 'מחיקת הרשימה נכשלה'))}><Check className="h-4 w-4" /></Button></div>}
          {listNaming !== null && <div className="flex items-center gap-2"><Input autoFocus aria-label="שם הרשימה" placeholder="שם הרשימה החדשה" value={listNaming} maxLength={60} onChange={event => setListNaming(event.target.value)} className="h-10 min-w-0 flex-1" />
            <Button type="button" variant="ghost" size="icon" aria-label="ביטול" className="h-10 w-10" onClick={() => setListNaming(null)}><X className="h-4 w-4" /></Button>
            {listNaming.trim() && selected.length > 0 && <Button type="button" size="icon" aria-label={`שמירת הרשימה עם ${selected.length} קבוצות`} className="h-10 w-10 text-white" style={{ background: 'hsl(var(--success))', color: '#fff' }} onClick={() => void groupLists.save(listNaming, selected.filter(id => /@g\.us$/.test(id))).then(() => { toast.success('הרשימה נשמרה'); setListNaming(null); }, error => toast.error(error instanceof Error ? error.message : 'שמירת הרשימה נכשלה'))}><Check className="h-5 w-5" color="#fff" strokeWidth={3} /></Button>}
          </div>}
          {/* Marked groups: select all, the count, and save / move / delete, all in one row (phone too). */}
          {selected.length > 0 && <div className="flex min-w-0 items-center gap-1 border-b border-border pb-1">
            <Checkbox aria-label="בחירת כל הקבוצות" checked={visibleGroupRows.length > 0 && visibleGroupRows.every(row => selected.includes(row.id))} onCheckedChange={checked => { changeSelected(values => checked === true ? [...new Set([...values, ...visibleGroupRows.map(row => row.id)])] : values.filter(id => !visibleGroupRows.some(row => row.id === id))); setBatch(null); }} />
            <span className="px-1 text-sm text-muted-foreground" aria-label={`${selected.length} נבחרו`}>נבחרו: <b className="text-base tabular-nums text-success">{selected.length.toLocaleString('he-IL')}</b></span>
            <span className="flex-1" />
            <Button type="button" variant="ghost" className="wa-bare-icon h-9 gap-1 px-2 text-sm" style={{ background: 'transparent', color: 'hsl(var(--foreground))', boxShadow: 'none', border: 0 }} aria-label="רשימה חדשה מהנבחרות" onClick={() => setListNaming('')}><Plus className="h-4 w-4" />רשימה חדשה</Button>
            {groupLists.lists.length > 0 && <DropdownMenu dir="rtl"><DropdownMenuTrigger asChild><Button type="button" variant="ghost" className="wa-bare-icon h-9 gap-1 px-2 text-sm" style={{ background: 'transparent', color: 'hsl(var(--foreground))', boxShadow: 'none', border: 0 }} aria-label="הוספה לרשימה"><FolderInput className="h-4 w-4" />העברה</Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72">
                <div className="px-2 py-1.5"><p className="text-sm font-semibold">הוספה לרשימה</p><p className="text-xs text-muted-foreground">הקבוצות שסימנת נוספות לרשימה שתבחר ונשארות גם במקומן.</p></div>
                <DropdownMenuSeparator />
                {groupLists.lists.filter(list => list.id !== activeGroupList?.id).map(list => {
                  const picked = selected.filter(id => /@g\.us$/.test(id));
                  const already = picked.filter(id => list.group_ids.includes(id));
                  const members = list.group_ids.reduce((sum, id) => sum + ((groupDetails.data?.get(id) ?? detailCache.get(id))?.members ?? 0), 0);
                  const all = picked.length > 0 && already.length === picked.length;
                  return <DropdownMenuItem key={list.id} className="flex-col items-start gap-0.5" onSelect={() => {
                    const add = picked.filter(id => !list.group_ids.includes(id));
                    if (!add.length) { toast.info(`כל הקבוצות שסימנת כבר ברשימה ${list.name}`); return; }
                    void groupLists.setGroups(list.id, [...list.group_ids, ...add]).then(() => toast.success(`${add.length} קבוצות נוספו לרשימה ${list.name}${already.length ? `. ${already.length} כבר היו בה` : ''}`), error => toast.error(error instanceof Error ? error.message : 'עדכון הרשימה נכשל'));
                  }}>
                    <span className="flex w-full items-center gap-1.5 font-semibold">{all && <Check className="h-4 w-4 text-success" />}<span className="min-w-0 flex-1 truncate">{list.name}</span><span className="text-xs font-normal tabular-nums text-muted-foreground">({list.group_ids.length.toLocaleString('he-IL')}) <Users className="inline h-3 w-3" /> {members.toLocaleString('he-IL')}</span></span>
                    {already.length > 0 && <span className="text-xs text-success">{all ? 'כל הקבוצות שסימנת כבר ברשימה' : `${already.length} מהקבוצות שסימנת כבר ברשימה`}</span>}
                  </DropdownMenuItem>;
                })}
              </DropdownMenuContent></DropdownMenu>}
            <Button type="button" variant="ghost" className="wa-bare-icon h-9 gap-1 px-2 text-sm text-destructive" aria-label={activeGroupList ? 'הסרה מהרשימה' : 'מחיקת הקבוצות מהמערכת'} onClick={() => setBulkDeleteAsk(true)}><Trash2 className="h-4 w-4" />מחיקה</Button>
          </div>}
        </div>}
        {kind === 'group' && archivedOpen && <WaRecipientList rows={archivedGroups.filter(matches)} onVisibleIds={onVisibleRecipientIds} renderRow={renderRow} label="קבוצות בארכיון" />}
        {!archivedOpen && <div><WaRecipientList rows={sortGroups((kind === 'group' && activeGroupList ? allGroups.filter(row => activeGroupList.group_ids.includes(row.id)) : listRows).filter(matches))} onVisibleIds={onVisibleRecipientIds} renderRow={renderRow} label={kind === 'group' ? (activeGroupList ? `רשימת ${activeGroupList.name}` : 'רשימת קבוצות') : 'רשימת אנשי קשר'} /></div>}
        </>}
  </div>;

  const addInfoBody = <div className="space-y-3 text-base">
    <p>חשבון נוסף הוא מספר וואטסאפ נוסף שמחובר ל TORAFF, למשל מספר של עובד או קו נפרד לשכירות.</p>
    <p className="font-semibold">איך משתמשים</p>
    <ul className="list-disc space-y-1 pr-5"><li>באופן עצמאי: בוחרים חשבון אחד ושולחים ממנו בלבד.</li><li>במקביל: מסמנים כמה חשבונות, וכל אחד שולח לפי הקצב והמכסות שלו.</li></ul>
    <p className="font-semibold">היתרונות</p>
    <ul className="list-disc space-y-1 pr-5"><li>יותר שליחות ביום בלי להעמיס על מספר אחד.</li><li>ניטור, שיחות, סטורי ומענה של ריטה בכל החשבונות.</li><li>הפרדה בין קהלים, צוותים או סוגי עסקאות.</li></ul>
  </div>;
  const addAccountCard = connected ? <div className="mb-3 space-y-3 border-b border-border pb-3">
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1"><WhatsAppAccountIdentity workspace={workspace} accountId={resolvedAccountId ?? undefined} phone={activeAccount?.secondary ? activeAccount.phone : personalSetup.data?.phone ?? personalSetup.data?.trial?.phone} /></div>
      <span id="personal-wa-settings-disconnect" className="flex shrink-0" />
      <Button type="button" variant="ghost" size="icon" aria-label="הוספת חשבון וואטסאפ" title="הוספת חשבון וואטסאפ" aria-expanded={addInline} className="wa-bare-icon h-9 w-9 shrink-0 !text-success" onClick={() => setAddInline(value => !value)}><Plus className={`h-5 w-5 transition-transform ${addInline ? 'rotate-45' : ''}`} /></Button>
    </div>
    {addInline && <div className="space-y-3 rounded-xl border border-border p-3">{addInfoBody}<div className="flex justify-end"><Button type="button" variant="destructive" disabled={addingAccount} onClick={() => { setAddInline(false); void addAccount(); }}>{addingAccount && <Loader2 className="h-4 w-4 animate-spin" />}המשך לתשלום</Button></div></div>}
  </div> : null;
  const selectionHint = source === 'group' ? 'יש לבחור לפחות קבוצה אחת' : source === 'system' ? 'יש לבחור לפחות לקוח אחד' : source === 'status' ? 'יש לבחור מי יראה את הסטורי' : 'יש לבחור לפחות איש קשר אחד';
  const missingDetail = personalWaMissing({ connected, source: !!source, story: kind === 'status', recipientsReady: allAccountRecipientsReady, ownSources: ownAccountSources, content: contentReady, uploading, callReady, paused });
  const missing = missingDetail?.step === 1 && !allAccountRecipientsReady ? { ...missingDetail, text: selectionHint } : missingDetail;
  const sendReady = !missing && message.length <= maxLength && !(submitted && submitted.fingerprint === fingerprint) && !busy;
  const backButton = step > 0 ? <Button type="button" variant="ghost" size="icon" aria-label="לשלב הקודם" title="לשלב הקודם" className="h-12 w-12 !border-0 !bg-transparent !bg-none !shadow-none text-foreground" onClick={() => setStep(current => waCampaignStep(current, -1))}><ChevronRight className="h-7 w-7" /></Button> : null;
  // The content choice slide advances by picking one of its six choices, so it has no continue button.
  const contentContinue = false;
  const continueButton = (step === 1 && allAccountRecipientsReady && !!source) || contentContinue ? <Button type="button" variant="success" className="h-10 px-3 text-sm font-medium" onClick={advance}>{contentContinue ? 'המשך' : kind === 'status' ? 'המשך לתוכן' : `נבחרו ${selectedTotal} והמשך`}</Button> : null;
  const finalAction = !showResult && step === 3 && sendReady ? <div className="flex items-center gap-2">{!queueIdle && <label className="flex items-center gap-1.5 text-sm font-semibold"><Switch checked={sendNow} onCheckedChange={value => setPendingSendNow(value)} aria-label="שליחה מיידית" />מיידית</label>}<Button type="button" variant="success" className="h-10 gap-2 px-3 text-sm font-medium" onClick={() => { setAcknowledged(true); void submit(true); }}><Send className="h-5 w-5" />{immediateSend ? 'שליחה מיידית' : 'הוספה לתור'}{selectedTotal > 0 && kind !== 'status' && <span className="tabular-nums">({selectedTotal})</span>}</Button></div> : null;
  const showMissing = missing?.text !== 'יש להשלים את תוכן ההודעה' || personalWaContentWarningVisible(contentValidationAttempted, !!(message.trim() || media));
  const missingNote = showMissing && connected && !continueButton && !finalAction && missing && source && missing.step !== 1 ? <button type="button" className="flex max-w-[15rem] items-center gap-1 !border-0 !bg-transparent !bg-none p-0 text-right text-sm font-semibold !text-destructive !shadow-none" onClick={() => { setRecipientsOpen(true); setStep(missing.step); }}><ChevronUp className="h-4 w-4 shrink-0" />{missing.text}</button> : null;

  void backButton;
  const slideAction = showResult ? null : <div className="flex items-center gap-2">{continueButton ?? finalAction ?? missingNote}</div>;
  const missingHint = undefined;

  return <section dir="rtl" className="whatsapp-campaign-glass wa-campaign-controls mx-auto w-full max-w-3xl space-y-5">
    <Tabs value={channel} onValueChange={value => { setChannel(value); if (value === 'personal' && !connected && !personalSetup.data?.connectionPending) setPersonalOpenRequest(request => request + 1); }}>
      <TabsList dir="rtl" className="grid h-auto w-full grid-cols-2 gap-2 border-0 bg-transparent p-0">
        <TabsTrigger value="personal" aria-label="הוואטסאפ שלי" aria-haspopup={usableAccounts.length > 1 ? 'menu' : undefined} aria-expanded={usableAccounts.length > 1 ? accountsMenuOpen : undefined} onClick={() => { if (channel === 'personal' && usableAccounts.length > 1) setAccountsMenuOpen(value => !value); }} className="personal-wa-source-button wa-source-personal flex h-12 min-h-12 w-full min-w-0 flex-row items-center justify-between gap-2 border-0 px-2 py-1 text-sm font-bold"><span className="flex min-w-0 flex-1 items-center gap-1">{connected ? <WhatsAppAccountIdentity workspace={workspace} label="הוואטסאפ שלי" accountId={resolvedAccountId ?? undefined} phone={activeAccount?.secondary ? activeAccount.phone : personalSetup.data?.phone ?? personalSetup.data?.trial?.phone} /> : <span className="flex w-full min-w-0 items-center gap-2"><WhatsAppIcon className="h-7 w-7 shrink-0 text-social-whatsapp" /><span className="whitespace-nowrap text-sm font-semibold">הוואטסאפ שלי</span><span role="button" tabIndex={0} className="ms-auto shrink-0 text-sm font-bold" style={{ color: '#16a34a' }} onClick={event => { event.stopPropagation(); setChannel('personal'); setPersonalOpenRequest(request => request + 1); }} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); setChannel('personal'); setPersonalOpenRequest(request => request + 1); } }}>חיבור</span></span>}{usableAccounts.length > 1 && <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${accountsMenuOpen ? 'rotate-180' : ''}`} />}{personalSetup.data?.connectionPending && <Hourglass className="h-4 w-4 shrink-0 wa-connection-hourglass" aria-label="ממתין לחיבור" />}</span></TabsTrigger>
        <TabsTrigger value="official" aria-label="הוואטסאפ של ריטה" className="personal-wa-source-button wa-source-official grid h-12 min-h-12 w-full min-w-0 grid-cols-1 items-center gap-2 overflow-visible border-0 px-2 py-1 text-sm font-bold"><span className="flex min-w-0"><WhatsAppAccountIdentity workspace={workspace} official label="הוואטסאפ של ריטה" /></span></TabsTrigger>
      </TabsList>
      {accountsMenuOpen && usableAccounts.length > 1 && <><button type="button" aria-label="סגירת רשימת החשבונות" className="fixed inset-0 z-40 cursor-default" onClick={() => setAccountsMenuOpen(false)} /><div className="relative z-50"><div className="absolute inset-x-0 top-1 rounded-xl border border-border bg-background p-2 shadow-lg sm:w-1/2"><PersonalWaAccountSelector accounts={accounts} selectedIds={selectedAccountIds} activeId={resolvedAccountId} onActive={accountId => { activateAccount(accountId); setAccountsMenuOpen(false); }} onChange={setSelectedAccountIds} onAdd={() => { setAccountsMenuOpen(false); setAddInfoOpen(true); }} adding={addingAccount} /></div></div></>}
      <TabsContent value="official">{direct}</TabsContent>
      <TabsContent value="personal" className="mt-1 pt-0">
    {channel === 'personal' && <>
      <PersonalWhatsAppSubscriptionCard directToConnected key={resolvedAccountId ?? 'primary'} accountId={setupAccountId} disconnectHostId="personal-wa-settings-disconnect" hideCapabilities showIdentity={false} openRequest={personalOpenRequest} connectedSlot={connected ? <div className="space-y-3">
<div ref={stepAnchorRef} aria-hidden="true" /><div ref={stepperRef} className="sticky -top-[10px] z-30 -mx-[15px] mt-0 bg-background px-[15px] pb-2 pt-[10px]">{showResult ? <h2 className="py-3 text-center font-bold">סיכום השליחה</h2> : <WaCampaignStepper onPrev={prevStep} onNext={nextStep} steps={stepLabels} current={step} done={stepDone} hints={stepHints} errors={stepErrors} onOpen={index => { scrollToSteps(); if (!waCampaignCanOpenStep(step, index, stepDone)) { if (index > 1 && recipientsMissing) setRecipientsTouched(true); if (!message.trim() && !media && index === 3) setContentValidationAttempted(true); return; } if (step === 3 && index < step && !message.trim() && !media) setContentValidationAttempted(true); setRecipientsOpen(true); setStep(index); }} />}</div>
      <div ref={contentRef} className="min-h-0 min-w-0 max-w-full space-y-4 px-1 pt-4 pb-4" onTouchStart={event => { const target = event.target; if (target instanceof HTMLElement && target.closest('input, textarea, [role="slider"]')) return; const touch = event.touches[0]; if (touch) touchStart.current = { x: touch.clientX, y: touch.clientY }; }} onTouchEnd={event => { const touch = event.changedTouches[0]; const start = touchStart.current; touchStart.current = null; if (touch && start) { const direction = waCampaignSwipe(start.x, start.y, touch.clientX, touch.clientY); if (direction) { if (direction > 0 && step === 1 && recipientsMissing) setRecipientsTouched(true); if (!message.trim() && !media && ((step === 3 && direction < 0) || (step === 2 && direction > 0))) setContentValidationAttempted(true); setStep(current => { const next = Math.min(reachedStep, waCampaignStep(current, direction)); return waCampaignCanOpenStep(current, next, stepDone) ? next : current; }); } } }}>
      {showResult && paused && <Button variant="destructive" data-primary-action="false" className="h-11 w-full text-base font-semibold" style={{ backgroundColor: 'hsl(var(--destructive))', backgroundImage: 'none', color: '#ffffff', borderColor: 'hsl(var(--destructive))' }} disabled={busy} onClick={() => openConfirmation('resume')}>{busy ? 'בודקים את החיבור…' : 'בדיקת החיבור, חידוש ושליחה מחדש'}</Button>}
      {showResult && <PersonalWaSendResult jobs={resultJobs.map(job => ({ ...job, photo: resultPhotos.data?.get(`${job.instanceId}:${job.targetRef}`) ?? null }))} busy={busy} error={resultError} fallbackBody={message} onDeleteGroup={job => setDeleteGroupAsk(job)} />}
      <div className={showResult ? 'hidden' : 'contents'}>
      {step === 1 && !source && audienceUi}
      {step === 0 && audienceUi}
      {step === 1 && source && (kind === 'status' ? storyAudienceUi : recipientsUi)}
      <div className={step === 2 || step === 3 ? '' : 'hidden'}><WaTemplatePicker recordedContentReady={!!media?.mime.startsWith('audio/')} key={`${draftKey}:${pickerReset}`} attachments={uploading ? <div className="flex flex-row-reverse items-end gap-1.5" dir="ltr"><div role="status" aria-label="מעלה קובץ" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-border bg-muted"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden /></div></div> : media && !media.mime.startsWith('audio/') ? <div className="flex flex-row-reverse items-end gap-1.5" dir="ltr">
        <div className="relative h-14 w-14 shrink-0">
          <button type="button" aria-label={`פתיחת ${media.name} במסך מלא`} title={media.name} className="block h-full w-full overflow-hidden rounded-lg border border-border bg-muted" onClick={() => setMediaFull(true)}>
          {mediaPreview && media.mime.startsWith('image/') && <img src={mediaPreview} alt={media.name} className="h-full w-full object-cover" />}
          {mediaPreview && media.mime.startsWith('video/') && <><video src={`${mediaPreview}#t=0.1`} muted playsInline preload="auto" className="pointer-events-none h-full w-full object-cover" /><span className="absolute inset-0 flex items-center justify-center"><Play className="h-5 w-5 fill-white text-white drop-shadow" aria-hidden /></span></>}
          {(!mediaPreview || !(media.mime.startsWith('image/') || media.mime.startsWith('video/'))) && <span className="flex h-full w-full flex-col items-center justify-center gap-0.5 p-1 text-[10px] text-muted-foreground"><Paperclip className="h-4 w-4" aria-hidden /><span className="w-full truncate text-center">{media.name}</span></span>}
          </button>
          <button type="button" aria-label="מחיקת הקובץ" title="מחיקה" className="absolute left-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white" onClick={() => setMediaDeleteAsk(true)}><Trash2 className="h-3 w-3" /></button>
        </div>
      </div> : undefined} optionSettings={<CampaignFollowupControls value={followup.value} onChange={followup.change} />} localDraftKey={draftKey ? `${draftKey}:composer` : undefined} destination={kind === 'group' || kind === 'status' || kind === 'contact' ? kind : undefined} value={template} onChange={setTemplate} onBodyChange={setMessage} campaignOnly onCallReadinessChange={setCallReady} account="personal" slideView={step === 2 ? 'choices' : 'details'} onContentChoice={mode => { setContentChoice(mode); setStep(3); }} onAttachFile={() => filesRef.current?.click()} onAttachAudio={file => void uploadMedia(file)} attachmentDisabled={uploading} audience="broker" property={property} onPropertyChange={pickProperty} activeConversation={activeConversation} onActiveConversationChange={setActiveConversation} activeBody={message} onActiveBodyChange={setMessage} /></div>
      {/* Anti spam law: every private campaign message offers removal; a "הסרה" reply stops future campaigns to that contact. */}
      {(step === 2 || step === 3) && kind === 'contact' && source !== 'group' && !selected.some(id => /@g\.us$/.test(id)) && !!(message.trim() || media) && !/הסרה/.test(message) && <p className="text-xs text-muted-foreground">בסוף ההודעה תתווסף השורה: {OPT_OUT_FOOTER}</p>}
      {summaryVisible && (kind === 'group' || kind === 'status') && !!(message.trim() || media) && <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex items-center gap-3 px-3 py-2.5">
          <button type="button" className="flex min-w-0 flex-1 items-center gap-2 bg-transparent text-right text-base font-semibold" aria-expanded={repeatOpen} aria-label={kind === 'group' ? 'פתיחת פרסום חוזר לקבוצות' : 'פתיחת פרסום חוזר לסטורי'} onClick={() => setRepeatOpen(value => !value)}><Repeat className="h-5 w-5 shrink-0" aria-hidden /><span className="min-w-0 flex-1">{kind === 'group' ? 'פרסום חוזר לקבוצות' : 'פרסום חוזר לסטורי'}</span><ChevronDown className={`h-5 w-5 shrink-0 text-muted-foreground transition-transform ${repeatOpen ? 'rotate-180' : ''}`} aria-hidden /></button>
          <Switch checked={repeatOn} onCheckedChange={setRepeatConfirmation} aria-label={kind === 'group' ? 'הפעלת פרסום חוזר לקבוצות' : 'הפעלת פרסום חוזר לסטורי'} />
        </div>
        {/* Touching any field of the open card switches repeat publishing on right away. */}
        {repeatOpen && <div className="space-y-4 px-3 pb-3 pt-1" onPointerDownCapture={() => { if (!repeatOn) setRepeatOn(true); }} onFocusCapture={() => { if (!repeatOn) setRepeatOn(true); }}>
          <div className="flex flex-nowrap items-center gap-1.5 whitespace-nowrap text-[15px]"><span className="shrink-0">פרסם</span><Input type="number" inputMode="numeric" min={1} max={9} value={repeatTimes - 1} onChange={event => setRepeatTimes(Math.min(9, Math.max(1, Number(event.target.value) || 1)) + 1)} className="h-10 w-12 min-w-0 shrink-0 px-1 text-center [-moz-appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" aria-label="מספר פרסומים חוזרים" /><span className="shrink-0">פעמים בכל</span><Input type="number" inputMode="numeric" min={1} max={repeatUnit === 'days' ? 30 : 720} value={repeatEvery} onChange={event => setRepeatEvery(Math.max(1, Number(event.target.value) || 1))} className="h-10 w-12 min-w-0 shrink-0 px-1 text-center [-moz-appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" aria-label="תדירות" /><Select value={repeatUnit} onValueChange={value => setRepeatUnit(value as 'hours' | 'days')}><SelectTrigger className="h-10 w-[4.75rem] min-w-0 px-2" aria-label="יחידת זמן"><SelectValue /></SelectTrigger><SelectContent dir="rtl"><SelectItem value="hours">שעות</SelectItem><SelectItem value="days">ימים</SelectItem></SelectContent></Select></div>
          <div role="group" aria-label="ניסוח שונה בכל פרסום חוזר" className="flex flex-wrap gap-2">{([['wording', 'ניסוח אחר'], ['angle', 'זווית שיווקית'], ['detail', 'פרט אחר']] as const).map(([value, label]) => { const on = variationStyles.includes(value); return <button key={value} type="button" aria-pressed={on} data-style={value} className={`wa-repeat-style flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors ${on ? 'border-[#16a34a] bg-[#16a34a]/10 text-[#15803d]' : 'border-border bg-transparent text-foreground'}`} onClick={() => { setVariationStyles(current => on ? (current.length > 1 ? current.filter(item => item !== value) : current) : [...current, value]); setVariationsAccepted(false); }}>{on && <Check className="h-3.5 w-3.5" aria-hidden />}{label}</button>; })}</div>
          <Button type="button" variant="outline" className="h-10 w-full gap-2" disabled={variationsBusy || !message.trim()} onClick={() => void makeVariations()}>{variationsBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{variationsValid ? 'ניסוחים חדשים' : `הפקת ${repeatTimes - 1} ניסוחים`}</Button>
          {variationsValid && variations.texts.map((text, index) => <div key={index} className="space-y-1"><span className="text-sm text-muted-foreground">פרסום {index + 2}</span><Textarea className="wa-message-content" value={text} maxLength={maxLength} onChange={event => { setVariations(current => ({ ...current, texts: current.texts.map((row, i) => i === index ? event.target.value : row) })); setVariationsAccepted(false); }} aria-label={`ניסוח לפרסום ${index + 2}`} /></div>)}
          {variationsValid && <Button type="button" variant="success" className="gap-2" aria-pressed={variationsAccepted} onClick={() => setVariationsAccepted(value => !value)}><Check className="h-4 w-4" />{variationsAccepted ? 'הניסוחים אושרו' : 'אישור הניסוחים'}</Button>}
        </div>}
      </div>}
      </div>
      </div>
      </div> : undefined} />
      {connected && <>
      {!showResult && !template && !activeConversation && message && <div aria-label="תוכן הטיוטה" className="whitespace-pre-wrap rounded-md bg-muted/30 p-3 wa-message-content">{message}</div>}

      <input ref={filesRef} type="file" className="sr-only" accept={kind === 'status' ? 'image/jpeg,image/png,image/webp,video/mp4,video/3gpp' : WA_MEDIA_TYPES.join(',')} onChange={event => { const file = event.target.files?.[0]; if (file) void uploadMedia(file); event.target.value = ''; }} />
      {/* The attached file shows as a small square inside the content box (see attachments below). */}
      {media && mediaFull && typeof document !== 'undefined' && createPortal(<div role="dialog" aria-modal="true" aria-label={media.name} className="fixed inset-0 z-[2147483000] flex items-center justify-center overflow-hidden overscroll-none bg-white p-4 pt-[max(4rem,calc(env(safe-area-inset-top)+3.5rem))]" style={{ touchAction: 'none' }} onClick={() => setMediaFull(false)}>
        <button type="button" aria-label="סגירה" className="absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 flex h-11 w-11 items-center justify-center rounded-full bg-black/75 text-white shadow-lg" onClick={() => setMediaFull(false)}><X className="h-6 w-6" /></button>
        <div className="flex max-h-full max-w-full items-center justify-center" onClick={event => event.stopPropagation()}>
          {mediaPreview && media.mime.startsWith('image/') && <img src={mediaPreview} alt={media.name} className="max-h-[calc(100dvh-6rem)] max-w-full object-contain" />}
          {mediaPreview && media.mime.startsWith('video/') && <video src={mediaPreview} controls autoPlay playsInline className="max-h-[calc(100dvh-6rem)] max-w-full" />}
          {mediaPreview && media.mime === 'application/pdf' && <iframe src={mediaPreview} title={media.name} className="h-[85dvh] w-[min(900px,92vw)] rounded-md border border-border" />}
          {(!mediaPreview || !(media.mime.startsWith('image/') || media.mime.startsWith('video/') || media.mime === 'application/pdf')) && <p className="flex items-center gap-2 text-base"><Paperclip className="h-5 w-5" />{media.name}</p>}
        </div>
      </div>, document.body)}
      <AlertDialog open={bulkDeleteAsk} onOpenChange={value => { if (!value && !deletingGroup) setBulkDeleteAsk(false); }}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader><AlertDialogTitle>{activeGroupList ? `להסיר ${selected.length} קבוצות מהרשימה ${activeGroupList.name}?` : `למחוק ${selected.length} קבוצות מכל המערכת?`}</AlertDialogTitle><AlertDialogDescription>{activeGroupList ? 'הקבוצות נשארות בוואטסאפ ובשאר הרשימות.' : 'הקבוצות יוסרו מכל הרשימות, מהניטור ומכל השליחות הממתינות, ולא יישלח אליהן דבר.'}</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel disabled={deletingGroup}>ביטול</AlertDialogCancel><AlertDialogAction disabled={deletingGroup} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={event => { event.preventDefault(); void bulkDelete(); }}>{deletingGroup ? <Loader2 className="h-4 w-4 animate-spin" /> : activeGroupList ? 'הסרה' : 'מחיקה'}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={!!deleteGroupAsk} onOpenChange={value => { if (!value && !deletingGroup) setDeleteGroupAsk(null); }}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader><AlertDialogTitle>למחוק את הקבוצה {deleteGroupAsk?.target} מכל המערכת?</AlertDialogTitle><AlertDialogDescription>הקבוצה תוסר מכל הרשימות, מהניטור ומכל השליחות הממתינות והמתוזמנות, ולא יישלח אליה דבר.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel disabled={deletingGroup}>ביטול</AlertDialogCancel><AlertDialogAction disabled={deletingGroup} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={event => { event.preventDefault(); void confirmDeleteGroup(); }}>{deletingGroup ? <Loader2 className="h-4 w-4 animate-spin" /> : 'מחיקה'}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={mediaDeleteAsk} onOpenChange={setMediaDeleteAsk}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader><AlertDialogTitle>למחוק את הקובץ המצורף?</AlertDialogTitle><AlertDialogDescription>{media?.name}</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>ביטול</AlertDialogCancel><AlertDialogAction className="text-white" style={{ background: 'hsl(var(--destructive))' }} onClick={() => { setMedia(undefined); setMediaPreview(null); setMediaFull(false); }}>מחיקה</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {!(discoverOpen && kind === 'group' && step === 1) && <WhatsAppRitaActions settingsOpenRequest={settingsOpenRequest} beforeSettings={<><Button type="button" variant="ghost" size="icon" aria-label="כללי שימוש בטוח" title="כללי שימוש בטוח" className="wa-bare-icon h-10 w-10 shrink-0 p-0 text-foreground" onClick={() => window.dispatchEvent(new Event(PERSONAL_WA_RULES_EVENT))}><ShieldCheck className="h-6 w-6" /></Button></>} ivrFooter={null} value={actions} onChange={setActions} settingsEnabled settingsSheet settingsIcon="gear" settingsTitle="הגדרות קמפיינים בוואטסאפ האישי" settings={<><p className="mb-4 text-sm text-muted-foreground">שעות פעילות וקצב שליחה לכל הקמפיינים בחשבון. אופן הטיפול בתשובות נבחר בכל קמפיין, שיחה ואיש קשר בנפרד.</p>{addAccountCard}{resultError && paused && <Button variant="destructive" className="h-10 px-3 text-sm font-medium" onClick={() => openConfirmation('resume')}>בדיקת החיבור וחידוש השליחה</Button>}{user?.id === workspace && instanceId && user ? <PersonalWaReplyPermissions embedded workspace={workspace} instance={instanceId} user={user.id} onClose={() => {}} deliverySettings={<DeliverySettings campaignSettings unframed headless hideSummary locked enabled={true} onEnabledChange={() => {}} dailyLimit={PERSONAL_WA_LIMITS.daily} onDailyLimitChange={() => {}} windowStart="09:00" onWindowStartChange={() => {}} windowEnd="20:00" onWindowEndChange={() => {}} delayMin={1} onDelayMinChange={() => {}} delayMax={1} onDelayMaxChange={() => {}} />} /> : <DeliverySettings campaignSettings unframed headless hideSummary locked enabled={true} onEnabledChange={() => {}} dailyLimit={PERSONAL_WA_LIMITS.daily} onDailyLimitChange={() => {}} windowStart="09:00" onWindowStartChange={() => {}} windowEnd="20:00" onWindowEndChange={() => {}} delayMin={1} onDelayMinChange={() => {}} delayMax={1} onDelayMaxChange={() => {}} />}</>} hint={missingHint} validationErrors={[...(!source && connected ? ['יש לבחור למי שולחים.'] : []), ...(callReady === false ? ['יש להשלים את נושא השיחה והתוכן לריטה.'] : []), ...(!message.trim() && !media && contentTouched ? ['יש להשלים את תוכן ההודעה או לצרף הקלטה.'] : []), ...(!allAccountRecipientsReady && kind !== 'status' ? [selectionHint] : []), ...(!ownAccountSources ? ['בחירה מרובה זמינה לאנשי הקשר ולקבוצות של כל חשבון ולסטורי בלבד.'] : []), ...(!connected ? ['יש להשלים את חיבור הוואטסאפ האישי.'] : []), ...(uploading ? ['יש להמתין לסיום העלאת הקובץ.'] : []), ]} sendAction={slideAction} />}
      </>}

    </>}

    </TabsContent></Tabs>



    <Dialog open={pendingSendNow !== null} onOpenChange={open => { if (!open) setPendingSendNow(null); }}>
      <DialogContent dir="rtl" className="max-w-md text-right"><DialogHeader><DialogTitle>{pendingSendNow ? 'מעבר לשליחה מיידית' : 'מעבר להוספה לתור'}</DialogTitle><DialogDescription className="sr-only">אופן השליחה</DialogDescription></DialogHeader>
        <p className="text-base">{pendingSendNow ? 'ההודעות עוקפות את התור ויוצאות מיד, בכל יום ובכל שעה. שליחה מהירה עלולה לגרום לחסימה.' : 'ההודעות יוצאות בהדרגה לפי התור.'}</p>
        <DialogFooter className="flex-row justify-end gap-3"><Button variant="success" className="min-w-28" onClick={() => { const requested = pendingSendNow; setSendNow(current => confirmedPersonalWaChoice(current, requested === true, true)); setPendingSendNow(null); }}>אישור</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    <Dialog open={repeatConfirmation !== null} onOpenChange={open => { if (!open) setRepeatConfirmation(null); }}>
      <DialogContent dir="rtl" className="max-w-md text-right"><DialogHeader><DialogTitle>{repeatConfirmation ? 'הפעלת פרסום חוזר?' : 'כיבוי פרסום חוזר?'}</DialogTitle><DialogDescription>{repeatConfirmation ? 'ההודעה תישלח שוב לפי התדירות ומספר הפרסומים. ניסוחים חוזרים עלולים להיות מסוננים או לגרום לחסימה.' : 'הפרסום החוזר לא ייכלל בשליחה הזו. הכרטיסייה תישאר פתוחה לעריכה.'}</DialogDescription></DialogHeader>
        <DialogFooter className="flex-row justify-between gap-3"><Button variant="outline" onClick={() => setRepeatConfirmation(null)}>ביטול</Button><Button variant="destructive" data-primary-action="false" className="!bg-destructive !text-destructive-foreground" onClick={() => { const requested = repeatConfirmation; setRepeatOn(confirmedPersonalWaChoice(repeatOn, requested === true, true)); setRepeatConfirmation(null); }}>אישור</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    <Dialog open={confirm !== null} onOpenChange={open => { if (!open) setConfirm(null); }}>
      <DialogContent dir="rtl" className="max-w-md text-right"><DialogHeader><DialogTitle>בדיקת החיבור וחידוש התור</DialogTitle><DialogDescription>{showResult && resultError ? 'אחרי בדיקת החיבור הקמפיין יישלח שוב. שליחה שלא אומתה לא תישלח פעמיים.' : 'ההודעות שממתינות בתור יישלחו לאחר בדיקת החיבור.'}</DialogDescription></DialogHeader>
        <DialogFooter className="flex-row justify-start gap-3"><Button variant="success" className="min-w-28 gap-2" disabled={busy} onClick={() => { setConfirm(null); void setControl('resume'); }}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}חידוש התור</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    <Dialog open={addInfoOpen} onOpenChange={setAddInfoOpen}>
      <DialogContent dir="rtl" className="max-w-md text-right">
        <DialogHeader><DialogTitle>חשבון וואטסאפ נוסף</DialogTitle><DialogDescription className="sr-only">הסבר על חשבון נוסף והמחיר</DialogDescription></DialogHeader>
        {addInfoBody}
        <DialogFooter className="flex flex-row justify-between gap-2 sm:justify-between"><Button type="button" variant="outline" onClick={() => setAddInfoOpen(false)}>ביטול</Button><Button type="button" variant="destructive" disabled={addingAccount} onClick={() => { setAddInfoOpen(false); void addAccount(); }}>{addingAccount && <Loader2 className="h-4 w-4 animate-spin" />}המשך לתשלום</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </section>;
}
type PersonalContactInfo = { name: string | null; photo: string | null; detail: string };
async function loadPersonalContactInfo(workspace: string, phones: string[]) {
  const map = new Map<string, PersonalContactInfo>();
  for (let i = 0; i < phones.length; i += 200) {
    const { data } = await supabase.from('leads').select('phone_number, full_name, profile_picture_url, city, lead_stage, interest_tag').eq('workspace_owner_id', workspace).in('phone_number', phones.slice(i, i + 200));
    for (const row of data ?? []) map.set(row.phone_number, { name: row.full_name, photo: row.profile_picture_url, detail: [PERSONAL_STAGE_LABELS[row.lead_stage] ?? null, row.city, row.interest_tag].filter(Boolean).slice(0, 2).join(' · ') });
  }
  return map;
}
const PERSONAL_STAGE_LABELS: Record<string, string> = { new: 'לקוח חדש', contacted: 'נוצר קשר', qualified: 'מתאים', negotiation: 'משא ומתן', closed: 'נסגר', lost: 'לא רלוונטי' };
function personalDisplayPhone(id: string) {
  const digits = (id.split('@')[0] ?? '').replace(/\D/g, '');
  const local = digits.startsWith('972') ? `0${digits.slice(3)}` : digits;
  return local.length === 10 ? `${local.slice(0, 3)} ${local.slice(3)}` : local;
}
function PersonalContactRow({ name, id, photo: savedPhoto, info, details }: { name: string; id: string; photo: string | null; info?: PersonalContactInfo; details?: { name: string | null; photo: string | null } }) {
  const phone = personalDisplayPhone(id);
  const label = personalWaRecipientName({ name, contactName: details?.name, fullName: info?.name, id }) || 'איש קשר ללא שם שמור';
  const photo = details?.photo || savedPhoto || info?.photo || null;
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [photo]);
  const initials = label.split(/\s+/).map(part => part[0] ?? '').join('').slice(0, 2);
  return <span className="flex min-w-0 flex-1 items-center gap-3">
    {photo && !broken ? <img src={photo} alt="" onError={() => setBroken(true)} className="h-10 w-10 shrink-0 rounded-full object-cover" loading="lazy" /> : <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-bold text-muted-foreground">{initials}</span>}
    <span className="min-w-0 flex-1"><span title={label} className="block truncate font-semibold">{label}</span><span className="block truncate text-sm text-muted-foreground"><span dir="ltr">{phone}</span>{info?.detail ? ` · ${info.detail}` : ''}</span></span>
  </span>;
}

function PersonalGroupRow({ name, photo: savedPhoto, detail }: { name: string; photo: string | null; detail?: { photo: string | null; members: number | null } }) {
  const photo = detail?.photo || savedPhoto;
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [photo]);
  return <span className="flex min-w-0 flex-1 items-center gap-3">
    {photo && !broken ? <img src={photo} alt="" loading="lazy" onError={() => setBroken(true)} className="h-10 w-10 shrink-0 rounded-full object-cover" /> : <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"><Users className="h-5 w-5" /></span>}
    <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>
    {typeof detail?.members === 'number' && <span className="inline-flex shrink-0 items-center gap-1 text-sm tabular-nums text-muted-foreground" aria-label={`${detail.members} חברים`}><Users className="h-4 w-4" />{detail.members}</span>}
  </span>;
}

type RecipientRow = PersonalWaRecipient;
function recipientCacheKey(kind: string, workspace: string, instance?: string | null) { return `toraff:personal-wa-${kind}:${workspace}:${instance ?? ''}`; }
function readRecipientCache(kind: string, workspace: string, instance?: string | null): RecipientRow[] | undefined {
  if (typeof window === 'undefined' || !instance) return undefined;
  try { const rows: unknown = JSON.parse(window.localStorage.getItem(recipientCacheKey(kind, workspace, instance)) ?? 'null'); return Array.isArray(rows) && rows.length ? rows.filter((row): row is RecipientRow => !!row && typeof row.id === 'string' && typeof row.name === 'string') : undefined; } catch { return undefined; }
}
function writeRecipientCache(kind: string, workspace: string, instance: string | null | undefined, rows: RecipientRow[]) {
  if (typeof window === 'undefined' || !instance || !rows.length) return;
  try { window.localStorage.setItem(recipientCacheKey(kind, workspace, instance), JSON.stringify(rows)); } catch { /* storage full */ }
}

type DetailRow = { id: string; name: string | null; photo: string | null };
function readDetailCache(workspace: string, instance?: string | null): Map<string, DetailRow> | undefined {
  if (typeof window === 'undefined' || !instance) return undefined;
  try { const rows: unknown = JSON.parse(window.localStorage.getItem(recipientCacheKey('contact-details', workspace, instance)) ?? 'null'); return Array.isArray(rows) ? new Map(rows.filter((row): row is DetailRow => !!row && typeof row.id === 'string').map(row => [row.id, row])) : undefined; } catch { return undefined; }
}
function writeDetailCache(workspace: string, instance: string | null | undefined, rows: DetailRow[]) {
  if (typeof window === 'undefined' || !instance || !rows.length) return;
  const merged = new Map(readDetailCache(workspace, instance) ?? []);
  for (const row of rows) merged.set(row.id, row);
  try { window.localStorage.setItem(recipientCacheKey('contact-details', workspace, instance), JSON.stringify([...merged.values()].slice(-3000))); } catch { /* storage full */ }
}

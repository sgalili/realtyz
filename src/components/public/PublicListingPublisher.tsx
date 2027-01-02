import { ENTITY_ICONS } from '@/lib/entityIcons';
import { labelsBottom, pageScroller } from '@/lib/stickyLabels';
import { Yad2FreeTextSearch } from '@/components/properties/Yad2FreeTextSearch';
import { formattedNumber } from '@/lib/propertyAttributes';
import BrokerageTermsContent from './BrokerageTermsContent';
import { ImageDeleteConfirmation } from '@/components/properties/ImageDeleteConfirmation';
import { PricingCardHeader } from './PricingCardHeader';
import { CollapsedOffer } from './CollapsedOffer';
import { PublisherWhatsAppIcon } from './PublisherWhatsAppIcon';
import { LeadQuestionConfigurator } from '@/components/affiliate/LeadQuestionConfigurator';
import { checkYad2BeforeImport, createInactiveYad2Draft } from '@/lib/yad2Preflight';
import { listingToDraft } from '@/lib/adRecovery';
import { LeadPricingInfo } from '@/components/affiliate/LeadPricingDialog';
import { pricingCardComplete, pricingCardMissing } from '@/lib/pricingCardSummary';
import { publisherClosingDefault } from '@/lib/publisherPricing';
import { publisherMarketingDecision } from '@/lib/publisherMarketing';
import { fmtILS } from '@/lib/formatCurrency';
import type { RewardTypes } from '@/components/affiliate/CommissionTierBadges';
import Terms from '@/pages/Terms';
import { useReadyBoardProperties } from '@/hooks/useReadyBoardProperties';
import { useAffiliateLicense } from '@/hooks/useAffiliateLicense';
import { brokerInventoryChoices, publisherEntryNavigation, publisherRequiresOwnership } from '@/lib/publisherEligibility';
import { workspacePublisherIdentity } from '@/lib/workspacePublisherIdentity';
import { closingFeeAmount } from '@/lib/closingFee';
import { cleanFormFields, resolveLeadQuestions, EXTRA_QUESTION_COST } from '@/lib/leadTiers';
import { MyPropertiesPicker } from "@/components/public/MyPropertiesPicker";
import { PriceInput } from "@/components/ui/price-input";
import { LeadPriceSlider } from './LeadPriceSlider';
import { SortablePhotoGrid } from './SortablePhotoGrid';
import { PropertyAmenitiesFields } from './PropertyAmenitiesFields';
import { floorNumber, updateFloorSelection, validFloorPair, UNKNOWN_TOTAL_FLOORS } from '@/lib/propertyFormOptions';
import { commitPricingEdit, pricingEditWorkspace } from '@/lib/pricingSave';
import { leadPriceLabel } from '@/lib/leadPriceLabel';
import { leadPriceLevel, closingLevelClass, closingRewardLevel } from '@/lib/leadPriceRanges';
import { allLeadPricesZero } from '@/lib/leadPricesZero';
import { ZeroLeadPriceWarning } from '@/components/properties/ZeroLeadPriceWarning';
import { AccountLeadBudget } from '@/components/properties/AccountLeadBudget';
import { PublicationLeadHelp } from '@/components/properties/PublicationLeadHelp';
import { isTerminalListing } from '@/lib/publicationSettings';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
// "פרסום חינם" — multi-step listing wizard (Yad2-style flow) for the public board.
// Every step is saved to an IndexedDB draft, so an unauthenticated visitor can fill
// everything, sign up through /auth, and have the listing auto-published on return.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { useNavigate } from '@/lib/router-compat';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createPortal } from 'react-dom';
import { announceAddProperty, ADD_PROPERTY_BACK_EVENT } from '@/lib/addPropertyState';
import { ArrowLeft, ArrowRight, ChevronDown, ChevronLeft, Film, HelpCircle, ImagePlus, Info, LayoutGrid, Loader2, Pencil, Search, Trophy, X } from 'lucide-react';
import { ClipboardList as LeadFormIcon, Phone as LeadPhoneIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { usePersonalLanguage } from '@/i18n/personalLanguage';
import { ClosingFeeSlider } from '@/components/affiliate/ClosingFeeSlider';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/useAuth';
import { isViewOnlyDemo } from '@/lib/viewOnlyDemo';
import { useUserRole } from '@/hooks/useUserRole';
import { useWorkspaceOwnerRoles } from '@/hooks/useWorkspaceFeatures';
import { supabase } from '@/integrations/supabase/client';
import { readRecentYad2Listing } from '@/lib/yad2LocalCache';
import { BrokerCertificateCheck } from '@/components/auth/BrokerCertificateCheck';
import { brokerLicenseDigits, brokerLicenseSchema, verifyBrokerLicense } from '@/lib/brokerLicense';
import { BrokerLicensePhotoUpload, uploadBrokerLicensePhoto, requestBrokerLicenseReview, BROKER_LICENSE_REVIEW_MESSAGE } from '@/components/auth/BrokerLicensePhotoUpload';
import { CollapsibleCard } from '@/components/ui/collapsible-card';
import Yad2AgencyImport from '@/components/properties/Yad2AgencyImport';
import { savePendingYad2Import, readPendingYad2Import, clearPendingYad2Import } from '@/lib/pendingYad2Import';
import { cleanYad2Paste, isYad2ItemUrl } from '@/lib/yad2ImportLinks';


import { uploadMediaToLibrary } from '@/lib/mediaUpload';
import {
  EMPTY_PUBLIC_LISTING_DRAFT,
  clearPublicListingDraft,
  readPublicListingDraft,
  savePublicListingDraft,
  type PublicListingDraftFields,
} from '@/lib/publicListingDraft';
import { WhatsAppOtpVerify } from '@/components/auth/WhatsAppOtpVerify';
import AddressAutocomplete from '@/components/public/listing-wizard/AddressAutocomplete';
import { useWorkspace } from '@/hooks/useWorkspace';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { celebratePublication, preparePublicationSound } from '@/lib/publicationCelebration';
import { missingAdFields, missingPublishFields, draftPricingPayload } from '@/lib/adRecovery';
import { PROPERTY_TYPE_OPTIONS, PROPERTY_CONDITION_OPTIONS, PROPERTY_FLOOR_OPTIONS } from '@/lib/propertyFormOptions';
import { sqlNull } from '@/lib/sqlNull';

const isVideoUrl = (s: unknown) => typeof s === 'string' && /\.(mp4|webm|mov|m3u8|m4v)(\?|#|$)/i.test(s);
const importedVideoUrls = (src: any): string[] => Array.from(new Set([...(Array.isArray(src?.videos) ? src.videos : []), ...(Array.isArray(src?.media_videos) ? src.media_videos : []), ...(src?.video_url ? [src.video_url] : []), ...(Array.isArray(src?.photos) ? src.photos.filter(isVideoUrl) : [])].filter((v: unknown): v is string => typeof v === 'string' && v.length > 0)));

const PROPERTY_TYPES = PROPERTY_TYPE_OPTIONS;
const CONDITIONS = PROPERTY_CONDITION_OPTIONS;
const FLOOR_OPTIONS = PROPERTY_FLOOR_OPTIONS;
const TOTAL_FLOOR_OPTIONS = [UNKNOWN_TOTAL_FLOORS, ...PROPERTY_FLOOR_OPTIONS];
const MAX_IMAGE_SIZE = 15 * 1024 * 1024;
const MAX_VIDEO_SIZE = 100 * 1024 * 1024;

const STEP_TITLES = [
  'יצירת מודעה',
  'סוג העסקה',
  'סוג הנכס',
  'כתובת ומיקום',
  'פרטי הנכס',
  'תשלומים ומידות',
  'תמונות וסרטונים',
  'פרטי התקשרות',
  'מחיר והגדרת תגמולים',
];

const LEAD_TYPES = [
  { key: 'Form', tier: 'form', label: 'השארת פרטים בעמוד נחיתה' },
  { key: 'Whatsapp', tier: 'whatsapp', label: 'פנייה מסוננת בוואטסאפ עם ריטה AI' },
  { key: 'Phone', tier: 'phone', label: 'פנייה מסוננת טלפונית עם ריטה AI' },
] as const;



function LeadTypeHelp({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={`הסבר על פנייה: ${label}`} className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground">
          <HelpCircle className="h-5 w-5" />
        </Button>
      </DialogTrigger>
      <DialogContent dir="rtl" className="max-h-[85dvh] w-[calc(100%-1rem)] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle className="text-right text-2xl font-bold leading-snug">{label}</DialogTitle></DialogHeader>
        <div className="space-y-4 text-lg leading-loose text-foreground">{children}<p>כמפרסם, המחיר ששמרת הוא התחייבות לפנייה תקפה מהסוג הזה. צפיות וקליקים אינם פניות מזכות; פתיחת שיחה בלבד אינה סינון מלא. החיוב כפוף לתנאי הפנייה ולמגבלות שהגדרת.</p></div>
      </DialogContent>
    </Dialog>
  );
}

/** Display Israeli mobile numbers as 05X-XXXXXXX. */
function formatIlPhone(value: string) {
  let digits = value.replace(/\D/g, '');
  if (digits.startsWith('972')) digits = `0${digits.slice(3)}`;
  digits = digits.slice(0, 10);
  return digits.length > 3 ? `${digits.slice(0, 3)}-${digits.slice(3)}` : digits;
}

/** Store Israeli mobile numbers normalized as 9725XXXXXXXX. */
function normalizeIlPhone(value: string) {
  const digits = value.replace(/\D/g, '');
  return digits.startsWith('05') ? `972${digits.slice(1)}` : digits;
}

function slugFor(userId: string) {
  return `owner-${userId.slice(0, 8)}-${Date.now().toString(36)}`;
}

function ChoiceGrid({ options, value, onPick, columns = 3 }: { options: string[]; value: string; onPick: (option: string) => void; columns?: number }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {options.map((option) => (
        <Button key={option} type="button" size="sm" variant={value === option ? 'default' : 'outline'} onClick={() => onPick(option)}>
          {option}
        </Button>
      ))}
    </div>
  );
}

export function PublicListingPublisher(props: Parameters<typeof ScopedPublicListingPublisher>[0]) {
  const { user } = useAuth();
  const { activeWorkspaceId, loading } = useWorkspace();
  const handoff = useRef({ userId: user?.id ?? null, ownerId: activeWorkspaceId, key: 0 });
  const previous = handoff.current;
  if ((previous.userId && previous.userId !== user?.id) || (previous.ownerId && activeWorkspaceId && previous.ownerId !== activeWorkspaceId)) previous.key += 1;
  previous.userId = user?.id ?? null;
  if (activeWorkspaceId) previous.ownerId = activeWorkspaceId;
  if (isViewOnlyDemo(user?.id)) return null;
  return <ScopedPublicListingPublisher key={previous.key} {...props} disabled={props.disabled || (!!user && loading)} />;
}

function ScopedPublicListingPublisher({ autoResume = false, disabled = false, resumeDraft, onRecovered, label = 'פרסום חינם', triggerClassName = '', pricingOnly = false, adminOnlyEdit = false, hideTrigger = false, inline = false }: { hideTrigger?: boolean; inline?: boolean; pricingOnly?: boolean; adminOnlyEdit?: boolean; label?: string; triggerClassName?: string; autoResume?: boolean; disabled?: boolean; resumeDraft?: import('@/lib/publicListingDraft').PublicListingDraft; onRecovered?: () => void }) {
  const { user, loading: authLoading } = useAuth();
  const { gender } = usePersonalLanguage();
  const { activeWorkspaceId, activeWorkspace, loading: workspaceLoading } = useWorkspace();
  const { isPropertyOwner, isSuperAdmin, isDeveloper, loading: rolesLoading, fetched: rolesFetched, error: rolesError, refetch: refetchRoles } = useUserRole();
  const { data: publisherProfile } = useQuery({
    queryKey: ['publisher-profile', user?.id, activeWorkspaceId],
    enabled: Boolean(user?.id && activeWorkspaceId && !workspaceLoading),
    queryFn: async () => {
      if (!user?.id || !activeWorkspaceId) return null;
      const { data, error } = await supabase.from('profiles').select('full_name, phone, email, broker_license_number').eq('id', activeWorkspaceId).maybeSingle();
      if (error) throw error;
      return { ownerId: activeWorkspaceId, profile: data };
    },
  });
  const ownerRoles = useWorkspaceOwnerRoles();
  const { level4Unlocked } = useAffiliateLicense();
  const isBroker = Boolean(user && activeWorkspace && !workspaceLoading && level4Unlocked && ownerRoles.some((r) => ['managing_broker', 'lead_agent', 'agent'].includes(r)));
  // A registered broker's license comes from the profile: shown, never asked for again.
  const profileLicense = brokerLicenseDigits(String(publisherProfile?.profile?.broker_license_number ?? ''));
  const licenseFromProfile = Boolean(user && profileLicense && brokerLicenseSchema.safeParse(profileLicense).success);
  const publisherIdentity = workspacePublisherIdentity(activeWorkspaceId, publisherProfile?.ownerId ?? null, publisherProfile?.profile);
  const publisherName = publisherIdentity.name;
  const publisherPhone = publisherIdentity.phone;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  // Super Admin editing another user's ad opens read-only; the pencil unlocks editing.
  const [adminUnlocked, setAdminUnlocked] = useState(!adminOnlyEdit);
  const [legalSection, setLegalSection] = useState<'terms' | 'brokerage' | null>(null);
  const { data: readyProperties } = useReadyBoardProperties(open && isBroker);
  const [step, setStep] = useState(0);
  // First question of the wizard: who is publishing (drives the rest of the flow).
  const [rolePicked, setRolePicked] = useState(false);
  const [seeker, setSeeker] = useState(false);
  const [manualDeal, setManualDeal] = useState(false);
  /** Opened from "ייבוא נכסים" › יד 2: only the Yad2 import shows; the deal type comes from the ad, so no sale/rent/found choice and no manual entry. */
  const [yad2Only, setYad2Only] = useState(false);
  /** Add property is manual entry; Yad2 lives only under the import button. */
  const manualWanted = useRef(false);
  const [importSlide, setImportSlide] = useState(false);
  // Slide 1 of the import: which property is added. Slide 2: the import cards.
  const [targetChosen, setTargetChosen] = useState(false);
  const [otpOpen, setOtpOpen] = useState(false);
  const authThenConfirm = useRef(false);
  const awaitingCertificate = useRef(false);
  const [guestStage, setGuestStage] = useState<'otp' | 'certificate'>('otp');
  const [guestLicense, setGuestLicense] = useState('');
  const [licenseReview, setLicenseReview] = useState(false);
  const [reviewPhoto, setReviewPhoto] = useState<File | null>(null);
  const [reviewBusy, setReviewBusy] = useState(false);
  const pendingAuthPublish = useRef<{ fields: PublicListingDraftFields; files: File[]; videos: File[] } | null>(null);
  // Which sub-option of the minimalist create-ad screen is expanded.
  const [yad2Mode, setYad2Mode] = useState<'url' | 'search'>('url');
  // Text typed in the link field that is not a Yad2 link becomes a free search.
  const [yad2Seed, setYad2Seed] = useState('');
  const [importOption, setImportOption] = useState<'yad2' | 'mine' | null>(null);
  // Where an imported ad lands: the office's sale or rent properties, or "found" (an ad the broker saw or keeps for buyers).
  const [importTarget, setImportTarget] = useState<'sale' | 'rent' | 'found'>('sale');
  const importTargetRef = useRef(importTarget);
  importTargetRef.current = importTarget;
  const [fields, setFields] = useState<PublicListingDraftFields>(EMPTY_PUBLIC_LISTING_DRAFT);
  useEffect(() => {
    if (licenseFromProfile && fields.brokerLicense !== profileLicense) setFields(current => ({ ...current, brokerLicense: profileLicense }));
  }, [licenseFromProfile, profileLicense, fields.brokerLicense]);
  const brokersOnlyImport = useBrokersOnly();
  const pickTarget = brokersOnlyImport || fields.publisherType === 'broker';
  const showImportChoices = !brokersOnlyImport && brokerInventoryChoices(ownerRoles, isBroker, readyProperties?.length ?? 0) && fields.publisherType === 'broker';
  const roleNeedsOwnerDeclaration = publisherRequiresOwnership(fields.publisherType, pricingOnly);
  const [files, setFiles] = useState<File[]>([]);
  const [mediaOrder, setMediaOrder] = useState<string[]>([]);
  const [pendingFileDelete, setPendingFileDelete] = useState<File | null>(null);
  const [videos, setVideos] = useState<File[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [resumed, setResumed] = useState(false);
  const [publishStage, setPublishStage] = useState('');
  const [publishError, setPublishError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [marketingInfoOpen, setMarketingInfoOpen] = useState(false);
  const [importUrl, setImportUrl] = useState('');
  const [importCard, setImportCard] = useState<'agency' | 'single' | 'none' | null>(null);
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState<Record<string, any> | null>(null);
  const [reviewMode, setReviewMode] = useState(false);
  const [expandedStep, setExpandedStep] = useState('step-0');
  const [addressResolved, setAddressResolved] = useState(false);
  const importInFlight = useRef(false);
  const [importStage, setImportStage] = useState('');
  const [myPropsSave, setMyPropsSave] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const publisherScroll = useRef<HTMLDivElement>(null);
  const initializedPublisher = useRef('');
  const publicationAudio = useRef<AudioContext | null>(null);
  const openedScope = useRef('');
  const draftScope = user?.id ? `${user.id}:${activeWorkspaceId ?? 'pending'}` : 'visitor';
  const entryPending = authLoading || Boolean(user && (workspaceLoading || !activeWorkspaceId || !activeWorkspace || rolesLoading || !rolesFetched || rolesError));
  useEffect(() => {
    if (openedScope.current && openedScope.current !== draftScope && openedScope.current !== 'visitor') {
      setOpen(false); setFields(EMPTY_PUBLIC_LISTING_DRAFT); setFiles([]); setVideos([]); setPublishError('');
      setImported(null); setImportUrl(''); setImportOption(null); setRolePicked(false); setSeeker(false); setManualDeal(false); setStep(0); setReviewMode(false); setImportSlide(false);
      setOtpOpen(false); setConfirming(false); setMediaOrder([]); setPendingFileDelete(null);
      setLegalSection(null); setAddressResolved(false); setExpandedStep('step-0'); setResumed(false); setImportStage(''); setPublishStage('');
      pendingAuthPublish.current = null; authThenConfirm.current = false; initializedPublisher.current = ''; restoredScope.current = ''; 
    }
    openedScope.current = draftScope;
  }, [draftScope]);
  const restoredScope = useRef('');
  // First-time visitors verify their phone inside the wizard; the account is created and the ad published in one flow.
  useEffect(() => {
    const pending = pendingAuthPublish.current;
    if (!user?.id || !activeWorkspaceId || workspaceLoading || !pending || draftScope === 'visitor' || awaitingCertificate.current) return;
    pendingAuthPublish.current = null;
    restoredScope.current = draftScope;
    setFields(pending.fields); setFiles(pending.files); setVideos(pending.videos);
    void (async () => {
      const name = pending.fields.contactName.trim();
      if (name) await supabase.rpc('complete_signup_profile' as any, { _full_name: name }).then(() => undefined, () => undefined);
      void supabase.functions.invoke('sync-owner-wa-avatar').catch(() => {});
      if (authThenConfirm.current) { authThenConfirm.current = false; setConfirming(true); return; }
      publicationAudio.current = preparePublicationSound();
      await publish(pending.fields, pending.files, pending.videos);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, draftScope, workspaceLoading, activeWorkspaceId]);
  const saveDraft = (f = fields, images = files, clips = videos) => pricingOnly || restoredScope.current !== draftScope ? Promise.resolve() : savePublicListingDraft({ ...f, publicationError: f.publicationError || publishError, resumeStep: reviewMode ? Number(expandedStep.replace('step-', '')) || 0 : step, importUrl, reviewMode, importSlide, expandedStep, wizardStep: step }, images, clips, draftScope);
  const resetEntryNavigation = () => {
    const entry = publisherEntryNavigation();
    setStep(entry.step); setRolePicked(entry.rolePicked); setReviewMode(entry.reviewMode);
    setImportSlide(entry.importSlide); setExpandedStep(entry.expandedStep);
    setImportOption(null); setImportCard(null); setConfirming(false); setLegalSection(null); setManualDeal(false); setSeeker(false); setYad2Only(false);
  };
  // Signed-in accounts with a known publisher role skip "מי מפרסם?"; guests and partner-only accounts answer it.
  // Brokers-only mode: every signed-in publisher is a broker, so "מי מפרסם?" is skipped.
  const knownPublisherRole: '' | 'broker' | 'developer' | 'private' = !user ? ''
    : brokersOnlyImport ? 'broker'
    : ownerRoles.some(r => ['managing_broker', 'lead_agent', 'agent'].includes(r)) ? 'broker'
    : ownerRoles.includes('developer') || isDeveloper ? 'developer'
    : ownerRoles.includes('property_owner') || isPropertyOwner ? 'private' : '';
  const inlinePanel = useRef<HTMLDivElement>(null);
  const onMainOpenChange = (value: boolean) => { if (entryPending) return; if (!value && !publishing) void saveDraft().then(() => onRecovered?.()).catch(() => {}); if (value && !pricingOnly && !resumeDraft) { openNewPublication(); return; } setOpen(value); };
  const closeInlineRef = useRef(() => onMainOpenChange(false));
  closeInlineRef.current = () => onMainOpenChange(false);
  const inlineOpenRef = useRef(false);
  inlineOpenRef.current = inline && open;
  // Inline: the panel opens under the hero, so it scrolls into view.
  useEffect(() => { if (inline && open) requestAnimationFrame(() => { const el = inlinePanel.current; if (!el) return; pageScroller(el).scrollBy({ top: el.getBoundingClientRect().top - labelsBottom() - 8, behavior: 'smooth' }); }); }, [inline, open]);
  const startManualForm = () => {
    setImportSlide(false); setManualDeal(false); setStep(1); setReviewMode(true); setExpandedStep('step-1');
    setFields(current => ({ ...current, dealType: '' }));
  };
  const openNewPublication = (yad2Entry = false) => {
    resetEntryNavigation();
    manualWanted.current = !yad2Entry;
    setTargetChosen(false);
    setFields(current => ({ ...current, publisherType: knownPublisherRole, ownerDeclarationAccepted: false }));
    if (knownPublisherRole) { setRolePicked(true); setImportSlide(true); }
    const path = typeof window === 'undefined' ? '' : window.location.pathname;
    // The one properties page: a single chosen tag (?deal=found|rent|sale) decides where an import lands.
    const deal = typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('deal') ?? '';
    setImportTarget(deal === 'found' || path.startsWith('/properties/found') ? 'found' : deal === 'rent' || path.startsWith('/clients/landlords') || path.startsWith('/clients/renters') ? 'rent' : 'sale');
    if (yad2Entry) { setYad2Only(true); setTargetChosen(true); setImportOption('yad2'); setImportCard('single'); setYad2Mode('url'); }
    // Add property goes straight to the form: the deal type card open, nothing chosen yet.
    else if (knownPublisherRole) startManualForm();
    setOpen(true);
  };
  // The header-mounted instance also opens from other entry points (e.g. the + menu on My Properties).
  const openNewRef = useRef(openNewPublication);
  const knownRoleRef = useRef(knownPublisherRole);
  knownRoleRef.current = knownPublisherRole;
  openNewRef.current = openNewPublication;
  useEffect(() => {
    if (!autoResume || pricingOnly) return;
    const handler = (e: Event) => {
      const entry = (e as CustomEvent<{ entry?: 'manual' | 'yad2' }>).detail?.entry;
      // The inline panel toggles: a second tap on + closes it.
      if (inlineOpenRef.current) { closeInlineRef.current(); return; }
      openNewRef.current(entry === 'yad2');
      const target = (e as CustomEvent<{ target?: 'sale' | 'rent' | 'found' }>).detail?.target;
      if (target) setImportTarget(target);
    };
    window.addEventListener('public-publisher:open', handler);
    return () => window.removeEventListener('public-publisher:open', handler);
  }, [autoResume, pricingOnly]);
  // Roles can finish loading after the dialog opens: once a known role (e.g. verified broker) arrives, skip "מי מפרסם?" automatically.
  useEffect(() => {
    if (!open || !knownPublisherRole || rolePicked || step !== 0 || importSlide || manualDeal || reviewMode) return;
    setFields(current => ({ ...current, publisherType: knownPublisherRole, ownerDeclarationAccepted: false }));
    setRolePicked(true);
    if (manualWanted.current && !yad2Only) startManualForm(); else setImportSlide(true);
  }, [open, knownPublisherRole, rolePicked, step, importSlide, reviewMode, pricingOnly]);
  // After sign-in, reopen the import screen and continue a guest's pending Yad2 import.
  const resumedImport = useRef(false);
  const importYad2Ref = useRef<((value?: string) => Promise<void>) | undefined>(undefined);
  useEffect(() => {
    if (resumedImport.current || !user?.id || !activeWorkspaceId || workspaceLoading) return;
    const pending = readPendingYad2Import();
    if (!pending) return;
    resumedImport.current = true;
    resetEntryNavigation();
    const type = (knownPublisherRole || pending.publisherType || 'broker') as PublicListingDraftFields['publisherType'];
    setFields(current => ({ ...current, publisherType: type, ownerDeclarationAccepted: false }));
    setRolePicked(true); setImportSlide(true); setOpen(true);
    setImportCard(pending.kind);
    if (pending.kind === 'single') { setImportUrl(pending.url); window.setTimeout(() => void importYad2Ref.current?.(pending.url), 0); }
  }, [user?.id, activeWorkspaceId, workspaceLoading]);
  // Restore scoped draft content, never its navigation, on a free-ad opening.
  useEffect(() => {
    if (!open || resumeDraft || restoredScope.current === draftScope) return;
    if (resumedImport.current) { restoredScope.current = draftScope; return; }
    let cancelled = false;
    void (async () => {
      // Restore ONLY the draft of this exact user+workspace scope — never a
      // visitor draft or another office's draft.
      const draft = await readPublicListingDraft(draftScope).catch(() => null);
      if (cancelled) return;
      if (draft) {
        setFields({ ...draft, publisherType: '', ownerDeclarationAccepted: false }); setFiles(draft.files ?? []); setVideos(draft.videos ?? []);
        setImportUrl(draft.importUrl ?? ''); setPublishError(draft.publicationError || '');
        resetEntryNavigation();
        setImported(draft.importedListing ?? null);
      }
      restoredScope.current = draftScope;
    })();
    return () => { cancelled = true; };
  }, [open, draftScope, resumeDraft]);
  useEffect(() => {
    if (!resumeDraft) return;
    setFields(resumeDraft); setFiles(resumeDraft.files || []); setVideos(resumeDraft.videos || []);
    setPublishError(resumeDraft.publicationError || ''); setStep(resumeDraft.resumeStep || 0);
    setReviewMode(true); setImportSlide(false); setExpandedStep(`step-${resumeDraft.resumeStep || 0}`); restoredScope.current = draftScope; setOpen(true);
  }, [resumeDraft]);
  useEffect(() => {
    if (!open || publishing || importing) return;
    const timer = window.setTimeout(() => { void saveDraft().catch(() => {}); }, 350);
    return () => window.clearTimeout(timer);
  }, [fields, files, videos, step, expandedStep, importUrl, reviewMode, importSlide, open, draftScope, publishing, importing]);
  useEffect(() => {
    if (!open || !user || workspaceLoading || !publisherProfile || pricingOnly) return;
    const identity = `${user?.id}:${activeWorkspaceId}`;
    initializedPublisher.current = identity;
    setFields(current => ({ ...current, contactName: publisherName, contactWhatsapp: publisherPhone, contactEmail: publisherIdentity.email, marketingAccepted: current.marketingAccepted }));
    
  }, [open, isBroker, user?.id, activeWorkspaceId, publisherName, publisherPhone, publisherIdentity.email, publisherProfile, workspaceLoading, step, reviewMode]);
  const previews = useMemo(() => [...files, ...videos].map((file) => ({ file, url: URL.createObjectURL(file) })), [files, videos]);
  useEffect(() => () => previews.forEach(({ url }) => URL.revokeObjectURL(url)), [previews]);

  const [openLeads, setOpenLeads] = useState<Record<string, boolean>>((): Record<string, boolean> => pricingOnly ? { Form: true, Whatsapp: true, Phone: true } : {});
  const [closingOpen, setClosingOpen] = useState(pricingOnly);
  // Lead cards always render under the price (rent prices have ≤4 digits).
  // Brokers-only mode keeps the price but omits partner rewards and commissions.
  const brokersOnlyMode = useBrokersOnly();
  const showRewards = !brokersOnlyMode;
  useEffect(() => {
    if (!fields.dealType || fields.listingId || pricingOnly) return;
    if (fields.dealType === 'sale' && !(Number(fields.commissionDeal) > 0)) {
      setFields(current => ({ ...current, commissionDeal: '1', commissionDealType: 'percent' }));
      return;
    }
    if (fields.closingConfirmed !== false || fields.commissionDealType === 'fixed') return;
    const initial = String(publisherClosingDefault(fields.dealType));
    if (fields.commissionDeal === initial || (fields.commissionDeal && !['1', '10', '50'].includes(fields.commissionDeal))) return;
    setFields(current => ({ ...current, commissionDeal: initial, commissionDealType: 'percent' }));
  }, [fields.dealType, fields.commissionDeal, fields.closingConfirmed]);
  useEffect(() => {
    if (!reviewMode || !expandedStep) return;
    const timer = window.setTimeout(() => {
      const container = publisherScroll.current;
      const card = container?.querySelector<HTMLElement>(`[data-publisher-step="${expandedStep}"]`);
      if (!container || !card) return;
      container.scrollTo({ top: container.scrollTop + card.getBoundingClientRect().top - container.getBoundingClientRect().top, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }, 240);
    return () => window.clearTimeout(timer);
  }, [expandedStep, reviewMode]);
  const allExpanded = LEAD_TYPES.every(({ key }) => openLeads[key] === true) && closingOpen;
  const toggleAllCards = () => {
    const next = !allExpanded;
    setOpenLeads(Object.fromEntries(LEAD_TYPES.map(({ key }) => [key, next])));
    setClosingOpen(next);
  };
  const [priceConfirm, setPriceConfirm] = useState(false);
  const set = <K extends keyof PublicListingDraftFields>(key: K, value: PublicListingDraftFields[K]) =>
    setFields((current) => ({ ...current, [key]: value }));
  useEffect(() => {
    if (fields.floor && fields.totalFloors && !validFloorPair(fields.floor, fields.totalFloors)) {
      setFields(current => updateFloorSelection(current, 'totalFloors', current.totalFloors));
    }
  }, [fields.floor, fields.totalFloors]);

  const addressLine = useMemo(
    () => [fields.street, fields.houseNumber].filter(Boolean).join(' ') || fields.address,
    [fields.street, fields.houseNumber, fields.address],
  );
  useEffect(() => {
    if (fields.city.trim() && addressLine.trim()) setAddressResolved(true);
    if (!fields.city && !addressLine) setAddressResolved(false);
  }, [fields.city, addressLine]);
  // Confirmation follows the same image order that publication persists.
  const primaryPhoto = fields.importedListing?.photos?.find((url: unknown) => typeof url === 'string' && url.startsWith('https://')) || previews.find(({ file }) => file.type.startsWith('image/'))?.url;

  const publish = async (draftFields = fields, draftFiles = files, draftVideos = videos) => {
    if (!user?.id || publishing || entryPending || !activeWorkspaceId) return;
    if (publisherRequiresOwnership(draftFields.publisherType, pricingOnly) && !draftFields.ownerDeclarationAccepted) return;
    if (draftFields.publisherType === 'broker' && !isBroker && !brokerLicenseSchema.safeParse(draftFields.brokerLicense ?? '').success) { toast.error('יש להזין מספר רישיון תיווך תקין בשלב פרטי ההתקשרות'); return; }
    if (!draftFields.city.trim() || !(draftFields.street.trim() || draftFields.address.trim()) || !draftFields.propertyType.trim() || !(Number(draftFields.price) > 0) || (!brokersOnlyMode && !(Number(draftFields.commissionDeal) > 0))) {
      return;
    }
    setPublishing(true);
    setPublishError('');
    try {
      setPublishStage('השלמת הרשאת מפרסם');
      // The account type follows what the poster picked: מתווך → broker, פרטי → private owner.
       if (draftFields.publisherType === 'broker' && activeWorkspaceId === user.id) {
        const { data: smsVerified, error: smsError } = await supabase.rpc('publisher_sms_verified');
        if (smsError || smsVerified !== true) throw new Error('יש להשלים אימות SMS לפני פרסום כמתווך');
        // License is checked against the official registry server-side, bound to the SMS-verified account.
        if (!isBroker && !draftFields.brokerLicenseReview) {
          try { await verifyBrokerLicense(draftFields.brokerLicense ?? '', 'verify'); }
          catch {
            // Unmatched number: collect the license photo for a manual admin review instead of blocking.
            pendingAuthPublish.current = { fields: draftFields, files: draftFiles, videos: draftVideos }; awaitingCertificate.current = true;
            setGuestLicense(draftFields.brokerLicense ?? ''); setLicenseReview(true); setReviewPhoto(null); setGuestStage('certificate'); setOtpOpen(true);
            setPublishing(false); setPublishStage(''); return;
          }
        }
        if (!draftFields.brokerLicenseReview) {
          const { error } = await supabase.rpc('register_as_broker', { _display_name: sqlNull(draftFields.contactName.trim() || null) });
          if (error) throw error;
          await refetchRoles();
        }
       } else if (draftFields.publisherType === 'developer' && !isDeveloper && activeWorkspaceId === user.id) {
        // Roles are refreshed on the next visit so the open wizard is not redirected mid-publication.
        const { error } = await supabase.rpc('register_as_developer' as any, { _display_name: sqlNull(draftFields.contactName.trim() || null) });
        if (error) throw error;
       } else if (draftFields.publisherType === 'private' && !isPropertyOwner && activeWorkspaceId === user.id) {
        const { error } = await supabase.rpc('register_as_property_owner', { _display_name: sqlNull(draftFields.contactName.trim() || null) });
        if (error) throw error;
        await refetchRoles();
      }
      const source = draftFields.importedListing || imported;
       const photos: string[] = [];
       for (const url of Array.isArray(source?.photos) ? source.photos : []) {
         if (typeof url !== 'string' || !url.startsWith('https://')) continue;
         setPublishStage('שמירת תמונות המודעה');
          if (draftFields.listingId) { photos.push(url); continue; }
           const { data: mirrored, error: mirrorError } = await supabase.functions.invoke('mirror-external-image', { body: { url, source: 'yad2' } });
         if (mirrorError || !mirrored?.public_url) throw new Error('לא ניתן לשמור את תמונות המודעה מיד2. הטיוטה נשמרה.');
         photos.push(mirrored.public_url);
       }
      const clips: string[] = [];
      for (const file of [...draftFiles, ...draftVideos]) {
        setPublishStage(`העלאת ${file.name}`);
        let row: unknown;
        try {
          row = await uploadMediaToLibrary({ userId: user.id, fileName: file.name, data: file, mimeType: file.type, source: 'public_property_listing' });
        } catch (uploadError) {
          const reason = uploadError instanceof Error ? uploadError.message : 'שגיאת אחסון לא ידועה';
          throw new Error(`העלאת הקובץ "${file.name}" נכשלה: ${reason}`);
        }
        const url = (row as { public_url?: string | null })?.public_url;
        if (!url) continue;
        if (file.type.startsWith('video/')) clips.push(url); else photos.push(url);
      }
      const street = draftFields.street.trim();
      const address = [street, draftFields.houseNumber.trim()].filter(Boolean).join(' ') || draftFields.address.trim();
      const title = `${draftFields.propertyType.trim()} · ${draftFields.city.trim()}${draftFields.neighborhood.trim() ? ` · ${draftFields.neighborhood.trim()}` : ''}`;
      setPublishStage('שמירת פרטי הנכס');
      const payload = {
         user_id: user.id, workspace_owner_id: activeWorkspaceId, owner_id: user.id,
        slug: slugFor(user.id), property_title: title, description: draftFields.description.trim(), asking_price: toNum(draftFields.price) ?? 0,
        city: draftFields.city.trim(), neighborhood: draftFields.neighborhood.trim() || null, address,
        house_number: draftFields.houseNumber.trim() || null,
        apartment_number: draftFields.apartmentNumber.trim() || null,
         deal_type: draftFields.dealType, rooms: toNum(draftFields.rooms),
        sqm: toNum(draftFields.sqm) ?? toNum(draftFields.builtSqm),
         floor: draftFields.floor === 'קרקע' ? 0 : toInt(draftFields.floor),
          source_url: source?.source_url || null,
          external_id: source?.external_id || null,
         source_metadata: source?.source_metadata || {},
         additional_details: source || {},
         features: {
           ...(source ? { source_details: source } : {}),
          property_type: draftFields.propertyType.trim(),
          publisher_type: draftFields.publisherType,
          street: street || null,
           media_videos: Array.from(new Set([...(Array.isArray(source?.features?.media_videos) ? source.features.media_videos : []), ...importedVideoUrls(source), ...clips])),
          total_floors: draftFields.totalFloors && draftFields.totalFloors !== UNKNOWN_TOTAL_FLOORS ? draftFields.totalFloors : null,
          elevator: draftFields.elevator,
          elevator_count: draftFields.elevatorCount ?? (draftFields.elevator ? '1' : '0'),
          parking_count: draftFields.parkingCount ?? (draftFields.parking ? '1' : '0'),
          balcony_types: draftFields.balconyTypes ?? (draftFields.balcony ? ['מרפסת שמש'] : []),
          view_type: draftFields.viewType ?? (draftFields.openView ? 'נוף פתוח' : 'ללא נוף'),
          proximity: draftFields.proximity ?? [],
          mamad: draftFields.mamad ?? null,
          storage: draftFields.storage ?? null,
          bicycle_storage: draftFields.bicycleStorage ?? null,
          pets: draftFields.pets ?? null,
          accessibility: draftFields.accessibility ?? null,
          furnished: draftFields.furnished ?? null,
          parking: draftFields.parking,
          balcony: draftFields.balcony,
          condition: draftFields.condition || null,
          air_directions: draftFields.airDirections || null,
          open_view: draftFields.openView,
          arnona: draftFields.arnona || null,
          vaad_bayit: draftFields.vaadBayit || null,
          built_sqm: draftFields.builtSqm || null,
          garden_sqm: draftFields.gardenSqm || null,
          entry_date: draftFields.entryDate || null,
          area: draftFields.area || null,
          contact_name: draftFields.contactName || null,
          contact_whatsapp: normalizeIlPhone(draftFields.contactWhatsapp) || null,
          contact_email: draftFields.contactEmail?.trim() || null,
        },
        media_photos: photos, image_url: photos[0] ?? null,
         status: draftFields.brokerLicenseReview ? 'pending' : 'live', source: draftFields.listingId ? source?.source || 'manual' : source ? 'yad2' : 'manual', is_published: !draftFields.brokerLicenseReview, affiliate_enabled: !draftFields.brokerLicenseReview,
      };
      const { features: pricingFeatures, ...pricing } = brokersOnlyMode ? { features: {}, contact_options: undefined } as any : draftPricingPayload(draftFields, source?.contact_options ?? {});
      if (brokersOnlyMode) {
        // Brokers-only: save privately to My Properties, never to the public board or partner network.
        Object.assign(payload, { is_published: false, affiliate_enabled: false, asking_price: Number(draftFields.price) || null });
      } else {
        Object.assign(payload, pricing);
        Object.assign(payload.features, pricingFeatures);
        (payload.features as Record<string, unknown>).commission_terms_accepted_at = new Date().toISOString();
      }
      if (draftFields.brokerLicenseReview) (payload.features as Record<string, unknown>).awaiting_license_approval = true;
      if (source) (payload.features as Record<string, unknown>).office_listing = importTargetRef.current !== 'found';
      let request;
      // An imported ad may already sit in My Properties (saved during import): update that row instead of inserting a duplicate.
      let targetListingId = draftFields.listingId || null;
      if (!targetListingId && source && activeWorkspaceId) {
        const externalId = (source as Record<string, any>).external_id;
        if (externalId) {
          const { data: match } = await supabase.from('listings').select('id').eq('external_id', String(externalId)).eq('workspace_owner_id', activeWorkspaceId).order('updated_at', { ascending: false }).limit(1);
          targetListingId = (match?.[0]?.id as string | undefined) ?? null;
        }
        if (!targetListingId && source.source_url) {
          const { data: match } = await supabase.from('listings').select('id').eq('source_url', String(source.source_url)).eq('workspace_owner_id', activeWorkspaceId).order('updated_at', { ascending: false }).limit(1);
          targetListingId = (match?.[0]?.id as string | undefined) ?? null;
        }
      }
      if (targetListingId && activeWorkspaceId) {
        const { data: existing, error: readError } = await supabase.from('listings').select('features, contact_options, source_metadata, additional_details,status,canonical_duplicate_of').eq('id', targetListingId).eq('workspace_owner_id', activeWorkspaceId).single();
        if (readError) throw readError;
        if (isTerminalListing(existing.status) || existing.canonical_duplicate_of) throw new Error('נכס שנמכר או הוסר אינו זמין לפרסום מחדש');
        const { slug, user_id, owner_id, workspace_owner_id, affiliate_enabled, ...updates } = payload;
        request = supabase.from('listings').update({ ...updates, contact_options: { ...(existing.contact_options as object || {}), ...(pricing.contact_options ?? {}) }, features: { ...(existing.features as object || {}), ...payload.features }, source_metadata: { ...(existing.source_metadata as object || {}), publication_error: null }, additional_details: existing.additional_details } as never).eq('id', targetListingId).eq('workspace_owner_id', activeWorkspaceId);
      } else request = supabase.from('listings').insert(payload as never);
      const { data, error } = await request.select('id').single();
      if (error) throw error;
      if (data?.id) void supabase.functions.invoke('neighborhood-perks', { body: { listing_id: data.id, force: true } });
      await clearPublicListingDraft(draftScope).catch(() => {});
      void queryClient.invalidateQueries({ queryKey: ['my-ad-recovery'] });
      onRecovered?.();
      void queryClient.invalidateQueries({ queryKey: ['owner-listings'] });
      void queryClient.invalidateQueries({ queryKey: ['ready-board-properties'] });
       void queryClient.invalidateQueries({ queryKey: ['my-ads-stats'] });
      if (draftFields.brokerLicenseReview) toast.success(BROKER_LICENSE_REVIEW_MESSAGE, { duration: 10000, description: 'המודעה נשמרה וממתינה לאישור מנהל.' });
      else { toast.success(allLeadPricesZero(draftFields) ? 'הנכס פורסם למתווכים שותפים מורשים בלבד' : 'הנכס פורסם בלוח השיתופי');
       celebratePublication(publicationAudio.current); }
       publicationAudio.current = null;
       initializedPublisher.current = '';
        setConfirming(false); setOpen(false); setFields(EMPTY_PUBLIC_LISTING_DRAFT); setFiles([]); setVideos([]); setRolePicked(false); setSeeker(false); setManualDeal(false); setStep(0); setImportSlide(false); setImported(null); setImportUrl(''); setReviewMode(false);
      const publishedListingId = (data as { id?: string } | null)?.id;
      // Rita welcome WhatsApp for first-time posters (once per user, best-effort).
      try {
        const welcomeKey = `rita-welcome-sent:${user.id}`;
        const phone = (draftFields.contactWhatsapp || '').replace(/\D/g, '');
        if (phone.length >= 9 && !localStorage.getItem(welcomeKey)) {
          localStorage.setItem(welcomeKey, '1');
          const name = draftFields.contactName.trim() || 'שלום';
          const address = [street, draftFields.city].filter(Boolean).join(', ');
          const audience = allLeadPricesZero(draftFields) ? 'פורסם למתווכים שותפים מורשים בלבד ואינו מוצג בלוח הציבורי לכל השותפים' : 'פורסם בלוח הנדל״ן השיתופי';
          const message = `היי ${name}, ברוכים הבאים ל-TORAFF!\n\nהנכס שלך${address ? ` ב${address}` : ''} ${audience}.\n\nהפצה לקבוצות תלויה בחיבור הקבוצות ובהרשאות הפרסום בחשבון.\n\nלכל שאלה אפשר לענות כאן. ריטה, TORAFF`;
          void supabase.functions.invoke('send-whatsapp', { body: { phone_number: phone, message, listing_id: publishedListingId } })
            .then(({ error: waErr }) => { if (waErr) console.warn('welcome whatsapp failed', waErr); });
        }
      } catch { /* never block posting */ }
      // Celebrate first; redirect to the public listings board only after the
      // confetti (and its sound) have finished playing.
      window.setTimeout(() => {
        navigate('/public-listings', { replace: true, state: { publishedListingId } });
      }, 5000);
    } catch (error) {
       void publicationAudio.current?.close().catch(() => {});
       publicationAudio.current = null;
      const e = error as { message?: string; details?: string; hint?: string } | null;
      const message = (error instanceof Error ? error.message : [e?.message, e?.details, e?.hint].filter(Boolean).join(' · ')) || 'שגיאה לא ידועה';
      console.error('public listing publish failed', error);
       const friendly = message.includes('row-level security') || message.includes('permission')
          ? `אין הרשאה לפרסם את הנכס בחשבון הזה (${message})`
          : message;
      const detailedError = `${publishStage || 'פרסום'}: ${friendly}`;
      setPublishError(detailedError);
      await saveDraft({ ...draftFields, publicationError: detailedError }, draftFiles, draftVideos).catch(() => {});
      toast.error('פרסום הנכס נכשל והטיוטה נשמרה', { description: detailedError });
    } finally {
      setPublishing(false);
    }
  };

  useEffect(() => {
    // Developers publish projects, not ads: a leftover ad draft must never
    // auto-open the wizard (which would bounce them off the public board).
    if (!autoResume || !user?.id || resumed || entryPending || isDeveloper) return;
    setResumed(true);
    void readPublicListingDraft('visitor').then((draft) => {
      if (!draft) return;
      setFields(draft); setFiles(draft.files ?? []); setVideos(draft.videos ?? []);
      // Restore silently: the wizard opens only on an explicit "פרסום חינם" click.
      setReviewMode(true); setExpandedStep(`step-${draft.resumeStep || 0}`);
    });
  }, [autoResume, user?.id, resumed, entryPending, isDeveloper]);

  const stepValid = () => {
    if (step === 2) return Boolean(fields.propertyType);
    if (step === 3) return Boolean(fields.city.trim() && (fields.street.trim() || fields.address.trim()) && validFloorPair(fields.floor, fields.totalFloors));
    if (step === 4) return Boolean(fields.rooms);
    if (step === 5) return Boolean(fields.sqm || fields.builtSqm);
    if (step === 8) return Boolean(Number(fields.price) > 0 && (brokersOnlyMode || fields.commissionTermsAccepted));
    return true;
  };
  const goNext = async () => {
    if (!stepValid()) { toast.error('יש להשלים את שדות החובה לפני המעבר'); return; }
    try { await saveDraft(); } catch { /* draft saving is best-effort */ }
    setStep((current) => Math.min(current + 1, STEP_TITLES.length - 1));
  };

  const pickAndAdvance = async <K extends 'publisherType' | 'dealType' | 'propertyType'>(key: K, value: PublicListingDraftFields[K]) => {
    const nextFields = { ...fields, [key]: value };
    setFields(nextFields);
    try { await saveDraft(nextFields); } catch { /* best effort */ }
    if (reviewMode) {
      // Single-choice cards close and open the next card after a pick.
      const current = Number(expandedStep.replace('step-', ''));
      if (Number.isFinite(current) && current > 0) setExpandedStep(current + 1 < STEP_TITLES.length ? `step-${current + 1}` : '');
      return;
    }
    if (step === 0 && key === 'dealType' && manualDeal) {
      // Manual creation: the deal type is its first question, then the form opens.
      setManualDeal(false); setStep(1); setReviewMode(true); setExpandedStep('step-2');
      return;
    }
    if (step === 0 && (key === 'publisherType' || key === 'dealType')) {
      setImportOption(null);
      setFields({ ...nextFields, publisherType: nextFields.publisherType || (isBroker ? 'broker' : 'private') });
      setImportSlide(true);
      return;
    }
    setStep((current) => Math.min(current + 1, STEP_TITLES.length - 1));
  };

  const addMedia = (incoming: File[], kind: 'image' | 'video') => {
    const valid = incoming.filter((file) => {
      const expected = kind === 'image' ? file.type.startsWith('image/') : file.type.startsWith('video/');
      const maxSize = kind === 'image' ? MAX_IMAGE_SIZE : MAX_VIDEO_SIZE;
      if (!expected) toast.error(`הקובץ ${file.name} אינו ${kind === 'image' ? 'תמונה' : 'סרטון'} תקין`);
      else if (file.size > maxSize) toast.error(`הקובץ ${file.name} גדול מדי`, { description: `הגודל המרבי הוא ${kind === 'image' ? '15MB' : '100MB'}.` });
      return expected && file.size <= maxSize;
    });
    const update = (current: File[], limit: number) => {
      const merged = [...current];
      for (const file of valid) {
        if (!merged.some((item) => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified)) merged.push(file);
      }
      if (merged.length > limit) toast.error(`ניתן להעלות עד ${limit} קבצים מסוג זה`);
      return merged.slice(0, limit);
    };
    if (kind === 'image') setFiles((current) => update(current, 20));
    else setVideos((current) => update(current, 3));
  };

  const submit = async (marketingReviewed = false, marketingAccepted = fields.marketingAccepted) => {
    if (pricingOnly) {
      if (!user || !fields.listingId || (adminOnlyEdit && !adminUnlocked)) return;
      const targetWorkspace = pricingEditWorkspace(fields.importedListing ?? {}, user.id, activeWorkspaceId, isSuperAdmin);
      if (!targetWorkspace) { toast.error('אין הרשאה לערוך את התגמולים של מודעה זו'); return; }
      setPublishing(true);
      const outcome = await commitPricingEdit({
        commit: async () => {
          const pricing = draftPricingPayload(fields, imported?.contact_options ?? fields.importedListing?.contact_options ?? {});
          const { error } = await supabase.from('listings').update({
            ...pricing, asking_price: Number(fields.price),
            features: { ...(fields.importedListing?.features && !Array.isArray(fields.importedListing.features) ? fields.importedListing.features : { amenity_labels: fields.importedListing?.features ?? [] }), ...pricing.features },
          }).eq('id', fields.listingId!).eq('workspace_owner_id', targetWorkspace).select('id').single();
          if (error) throw error;
        },
        // The write is committed: confirm and dismiss the editor before caches refresh,
        // so a failing background refresh can never leave an already-saved dialog open.
        onCommitted: () => { toast.success('התגמולים נשמרו'); setOpen(false); onRecovered?.(); },
        refresh: () => Promise.all([
          queryClient.invalidateQueries({ queryKey: ['public-commission-pricing'] }),
          queryClient.invalidateQueries({ queryKey: ['public-listing-expanded'] }),
          queryClient.invalidateQueries({ queryKey: ['affiliate-marketplace'] }),
        ]),
      });
      if (outcome.committed === false) {
        const error = outcome.error as { message?: string } | null;
        toast.error('לא ניתן לשמור את התגמולים', { description: error?.message });
      }
      setPublishing(false);
      return;
    }
    if (roleNeedsOwnerDeclaration && !fields.ownerDeclarationAccepted) { toast.error('יש לאשר את הצהרת הבעלות והרשאת הפרסום'); return; }
    const missing = missingAdFields(fields);
    if (missing.length) { toast.error(`יש להשלים: ${missing.join(' · ')}`); return; }
    if (!fields.city.trim() || !(fields.street.trim() || fields.address.trim()) || !fields.propertyType.trim() || !fields.price) {
      return;
    }
    if (!fields.contactName.trim() || fields.contactWhatsapp.replace(/\D/g, '').length < 9) {
      toast.error('יש למלא שם ומספר ווטסאפ'); return;
    }
    if (fields.contactName.trim().split(/\s+/).length < 2) {
      toast.error('יש למלא שם פרטי ושם משפחה'); return;
    }
    if (!fields.termsAccepted) { toast.error('יש לאשר את התקנון'); return; }
    if (!brokersOnlyMode && !fields.commissionTermsAccepted) { toast.error('יש לאשר שקראת והבנת את מנגנון העמלות'); return; }
    {
      const n = (v: unknown) => { const x = Number(String(v ?? '').replace(/[^\d.]/g, '')); return String(v ?? '').trim() === '' || Number.isNaN(x) ? null : x; };
      const amounts = [n(fields.commissionForm), n(fields.commissionWhatsapp), n(fields.commissionPhone)];
      if (amounts.some((a) => a != null && (a < 0 || a > 500))) { toast.error('עמלה לפנייה חייבת להיות בין ₪0 ל-₪500'); return; }
      const caps = [n(fields.limitForm), n(fields.limitWhatsapp), n(fields.limitPhone)];
      if (caps.some((c) => c != null && (!Number.isInteger(c) || c < 1 || c > 50))) { toast.error('מגבלה יומית חייבת להיות מספר שלם בין 1 ל-50'); return; }
    }
    if (!confirming) {
      if (publisherMarketingDecision(marketingAccepted, marketingReviewed) === 'explain') { setMarketingInfoOpen(true); return; }
      setConfirming(true); return;
    }
    if (user) publicationAudio.current = preparePublicationSound();
    try {
      await saveDraft();
      if (!user) { pendingAuthPublish.current = { fields: { ...fields, marketingAccepted }, files, videos }; authThenConfirm.current = false; setGuestStage('otp'); setGuestLicense(fields.brokerLicense ?? ''); setOtpOpen(true); return; }
      await publish();
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'שגיאת אחסון בדפדפן';
      setPublishError(`שמירת הטיוטה: ${reason}`);
      toast.error('לא ניתן לשמור את הטיוטה בדפדפן', { description: reason });
    }
  };

  const isLast = step === STEP_TITLES.length - 1;

  // Imported Yad2 ads are kept in the active workspace inventory so brokers never lose them.
  const saveToMyProperties = async (row: Record<string, any>, knownId: string | null = null) => {
    if (!activeWorkspaceId) { setMyPropsSave('error'); return; }
    setMyPropsSave('saving');
    try {
      const findId = async () => {
        if (row.external_id) {
          const { data } = await supabase.from('listings').select('id').eq('source', 'yad2').eq('external_id', String(row.external_id)).eq('workspace_owner_id', activeWorkspaceId).limit(1);
          if (data?.[0]?.id) return data[0].id as string;
        }
        if (row.source_url) {
          const { data } = await supabase.from('listings').select('id').eq('source_url', String(row.source_url)).eq('workspace_owner_id', activeWorkspaceId).limit(1);
          if (data?.[0]?.id) return data[0].id as string;
        }
        return null;
      };
      let id = knownId ?? await findId();
      if (!id && row.source_url) {
        await supabase.functions.invoke('yad2-unlocker', { body: { url: row.source_url, limit: 1, pages: 1, import_item: true } });
        id = await findId();
      }
      if (!id) throw new Error('not_saved');
      const target = importTargetRef.current;
      const { data: cur } = await supabase.from('listings').select('features').eq('id', id).single();
      await supabase.from('listings').update({ features: { ...((cur?.features as object) || {}), office_listing: target !== 'found' }, ...(target === 'found' ? {} : { deal_type: target }) } as never).eq('id', id);
      ['found-listings', 'sidebar-counts'].forEach(k => void queryClient.invalidateQueries({ queryKey: [k] }));
      setMyPropsSave('saved');
      queryClient.invalidateQueries({ queryKey: ['properties-search'] });
      toast.success('הנכס נשמר בנכסים שלי');
    } catch {
      setMyPropsSave('error');
    }
  };

  importYad2Ref.current = (value?: string) => importYad2(value);
  const importYad2 = async (value = importUrl) => {
    if (importInFlight.current) return;
    if (!user) { savePendingYad2Import({ kind: 'single', url: value.trim(), publisherType: fields.publisherType }); navigate('/auth', { state: { returnTo: window.location.pathname } }); return; }
    clearPendingYad2Import();
    let url: URL;
    // Accept any Yad2 link: standard ads, regional paths, short (/s/...) and share links, any subdomain.
    const raw = value.trim().match(/(?:https?:\/\/)?(?:[a-z0-9-]+\.)*yad2\.co\.il\/\S*/i)?.[0] ?? value.trim();
    try { url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { setPublishError('יש להדביק קישור תקין ליד2, או להמשיך ללא ייבוא'); return; }
    if (!/(^|\.)yad2\.co\.il$/i.test(url.hostname)) { setPublishError('יש להדביק קישור מיד2, או להמשיך ללא ייבוא'); return; }
    url.protocol = 'https:';
    const isItem = /\/realestate\/item\//i.test(url.pathname);
    const sourceUrl = isItem ? `${url.origin}${url.pathname}` : url.toString();
    importInFlight.current = true;
    setImporting(true); setPublishError(''); setImportStage('בודק מודעה שמורה או מייבא פרטים מיד2…');
    try {
      const token = url.pathname.match(/\/realestate\/item\/(?:[a-z0-9-]+\/)?([a-z0-9]+)(?=[\/?#]|$)/i)?.[1] ?? null;
      const target = token ? `https://www.yad2.co.il/realestate/item/${token}` : sourceUrl;
      const choice = await checkYad2BeforeImport(target);
      if (choice === 'skip') return;
      if (choice === 'draft') {
        if (!activeWorkspaceId) throw new Error('יש לבחור משרד פעיל');
        const id = await createInactiveYad2Draft(target, activeWorkspaceId);
        const { data: draft, error } = await supabase.from('listings').select('*').eq('workspace_owner_id', activeWorkspaceId).eq('id', id).single();
        if (error) throw error;
        setFields({ ...listingToDraft(draft), listingId: id, publisherType: fields.publisherType, contactName: publisherName, contactWhatsapp: publisherPhone });
        setImportSlide(false); setReviewMode(true); setStep(0); setExpandedStep('step-2'); setMyPropsSave('saved');
        void queryClient.invalidateQueries({ queryKey: ['properties-search'] });
        return;
      }
      const saved = await readRecentYad2Listing(token, activeWorkspaceId);
      const { data: u, error } = saved ? { data: saved, error: null } : await supabase.functions.invoke('yad2-unlocker', { body: { url: target, limit: 1, pages: 1, import_item: true } });
      if (error || u?.error) {
        const response = (error as { context?: Response } | null)?.context;
        const details = response ? await response.clone().json().catch(() => null) : null;
        throw new Error(details?.detail || u?.detail || 'לא ניתן לטעון את המודעה כרגע. אפשר להמשיך ולמלא ידנית.');
      }
      const row = (Array.isArray(u?.results) ? u.results : []).find((r: any) => !token || String(r.external_id ?? '').toLowerCase() === token.toLowerCase());
      if (!row) throw new Error('לא התקבלו פרטים למודעה הזאת. אפשר להמשיך ידנית.');
      const attrs = row.attributes ?? {};
      const d = { ...row,
        address: [row.address, row.house_number].filter(Boolean).join(' '),
        total_floors: attrs.total_floors ?? attrs.totalFloors,
        description: row.long_description || row.description || row.short_description,
        listing_type: row.deal_type,
        property_type: attrs.property_type ?? row.property_type,
        elevator: attrs.elevator, parking: attrs.parking,
      };
      setImportStage(u.served_from === 'pool_stale' || u.served_from === 'item_cache_stale' ? 'מוצגים הפרטים האחרונים שנשמרו. רענון נוסף יהיה זמין בתום 24 שעות.' : u.cached ? 'המודעה נטענה מהמאגר השמור' : 'פרטי המודעה נשמרו');
      const types: Record<string, string> = { apartment: 'דירה', garden_apartment: 'דירת גן', penthouse: 'פנטהאוז', duplex: 'דופלקס', private_house: 'בית פרטי', cottage: 'בית פרטי', studio: 'סטודיו', commercial: 'משרד', land: 'מגרש', loft: 'דירה', other: 'דירה' };
      const src = d;
      setImported({ ...src, source_url: sourceUrl }); setImportSlide(false);
      const addr = String(src.address || '').trim();
      const m = addr.match(/^(.*?)[\s,]+(\d+[א-ת]?)\s*$/);
      const street = m ? m[1].trim() : addr;
      const houseNumber = m ? m[2] : '';
      const str = (v: unknown) => (v == null || v === '' ? '' : String(v));
      const base: PublicListingDraftFields = { ...EMPTY_PUBLIC_LISTING_DRAFT, publisherType: fields.publisherType, contactName: fields.contactName, contactWhatsapp: fields.contactWhatsapp, contactEmail: fields.contactEmail };
      const next: PublicListingDraftFields = { ...base, importedListing: { ...src, source_url: sourceUrl }, city: src.city || base.city, address: addr || base.address, street: street || base.street, houseNumber: houseNumber || base.houseNumber, neighborhood: src.neighborhood || base.neighborhood, price: str(src.price) || base.price, propertyType: types[src.property_type] || src.property_type || base.propertyType || '', dealType: src.listing_type === 'rent' ? 'rent' : 'sale', rooms: str(src.rooms) || base.rooms, sqm: str(src.sqm) || base.sqm, floor: str(src.floor) || base.floor, totalFloors: str(src.total_floors) || base.totalFloors, description: src.description || base.description, elevator: Boolean(src.elevator), parking: Number(src.parking) > 0, contactWhatsapp: str(src.owner_phone) || base.contactWhatsapp, contactName: str(src.owner_name) || base.contactName || publisherName };
      if (isBroker) { next.publisherType = 'broker'; next.contactName = fields.contactName || publisherName; next.contactWhatsapp = fields.contactWhatsapp || publisherPhone; }
      setFields(next); setFiles([]); setVideos([]);
      setStep(0);
      setReviewMode(true); setExpandedStep('step-2');
      try { await saveDraft(next, [], []); } catch { /* best effort */ }
      void saveToMyProperties({ ...src, source_url: sourceUrl }, u?.listing_id ?? null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      // Technical scraper failures (English, URLs, provider codes) never reach the broker as is.
      setPublishError(msg && /[\u0590-\u05ff]/.test(msg) && !/https?:\/\//.test(msg) ? msg : 'הייבוא מיד2 לא זמין כרגע. אפשר לנסות שוב בעוד כמה דקות, או להמשיך ולמלא את הפרטים ידנית.');
    }
    finally { importInFlight.current = false; setImporting(false); }
  };


  const stepFilled = (i: number): boolean => {
    const f = fields;
    const photos = Array.isArray((f.importedListing as any)?.photos) ? (f.importedListing as any).photos.length : 0;
    switch (i) {
      case 0: return Boolean(f.publisherType);
      case 1: return Boolean(f.dealType);
      case 2: return Boolean(f.propertyType);
      case 3: return Boolean(f.city.trim() && (f.street.trim() || f.address.trim()) && validFloorPair(f.floor, f.totalFloors));
      case 4: return Boolean(f.rooms);
      case 5: return Boolean(f.sqm || f.builtSqm);
      case 6: return photos > 0 || files.length > 0 || videos.length > 0;
      case 7: return Boolean(f.contactName?.trim().split(/\s+/).length >= 2 && f.contactWhatsapp.replace(/\D/g, '').length >= 9 && (f.publisherType !== 'broker' || isBroker || !user || brokerLicenseSchema.safeParse(f.brokerLicense ?? '').success));
      case 8: return brokersOnlyMode ? Number(f.price) > 0 : pricingCardComplete(f);
      default: return false;
    }
  };

  // The publish button stays disabled until every mandatory detail is complete.
  const hasMedia = (Array.isArray((fields.importedListing as any)?.photos) ? (fields.importedListing as any).photos.length : 0) > 0 || importedVideoUrls(fields.importedListing).length > 0 || files.length > 0 || videos.length > 0;
  // Brokers-only: no commissions or partner rewards, so nothing about them is ever missing.
  const COMMISSION_ITEMS = ['עמלה לפחות לסוג פנייה אחד', 'עמלת סגירה', 'אישור מנגנון העמלות'];
  const missingPublish = useMemo(() => missingPublishFields(fields, hasMedia, roleNeedsOwnerDeclaration).filter(item => !brokersOnlyMode || !COMMISSION_ITEMS.includes(item)), [fields, hasMedia, roleNeedsOwnerDeclaration, brokersOnlyMode]);
  const pricingMissing = pricingCardMissing(fields).filter(item => !brokersOnlyMode || item === 'מחיר הנכס');
  const canPublish = missingPublish.length === 0 && (fields.publisherType !== 'broker' || isBroker || !user || brokerLicenseSchema.safeParse(fields.brokerLicense ?? '').success);

  const renderStep = (step: number) => (
    <>
          {step === 0 && !importSlide && !rolePicked && !seeker && (
            <div className="mx-auto flex h-full w-full max-w-lg flex-col justify-center space-y-2 text-center">
              <p className="text-center text-[19px] font-semibold text-muted-foreground">מי מפרסם?</p>
              <div className="grid grid-cols-1 gap-2">
                {([['private', 'מוכר / משכיר'], ['seeker', 'קונה / שוכר'], ['broker', 'מתווך / סוכנות'], ['developer', 'יזם / קבלן']] as const).map(([value, label]) => (
                  <Button key={value} type="button" variant={fields.publisherType === value && rolePicked ? 'default' : 'outline'} className="h-auto p-4 text-base font-bold" onClick={() => {
                    if (value === 'seeker') { setSeeker(true); return; }
                    const next = { ...fields, publisherType: value as PublicListingDraftFields['publisherType'] };
                    setFields(next); setRolePicked(true); setImportOption(null); setImportSlide(true); void saveDraft(next).catch(() => {});
                  }}>{label}</Button>
                ))}
              </div>
            </div>
          )}
          {step === 0 && !importSlide && seeker && (
            <div className="mx-auto flex h-full w-full max-w-lg flex-col justify-center space-y-2 text-center">
              <p className="text-center text-[19px] font-semibold text-muted-foreground">מה אתם מחפשים?</p>
              <div className="grid grid-cols-2 gap-2">
                {([['sale', 'קונה', 'נכס לקנייה'], ['rent', 'שוכר', 'נכס לשכירות']] as const).map(([value, role, label]) => (
                  <Button key={value} type="button" variant="outline" className="h-auto flex-col gap-0.5 p-4 text-base font-bold" onClick={() => {
                    setSeeker(false); setOpen(false);
                    window.dispatchEvent(new CustomEvent('toraff:board-seeker-intent', { detail: { dealType: value, role } }));
                  }}><span>{role}</span><span className="text-xs font-medium text-muted-foreground">{label}</span></Button>
                ))}
              </div>
            </div>
          )}
          {step === 0 && !importSlide && rolePicked && manualDeal && (
            <div className="mx-auto flex h-full w-full max-w-lg flex-col justify-center space-y-2 text-center">
              <p className="text-center text-[19px] font-semibold text-muted-foreground">סוג המודעה</p>
              <div className="grid grid-cols-2 gap-2">
                {(fields.publisherType === 'private'
                  ? ([['sale', 'מוכר', 'למכירה'], ['rent', 'משכיר', 'להשכרה']] as const)
                  : ([['sale', '', 'למכירה'], ['rent', '', 'להשכרה']] as const)).map(([value, role, label]) => (
                  <Button key={value} type="button" variant={fields.dealType === value ? 'default' : 'outline'} className="h-auto flex-col gap-0.5 p-4 text-base font-bold" onClick={() => void pickAndAdvance('dealType', value)}>{role ? <><span>{role}</span><span className="text-xs font-medium text-muted-foreground">{label}</span></> : label}</Button>
                ))}
              </div>
            </div>
          )}
          {step === 0 && importSlide && (
            <div className={cn("flex h-full flex-col space-y-4", !inline && "min-h-[55dvh] justify-center")}>
              <div className="space-y-4 pt-1">
                  {pickTarget && !targetChosen && <div className={cn("space-y-2.5", inline && "flex min-h-[calc(100dvh-16rem)] flex-col justify-center")}>
                    <p className="text-center text-[19px] font-semibold">איזה נכס מוסיפים?</p>
                    <div role="radiogroup" aria-label="סוג הנכס" className="grid grid-cols-3 gap-2">
                      {([['sale', 'נכס למכירה', 'saleProperties'], ['rent', 'נכס להשכרה', 'rentProperties'], ['found', 'נכס שמצאתי', 'foundProperties']] as const).map(([value, label, entity]) => { const E = ENTITY_ICONS[entity]; const on = false; return (
                        <button key={value} type="button" role="radio" aria-checked={on} onClick={() => { setImportTarget(value); if (value !== 'found') setFields(f => ({ ...f, dealType: value })); setImportCard(c => c ?? 'single'); setTargetChosen(true); }}
                          className={`flex flex-col items-center gap-1 rounded-xl border-2 px-1 py-2.5 text-sm font-bold transition ${on ? 'border-success bg-success/10' : 'border-border bg-background hover:bg-muted/50'}`}>
                          <E.icon className={`h-5 w-5 ${E.color}`} aria-hidden />{label}
                        </button>); })}
                    </div>
                    {importTarget === 'found' && <p className="text-xs text-muted-foreground">דירה שראית ביד2 או ששמרת עבור קונים. אפשר לשייך אותה ללקוחות אחרי הייבוא.</p>}
                  </div>}
                  {(!pickTarget || targetChosen) && showImportChoices && !importOption && <div className="grid grid-cols-2 gap-2">
                    <Button type="button" variant="outline" className="h-16 text-base font-bold" aria-expanded={importOption === 'yad2'} onClick={() => setImportOption('yad2')}>ייבוא מיד2</Button>
                    <Button type="button" variant="outline" className="h-16 text-base font-bold" aria-expanded={importOption === 'mine'} onClick={() => setImportOption('mine')}>הנכסים שלי ({readyProperties?.length ?? 0})</Button>
                  </div>}
                  {(!pickTarget || targetChosen) && (!showImportChoices || importOption === 'yad2') && (
                    <CollapsibleCard title="יבוא מודעה בודדת מיד 2" open={importCard === 'single' || importCard === null || importing} onToggle={() => setImportCard(c => c === 'single' || c === null ? 'none' : 'single')}>
                                            <div role="tablist" className="grid grid-cols-2 gap-1 rounded-md bg-muted p-1">
                        <button type="button" role="tab" aria-selected={yad2Mode === 'url'} className={`rounded px-2 py-1.5 text-sm font-semibold ${yad2Mode === 'url' ? 'bg-background shadow-xs' : 'text-muted-foreground'}`} onClick={() => setYad2Mode('url')}>קישור למודעה</button>
                        <button type="button" role="tab" aria-selected={yad2Mode === 'search'} className={`rounded px-2 py-1.5 text-sm font-semibold ${yad2Mode === 'search' ? 'bg-background shadow-xs' : 'text-muted-foreground'}`} onClick={() => setYad2Mode('search')}>חיפוש חופשי ביד2</button>
                      </div>
                      {yad2Mode === 'search' ? <Yad2FreeTextSearch key={yad2Seed} initialQuery={yad2Seed} importing={importing} onImport={url => { setImportOption('yad2'); setImportUrl(url); void importYad2(url); }} /> : null}
                      {yad2Mode === 'search' && <p className="flex items-start gap-1.5 text-[14px] leading-6 text-muted-foreground/70">
                        <TooltipProvider delayDuration={150}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <button type="button" aria-label="פירוט על הזכויות לנכס שמיובא" className="mt-0.5 shrink-0 rounded-full text-muted-foreground/70 transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
                                <Info className="h-3.5 w-3.5" />
                              </button>
                            </TooltipTrigger>
                            <TooltipContent side="top" className="max-w-[260px] text-[13px] leading-6">
                              <p>TORAFF היא פלטפורמה טכנולוגית לאחסון ולשיתוף פעולה בלבד. יש להוסיף רק נכסים שבבלעדיותך או שהוסמכת לשווק; האחריות על הנכס, התמונות והפרטים חלה עליך. פירוט מלא בתקנון.</p>
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                        <span>בהדבקת הקישור {gender === 'female' ? 'את מצהירה' : 'אתה מצהיר'} שיש לך הזכות המלאה לשווק את הנכס ולהשתמש בתמונות ובפרטיו.</span>
                      </p>}
                      {yad2Mode === 'url' && <>
                      <Input id="yad2-import-url" dir="ltr" type="url" placeholder="https://www.yad2.co.il/realestate/item/tel-aviv-area/abc123" className="text-[16px] placeholder:text-muted-foreground/35" value={importUrl} onChange={e => { setImportOption('yad2'); setImportUrl(cleanYad2Paste(e.target.value)); }} onFocus={e => e.currentTarget.select()} onPaste={e => { e.preventDefault(); setImportOption('yad2'); const pasted = e.clipboardData.getData('text').trim(); setImportUrl(pasted.match(/(?:https?:\/\/)?(?:[a-z0-9-]+\.)*yad2\.co\.il\/[^\s<>]+/i)?.[0] ?? pasted); setPublishError(''); }} />
                      <p className="flex items-start gap-1.5 text-[14px] leading-6 text-muted-foreground/70">
                        <TooltipProvider delayDuration={150}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <button type="button" aria-label="פירוט על הזכויות לנכס שמיובא" className="mt-0.5 shrink-0 rounded-full text-muted-foreground/70 transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
                                <Info className="h-3.5 w-3.5" />
                              </button>
                            </TooltipTrigger>
                            <TooltipContent side="top" className="max-w-[260px] text-[13px] leading-6">
                              <p>TORAFF היא פלטפורמה טכנולוגית לאחסון ולשיתוף פעולה בלבד. יש להוסיף רק נכסים שבבלעדיותך או שהוסמכת לשווק; האחריות על הנכס, התמונות והפרטים חלה עליך. פירוט מלא בתקנון.</p>
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                        <span>בהדבקת הקישור {gender === 'female' ? 'את מצהירה' : 'אתה מצהיר'} שיש לך הזכות המלאה לשווק את הנכס ולהשתמש בתמונות ובפרטיו.</span>
                      </p>
                      {!importing && <Button type="button" className="h-11 w-full gap-2 bg-success text-base font-bold text-success-foreground hover:bg-success/90" disabled={!importUrl.trim()} onClick={() => { const v = importUrl.trim(); if (isYad2ItemUrl(v)) void importYad2(v); else { setYad2Seed(v); setYad2Mode('search'); } }}>{importUrl.trim() && !isYad2ItemUrl(importUrl) ? <><Search className="h-4 w-4" />חיפוש ביד2</> : 'יבוא המודעה'}</Button>}</>}
                      {importing && <div role="status" aria-live="polite" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />{importStage}</div>}
                    </CollapsibleCard>
                  )}
                  {(!pickTarget || targetChosen) && (fields.publisherType === 'broker' || fields.publisherType === 'developer') && (!showImportChoices || importOption === 'yad2') && <Yad2AgencyImport publisherType={fields.publisherType} open={importCard === 'agency'} onToggle={() => setImportCard(c => c === 'agency' ? 'none' : 'agency')} />}
                  {(!pickTarget || targetChosen) && showImportChoices && importOption === 'mine' && <MyPropertiesPicker key={draftScope} />}
                  {(!pickTarget || targetChosen) && !yad2Only && !inline && <Button type="button" variant="outline" className="mx-auto mt-6 block h-12 w-full max-w-xs text-[17px] font-semibold" onClick={() => { setPublishError(''); setImportSlide(false); setImportOption(null); setManualDeal(true); if (importTarget !== 'found') setFields(f => ({ ...f, dealType: importTarget })); }}>הזנה ידנית בלי יבוא</Button>}

                </div>
            </div>
          )}

          {step === 1 && (
            <div className="grid grid-cols-2 gap-3">
              {([['rent', 'השכרה'], ['sale', 'מכירה']] as const).map(([value, label]) => (
                <Button
                  key={value}
                  type="button"
                  variant={fields.dealType === value ? 'default' : 'outline'}
                  onClick={() => void pickAndAdvance('dealType', value)}
                  className={cn(
                    'h-auto px-2 py-[7px] text-center text-base font-bold leading-none hover:bg-transparent hover:text-inherit',
                    fields.dealType === value && (value === 'rent'
                      ? 'border-sale bg-sale text-sale-foreground hover:bg-sale hover:text-sale-foreground'
                      : 'border-success bg-success text-success-foreground hover:bg-success hover:text-success-foreground'),
                  )}
                >
                  {label}
                </Button>
              ))}
            </div>
          )}

          {step === 2 && <ChoiceGrid options={PROPERTY_TYPES} value={fields.propertyType} onPick={(option) => void pickAndAdvance('propertyType', option)} />}

          {step === 3 && (
            <div className="space-y-3">
              <AddressAutocomplete
                value={addressLine}
                onPick={(place) => { setAddressResolved(true); setFields((current) => ({
                  ...current,
                   street: place.street,
                   houseNumber: place.house_number,
                   neighborhood: place.neighborhood,
                   city: place.city,
                   area: place.area,
                   address: place.formatted_address,
                })); }}
              />
              {addressResolved && <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.7fr)] gap-2">
                <div className="min-w-0"><Input aria-label="עיר *" placeholder="עיר *" id="wizard-city" className="min-w-0 px-2 text-base" value={fields.city} onChange={(e) => set('city', e.target.value)} /></div>
                <div className="min-w-0"><Input aria-label="רחוב *" placeholder="רחוב *" id="wizard-street" className="min-w-0 px-2 text-base" value={fields.street} onChange={(e) => set('street', e.target.value)} /></div>
                <div className="min-w-0"><Input aria-label="מספר בית" placeholder="מספר בית" id="wizard-house" className="min-w-0 px-2 text-base" inputMode="text" value={fields.houseNumber} onChange={(e) => set('houseNumber', e.target.value)} /></div>
              </div>}
              {addressResolved && <div className="grid grid-cols-2 gap-3">
                {fields.neighborhood && <div><Input aria-label="שכונה" placeholder="שכונה" value={fields.neighborhood} onChange={(e) => set('neighborhood', e.target.value)} /></div>}
                {fields.area && <div><Input aria-label="אזור" placeholder="אזור" value={fields.area} onChange={(e) => set('area', e.target.value)} /></div>}
              </div>}
              <div className="grid grid-cols-2 gap-2">
                <div><Select value={fields.floor} onValueChange={value => setFields(current => updateFloorSelection(current, 'floor', value))}><SelectTrigger aria-label="קומה *" id="wizard-floor"><SelectValue placeholder="קומה *" /></SelectTrigger><SelectContent>{FLOOR_OPTIONS.map((option) => <SelectItem key={option} value={option} disabled={Boolean(fields.totalFloors && fields.totalFloors !== UNKNOWN_TOTAL_FLOORS && floorNumber(option) > floorNumber(fields.totalFloors))}>{option === 'קרקע' ? option : `קומה ${option}`}</SelectItem>)}</SelectContent></Select></div>
                <div><Select value={fields.totalFloors} onValueChange={value => setFields(current => updateFloorSelection(current, 'totalFloors', value))}><SelectTrigger aria-label="כמה קומות יש בבניין? *" id="wizard-total-floors"><SelectValue placeholder="כמה קומות יש בבניין? *" /></SelectTrigger><SelectContent>{TOTAL_FLOOR_OPTIONS.map((option) => <SelectItem key={option} value={option}>{option === 'קרקע' || option === UNKNOWN_TOTAL_FLOORS ? option : `${option} קומות`}</SelectItem>)}</SelectContent></Select></div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3">
              <PropertyAmenitiesFields fields={fields} onChange={patch => setFields(current => ({ ...current, ...patch }))} />
              <div className="grid grid-cols-2 items-start gap-2">
                <div className="space-y-2"><Select value={fields.entryMode || undefined} onValueChange={(value) => setFields((current) => value === 'immediate' ? { ...current, entryMode: 'immediate', entryDate: 'מיידית' } : { ...current, entryMode: 'date', entryDate: '' })}><SelectTrigger aria-label="תאריך כניסה" id="entry-mode"><SelectValue placeholder="תאריך כניסה" /></SelectTrigger><SelectContent><SelectItem value="immediate">מיידית</SelectItem><SelectItem value="date">בחירת תאריך</SelectItem></SelectContent></Select>{fields.entryMode === 'date' && <Input aria-label="תאריך כניסה" type="date" value={fields.entryDate} onChange={(e) => set('entryDate', e.target.value)} />}</div>
                <div><Select value={fields.condition} onValueChange={(value) => set('condition', value)}><SelectTrigger aria-label="מצב הנכס"><SelectValue placeholder="מצב הנכס" /></SelectTrigger><SelectContent>{CONDITIONS.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent></Select></div>
              </div>
              <div><Textarea aria-label="תיאור הנכס" placeholder="תיאור הנכס" rows={3} className="placeholder:text-muted-foreground" value={fields.description} onChange={(e) => set('description', e.target.value)} /></div>

            </div>
          )}

          {step === 5 && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Input aria-label="ארנונה לחודשיים" placeholder="ארנונה לחודשיים" inputMode="numeric" value={formattedNumber(fields.arnona)} onChange={(e) => set('arnona', e.target.value.replace(/\D/g, ''))} /></div>
              <div><Input aria-label="ועד בית" placeholder="ועד בית" inputMode="numeric" value={formattedNumber(fields.vaadBayit)} onChange={(e) => set('vaadBayit', e.target.value.replace(/\D/g, ''))} /></div>
              <div><Input aria-label="מ״ר בנוי" placeholder="מ״ר בנוי" inputMode="decimal" value={formattedNumber(fields.builtSqm)} onChange={(e) => set('builtSqm', decimalInput(e.target.value))} /></div>
              <div><Input aria-label="מ״ר גינה" placeholder="מ״ר גינה" inputMode="numeric" value={formattedNumber(fields.gardenSqm)} onChange={(e) => set('gardenSqm', e.target.value.replace(/\D/g, ''))} /></div>
              <div><Input aria-label="גודל במ״ר סך הכל *" placeholder="גודל במ״ר סך הכל *" inputMode="decimal" value={formattedNumber(fields.sqm)} onChange={(e) => set('sqm', decimalInput(e.target.value))} /></div>
            </div>
          )}

          {step === 6 && (
            <div className="grid gap-3 sm:grid-cols-2">
              {(() => { const all: string[] = Array.isArray(fields.importedListing?.photos) ? fields.importedListing.photos : []; const imgs = all.filter((s: string) => !isVideoUrl(s)); const vids = importedVideoUrls(fields.importedListing); if (!imgs.length && !vids.length) return null; const moveImported = (from: number, to: number) => setFields((f) => { const list: string[] = (Array.isArray(f.importedListing?.photos) ? f.importedListing.photos : []); const im = list.filter((s: string) => !isVideoUrl(s)); const [m] = im.splice(from, 1); im.splice(to, 0, m); return { ...f, importedListing: { ...f.importedListing, photos: [...im, ...list.filter((s: string) => isVideoUrl(s))] } }; }); return <div className="sm:col-span-2 space-y-2">{imgs.length > 0 && <SortablePhotoGrid photos={imgs.map((s: string) => ({ id: s, content: <img src={s} alt="תמונת הנכס" draggable={false} className="h-full w-full object-cover" /> }))} onMove={moveImported} />}{vids.length > 0 && <div className="flex gap-2 overflow-x-auto">{vids.map((s) => <video key={s} src={s} controls playsInline preload="metadata" className="h-24 w-32 shrink-0 rounded-md bg-muted object-cover" />)}</div>}</div>; })()}
              <div className="sm:col-span-2">
                <Label htmlFor="wizard-media" className="flex h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed text-sm font-semibold text-muted-foreground hover:border-primary hover:text-primary">
                  <span className="flex items-center gap-2"><ImagePlus className="h-6 w-6" /><Film className="h-6 w-6" /></span>
                  {files.length || videos.length ? `${files.length} תמונות · ${videos.length} סרטונים נבחרו` : 'לחיצה או גרירה להעלאת תמונות וסרטונים'}
                </Label>
                <input
                  id="wizard-media" type="file" accept="image/*,video/*" multiple className="sr-only"
                  onChange={(e) => { const all = Array.from(e.target.files ?? []); const imgs = all.filter(f => f.type.startsWith('image/')); const vids = all.filter(f => f.type.startsWith('video/')); if (imgs.length) addMedia(imgs, 'image'); if (vids.length) addMedia(vids, 'video'); if (all.length > imgs.length + vids.length) toast.error('ניתן להעלות תמונות או סרטונים בלבד'); e.target.value = ''; }}
                />
              </div>
               {previews.length > 0 && (() => { const fileKey = (f: File) => `${f.name}-${f.size}-${f.lastModified}`; const remove = (file: File) => <Button type="button" size="icon" variant="secondary" className="absolute end-1 top-1 h-7 w-7" aria-label={`הסרת ${file.name}`} onClick={() => setPendingFileDelete(file)}><X className="h-4 w-4" /></Button>; const keys = previews.map(p => fileKey(p.file)); const ordered = [...previews].sort((x, y) => { const ix = mediaOrder.indexOf(fileKey(x.file)), iy = mediaOrder.indexOf(fileKey(y.file)); return (ix < 0 ? 1e6 + keys.indexOf(fileKey(x.file)) : ix) - (iy < 0 ? 1e6 + keys.indexOf(fileKey(y.file)) : iy); }); const swap = (from: number, to: number) => { const next = [...ordered]; [next[from], next[to]] = [next[to], next[from]]; setMediaOrder(next.map(p => fileKey(p.file))); setFiles(next.map(p => p.file).filter(f => !f.type.startsWith('video/'))); setVideos(next.map(p => p.file).filter(f => f.type.startsWith('video/'))); }; return <div className="sm:col-span-2"><SortablePhotoGrid swap photos={ordered.map(({ file, url }) => ({ id: fileKey(file), content: file.type.startsWith('video/') ? <video src={url} muted playsInline preload="metadata" className="pointer-events-none h-full w-full object-cover" /> : <img src={url} alt={file.name} draggable={false} className="h-full w-full object-cover" />, actions: remove(file) }))} onMove={swap} /></div>; })()}
            </div>
          )}

          {step === 7 && (
            <div className="space-y-3">
               <div className="relative"><Input aria-label="השם שלך *" placeholder="השם שלך *" id="publisher-name" readOnly={fields.publisherType === 'broker' && isBroker} className={fields.publisherType === 'broker' && licenseFromProfile ? 'pe-3 ps-28' : undefined} value={fields.contactName} onChange={(e) => set('contactName', e.target.value)} />
                 {/* The broker license from the profile, at the end of the name row: already verified, never asked again. */}
                 {fields.publisherType === 'broker' && licenseFromProfile && <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center gap-1 text-xs text-muted-foreground" title="מספר רישיון תיווך">רישיון <bdi dir="ltr" className="font-semibold text-foreground tabular-nums">{profileLicense}</bdi></span>}</div>
                <div><Input aria-label="מספר ווטסאפ *" placeholder="* מספר ווטסאפ" id="publisher-whatsapp" inputMode="tel" dir="ltr" className="text-right placeholder:[direction:rtl]" value={formatIlPhone(fields.contactWhatsapp)} onChange={(e) => set('contactWhatsapp', formatIlPhone(e.target.value))} /></div>
                {fields.publisherType === 'broker' && !isBroker && !!user && !licenseFromProfile && <div className="space-y-1"><Input aria-label="מספר רישיון תיווך *" placeholder="* מספר רישיון תיווך" id="publisher-broker-license" inputMode="numeric" dir="ltr" className="text-right placeholder:[direction:rtl]" value={fields.brokerLicense ?? ''} onChange={(e) => set('brokerLicense', brokerLicenseDigits(e.target.value))} /></div>}
                <div><Input aria-label="אימייל (רשות)" placeholder="אימייל (רשות)" id="publisher-email" type="email" dir="ltr" className="text-right placeholder:text-right placeholder:[direction:rtl]" value={fields.contactEmail} onChange={(e) => set('contactEmail', e.target.value)} /></div>
            </div>
          )}

          {step === 8 && (
            <div className="pricing-editor space-y-3">
              <div dir="rtl" className="mb-[25px] flex items-center gap-2"><span className="flex min-w-0 flex-1 items-center gap-[5px] whitespace-nowrap"><label htmlFor="wizard-price" className={cn("whitespace-nowrap font-semibold text-muted-foreground", fields.dealType === 'rent' ? 'text-xs' : 'text-base')}>{fields.dealType === 'rent' ? '* מחיר השכירות:' : '* מחיר הנכס:'}</label><PriceInput id="wizard-price" aria-label={fields.dealType === 'rent' ? 'שכירות חודשית *' : 'מחיר מכירה *'} value={fields.price} placeholder="" autoFocus className="h-auto w-auto min-w-0 max-w-full flex-1 px-0 py-0 text-center text-3xl font-bold leading-tight text-foreground placeholder:text-base md:text-4xl [field-sizing:content]" onChange={e => set('price', e.target.value)} />{fields.price && <span aria-hidden="true" dir="rtl" className="whitespace-nowrap text-2xl font-bold text-muted-foreground sm:text-3xl">₪{fields.dealType === 'rent' && <span className="ms-1 text-xs font-normal">/ לחודש</span>}</span>}</span></div>
              {showRewards && <>
              <div className="flex items-center justify-between gap-2"><h3 className="text-base font-semibold">תגמולים לפי סוג פנייה</h3><Button type="button" variant="ghost" size="icon" className="ms-auto h-12 w-12 shrink-0 text-muted-foreground" aria-label={allExpanded ? 'כווץ את כל כרטיסי התגמולים' : 'הרחב את כל כרטיסי התגמולים'} title={allExpanded ? 'כווץ את כל כרטיסי התגמולים' : 'הרחב את כל כרטיסי התגמולים'} aria-expanded={allExpanded} onClick={toggleAllCards}><LayoutGrid className="h-[33px] w-[33px]" /></Button></div>
              <div className="space-y-4 text-base">
              <ClosingFeeSlider publisherCard className="pricing-closing-card rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-xs" dualMode unrestricted={pricingOnly && isSuperAdmin} open={closingOpen} onOpenChange={setClosingOpen} dealType={fields.dealType} price={Number(String(fields.price || '').replace(/[^\d.]/g, '')) || 0} value={Number(fields.commissionDeal) || 0} valueType={fields.commissionDealType} onValueChange={(value, mode) => { set('commissionDealType', mode); set('commissionDeal', String(value)); set('closingConfirmed', true); }} onChange={(percent) => { set('commissionDealType', 'percent'); set('commissionDeal', String(percent)); set('closingConfirmed', true); }} />
                {LEAD_TYPES.map(({ key, tier, label }) => {
                  const price = Number(fields[`commission${key}`]) || 0;
                  const active = price > 0;
                  const expanded = openLeads[key] ?? false;
                  const qList = key === 'Form' ? [] : resolveLeadQuestions(key === 'Whatsapp' ? fields.questionsWhatsapp : fields.questionsPhone, fields.dealType);
                  const extraCost = (key === 'Form' ? cleanFormFields(fields.formFields).length : Math.max(qList.filter(q => q.trim()).length - 3, 0)) * EXTRA_QUESTION_COST;
                  const toggle = () => setOpenLeads((next) => ({ ...next, [key]: !expanded }));
                  return (
                  <Card key={key} className="closing-fee space-y-2 rounded-2xl p-4" data-level={leadPriceLevel(tier, price)}>
                    <PricingCardHeader
                      icon={(() => { const iconClass = cn("!h-[29.3px] !w-[29.3px] shrink-0", active ? 'closing-tone' : 'pricing-icon-disabled'); return key === 'Form' ? <LeadFormIcon className={iconClass} strokeWidth={1} aria-hidden /> : key === 'Whatsapp' ? <PublisherWhatsAppIcon className={iconClass} strokeWidth={1} /> : <LeadPhoneIcon className={iconClass} strokeWidth={1} aria-hidden />; })()}
                      price={expanded ? null : <CollapsedOffer active={active} amount={leadPriceLabel(price + extraCost)} label={`עריכת עמלה עבור ${label}`} onClick={toggle} />}
                      title={<Button type="button" variant="ghost" className="h-auto min-w-0 justify-start whitespace-normal p-0 text-start text-base font-bold leading-snug hover:bg-transparent reward-card-title" aria-expanded={expanded} onClick={toggle}>{label}</Button>}
                      help={<>
                      <LeadTypeHelp label={label}>
                        <p>
                          {key === 'Form' && 'הפונה משאיר פרטים בטופס (שם מלא ומספר טלפון). המפרסם יכול להוסיף שדות מותאמים אישית לטופס לפי הצורך.'}
                          {key === 'Whatsapp' && 'הפונה פותח שיחת ווטסאפ וריטה שואלת את 3 שאלות הסינון שהמפרסם הגדיר; התמליל המלא של השיחה נשמר לצפייה.'}
                          {key === 'Phone' && 'הפונה משאיר מספר טלפון לחזרה, ומערכת הקול האוטומטית שלנו מבוססת AI (ריטה) מתקשרת אליו בחזרה ומנהלת את השיחה עם שאלות הסינון שהגדרת.'}
                        </p>
                      </LeadTypeHelp>

                      </>}
                      controls={<><Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0 p-0 text-muted-foreground" aria-label={`${expanded ? 'כווץ' : 'הרחב'} ${label}`} title={`${expanded ? 'כווץ' : 'הרחב'} ${label}`} aria-expanded={expanded} onClick={toggle}><ChevronDown className={cn('h-6 w-6 transition-transform motion-reduce:transition-none', expanded && 'rotate-180')} /></Button></>}
                    />
                    {expanded && <div className="space-y-2">
                    <LeadPriceSlider dynamicFeedback tier={tier} label={label} value={fields[`commission${key}`] || ''} unrestricted={pricingOnly && isSuperAdmin} onChange={value => set(`commission${key}`, value)} />
                    {extraCost > 0 && <p className="text-xs font-semibold" aria-live="polite">סה״כ לפנייה כולל שדות נוספים: <bdi dir="ltr">₪{price + extraCost}</bdi></p>}
                    <div className="flex items-center gap-2"><label htmlFor={`daily-limit-${key}`} className="text-xs font-semibold">הגבלת מספר הפניות בכל 24 שעות:</label><Input id={`daily-limit-${key}`} inputMode="numeric" maxLength={2} placeholder="ללא הגבלה" aria-label={`מגבלה יומית עבור ${label}`} className="h-9 w-24 px-1 text-center text-[18px] md:text-[18px] placeholder:text-[14px] md:placeholder:text-[14px]" value={fields[`limit${key}`] || ''} onChange={event => set(`limit${key}`, event.target.value.replace(/\D/g, ''))} /></div>
                    <LeadQuestionConfigurator tier={tier} dealType={fields.dealType} fields={fields.formFields ?? []} questions={key === 'Whatsapp' ? fields.questionsWhatsapp : fields.questionsPhone} onFieldsChange={next => set('formFields', next)} onQuestionsChange={next => set(key === 'Whatsapp' ? 'questionsWhatsapp' : 'questionsPhone', next)} />
                    </div>}
                  </Card>
                  );
                })}
              </div>
              </>}
              <p className="text-xs text-muted-foreground">{"\n"}</p>
            </div>
          )}
    </>
  );

  // Read-only Super Admin view reuses the recovered ad row for the shared card presentation.
  const adminRow = (fields.importedListing ?? {}) as Record<string, unknown>;
  const adminDcc = (adminRow.features as { deal_closing_commission?: { type?: string; value?: number } } | undefined)?.deal_closing_commission;
  const adminTier1 = Number(adminRow.affiliate_tier1_amount ?? 0);
  const adminTier2 = Number(adminRow.affiliate_tier2_amount ?? 0);
  const adminTier3 = Number(adminRow.affiliate_tier3_amount ?? 0);
  const adminTier4 = Number(adminRow.affiliate_tier4_amount ?? 0) > 0 ? Number(adminRow.affiliate_tier4_amount) : Number(adminDcc?.value ?? 0);
  const adminTier4Type: 'percent' | 'fixed' = (Number(adminRow.affiliate_tier4_amount ?? 0) > 0 ? String(adminRow.affiliate_tier4_type ?? 'fixed') : String(adminDcc?.type ?? 'fixed')) === 'percent' ? 'percent' : 'fixed';
  const adminTypes: RewardTypes = (adminRow.reward_types as RewardTypes | undefined) ?? { form: adminTier1 > 0, whatsapp: adminTier2 > 0, phone: adminTier3 > 0, closing: adminTier4 > 0 };

  // Inline (the properties page): the page header holds the way back; at the first choice it closes the panel.
  const canStepBack = (reviewMode || step > 0 || (manualDeal && !manualWanted.current) || seeker || (importOption && !brokersOnlyImport) || (importSlide && pickTarget && targetChosen) || (importSlide && !knownPublisherRole));
  const stepBackRef = useRef<() => void>(() => {});
  stepBackRef.current = () => {
    if (publishing || importing) return;
    if (!canStepBack || (inline && importSlide && step === 0 && !reviewMode && !manualDeal && (!pickTarget || targetChosen)) || (manualWanted.current && (reviewMode || step > 0 || manualDeal))) { onMainOpenChange(false); return; }
            setConfirming(false);
            // Back walks: form → sale/rent → import options → role choice (only when the role was asked).
            if (reviewMode || step > 0) { setReviewMode(false); setStep(0); setImportSlide(false); setManualDeal(true); return; }
            if (manualDeal) { setManualDeal(false); setImportSlide(true); return; }
            // A chosen import source hides its two buttons: back reopens them.
            if (importOption && !brokersOnlyImport && (!pickTarget || showImportChoices)) { setImportOption(null); setImportCard(null); return; }
            if (importSlide && pickTarget && targetChosen) { setTargetChosen(false); return; }
            if (importSlide && !knownPublisherRole) { setImportSlide(false); setRolePicked(false); return; }
            setSeeker(false); setRolePicked(false); setImportSlide(false);
            };
  useEffect(() => {
    if (!inline) return;
    const visible = open && !entryPending;
    announceAddProperty(visible, manualDeal || step > 0 || reviewMode ? 'הוספת נכס חדש' : yad2Only || (importSlide && (!pickTarget || targetChosen)) ? 'ייבוא מיד 2' : 'הוספת נכס חדש');
    const back = () => stepBackRef.current();
    window.addEventListener(ADD_PROPERTY_BACK_EVENT, back);
    return () => { window.removeEventListener(ADD_PROPERTY_BACK_EVENT, back); if (visible) announceAddProperty(false); };
  }, [inline, open, entryPending, yad2Only, manualDeal, step, reviewMode, importSlide, pickTarget, targetChosen]);
  // Everything below the open inline panel fades to white and can't be touched.
  const [fadeTop, setFadeTop] = useState<number | null>(null);
  useEffect(() => {
    if (!inline || !open || entryPending) { setFadeTop(null); return; }
    let frame = 0;
    const measure = () => { const el = inlinePanel.current; if (el) setFadeTop(Math.max(0, el.getBoundingClientRect().bottom)); frame = window.requestAnimationFrame(measure); };
    frame = window.requestAnimationFrame(measure);
    return () => window.cancelAnimationFrame(frame);
  }, [inline, open, entryPending]);

  const mainBody = (<>
         <DialogHeader className="relative shrink-0 px-10 pb-4 !text-center">
          {pricingOnly && adminOnlyEdit && isSuperAdmin && <Button type="button" variant="ghost" className="absolute left-0 top-0 h-10 gap-1 px-0" aria-label={adminUnlocked ? 'חזרה למצב קריאה בלבד' : 'עריכת מחיר והגדרת תגמולים'} title={adminUnlocked ? 'חזרה למצב קריאה בלבד' : 'עריכה בהרשאת מנהל-על'} onClick={() => setAdminUnlocked(value => !value)}><Pencil className="h-5 w-5" /><span className="h-2.5 w-2.5 rounded-full bg-destructive" aria-hidden /></Button>}
          {!pricingOnly && !inline && (reviewMode || step > 0 || (manualDeal && !manualWanted.current) || seeker || (importOption && !brokersOnlyImport) || (importSlide && pickTarget && targetChosen) || (importSlide && !knownPublisherRole)) && <Button type="button" variant="ghost" size="icon" className="absolute right-0 top-0 h-10 w-10" aria-label="חזרה לבחירת מקור הנכס" title="חזרה לבחירת מקור הנכס" disabled={publishing || importing} onClick={() => {
            setConfirming(false);
            // Back walks: form → sale/rent → import options → role choice (only when the role was asked).
            if (reviewMode || step > 0) { setReviewMode(false); setStep(0); setImportSlide(false); setManualDeal(true); return; }
            if (manualDeal) { setManualDeal(false); setImportSlide(true); return; }
            // A chosen import source hides its two buttons: back reopens them.
            if (importOption && !brokersOnlyImport && (!pickTarget || showImportChoices)) { setImportOption(null); setImportCard(null); return; }
            if (importSlide && pickTarget && targetChosen) { setTargetChosen(false); return; }
            if (importSlide && !knownPublisherRole) { setImportSlide(false); setRolePicked(false); return; }
            setSeeker(false); setRolePicked(false); setImportSlide(false);
          }}><ArrowRight className="h-5 w-5" /></Button>}
          {/* In the page the header already says "הוספת נכס חדש": the form itself has no heading. */}
          {!(inline && reviewMode && brokersOnlyMode && !pricingOnly) && <MainTitle inline={inline}>
            {pricingOnly ? <span>{brokersOnlyMode ? 'מחיר' : 'מחיר והגדרת תגמולים'}</span> : reviewMode ? (brokersOnlyMode ? 'הוספת נכס' : 'פרסום מודעה') : step > 0 ? `${step} / 8 · ${step === 8 && brokersOnlyMode ? 'מחיר' : STEP_TITLES[step]}` : importSlide && pickTarget ? '' : STEP_TITLES[step]}
          </MainTitle>}
          {pricingOnly && <p className="text-sm text-muted-foreground">{(fields.importedListing as { property_title?: string } | undefined)?.property_title || [addressLine, fields.city].filter(Boolean).join(', ')}</p>}
        </DialogHeader>

        <div ref={publisherScroll} data-publisher-scroll className={cn("min-h-0 space-y-4 overflow-y-auto overscroll-contain pb-2", !pricingOnly && !reviewMode && "flex flex-col", pricingOnly && "shrink-0 overflow-visible")}>
          {publishError && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"><p className="font-bold">הפרסום לא הושלם</p><p className="mt-1 break-words text-xs">{publishError}</p></div>}
          {pricingOnly ? (adminOnlyEdit && !adminUnlocked ? <div className="pt-1"><LeadPricingInfo listing={{ listing_id: String(adminRow.id ?? ''), broker_id: String(adminRow.workspace_owner_id ?? ''), property_title: (adminRow.property_title as string) ?? null, tier1_amount: adminTier1, tier2_amount: adminTier2, tier3_amount: adminTier3, tier4_amount: adminTier4, tier4_type: adminTier4Type }} details={adminRow as never} rewardTypes={adminTypes} /></div> : renderStep(8)) : reviewMode ? (
            <Accordion type="single" collapsible value={expandedStep} onValueChange={setExpandedStep} className="space-y-2">
               {STEP_TITLES.map((title, i) => i === 0 ? null : (
                <AccordionItem data-publisher-step={`step-${i}`} key={title} value={`step-${i}`} className="rounded-md border bg-background">
                  <AccordionTrigger className="items-start gap-3 px-4 text-start hover:no-underline [&>svg]:mt-0.5">
                    <span className="flex min-w-0 flex-1 flex-col gap-1"><span className="flex min-w-0 items-start gap-3">
                      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-sm ${stepFilled(i) ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground'}`} aria-label={`שלב ${i} מתוך 8`}>{i}</span>
                      <span className={cn("min-w-0 flex-1", expandedStep === `step-${i}` && "font-bold")}>{i === 8 && brokersOnlyMode ? 'מחיר' : title}</span>
                      <span className={`shrink-0 text-xs ${stepFilled(i) ? 'text-success' : 'text-muted-foreground'}`}>{stepFilled(i) ? 'הושלם' : <>{i === 8 && pricingMissing.length ? `חסר: ${pricingMissing.join(' · ')}` : 'חסרים פרטים'}<span className="text-destructive"> *</span></>}</span>
                    </span>
                    {i === 8 && expandedStep !== 'step-8' && Number(fields.price) > 0 && <span className="flex w-full flex-col gap-2" aria-live="polite"><span className="text-lg font-bold text-foreground"><span className="me-1 text-xs font-medium text-muted-foreground">{fields.dealType === 'rent' ? 'שכירות לחודש:' : 'מחיר:'}</span>{fmtILS(Number(fields.price))}</span><span className={cn("flex w-full flex-wrap items-center justify-between gap-x-1 gap-y-1 text-xs font-normal", !showRewards && "hidden")}><span className={cn('flex items-center gap-0.5', Number(fields.commissionDeal) === 0 ? 'text-destructive' : closingLevelClass(closingRewardLevel(fields.commissionDeal, fields.commissionDealType, fields.dealType, Number(fields.price))) ?? 'text-muted-foreground')} title={`סגירה: ${fmtILS(fields.commissionDealType === 'fixed' ? Number(fields.commissionDeal) : closingFeeAmount(Number(fields.commissionDeal) || 0, Number(fields.price)))}`}><Trophy className="h-5 w-5" strokeWidth={1} aria-hidden="true" /><span className="sr-only">סגירה: </span><span dir="ltr">{fmtILS(fields.commissionDealType === 'fixed' ? Number(fields.commissionDeal) : closingFeeAmount(Number(fields.commissionDeal) || 0, Number(fields.price)))}</span></span>{LEAD_TYPES.filter(({ key }) => Number(fields[`commission${key}`]) > 0).map(({ key, tier, label }) => { const amount = Number(fields[`commission${key}`]); return <span key={key} className={cn('flex items-center gap-0.5', closingLevelClass(leadPriceLevel(tier, amount)) ?? 'text-muted-foreground')} title={`${label}: ${fmtILS(amount)}`}><span aria-hidden="true">{key === 'Form' ? <LeadFormIcon className="h-5 w-5" strokeWidth={1} /> : key === 'Whatsapp' ? <PublisherWhatsAppIcon className="h-5 w-5" strokeWidth={1} /> : <LeadPhoneIcon className="h-5 w-5" strokeWidth={1} />}</span><span className="sr-only">{label}: </span><span dir="ltr">{fmtILS(amount)}</span></span>; })}</span></span>}
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="px-4">{renderStep(i)}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          ) : <div className="my-auto w-full">{renderStep(step)}</div>}
          {!pricingOnly && (reviewMode || isLast) && (
            <div className="flex flex-col gap-[6px]">
            {roleNeedsOwnerDeclaration && <label htmlFor="publisher-owner-declaration" className="flex items-start gap-2 text-sm leading-snug">
              <Checkbox id="publisher-owner-declaration" required checked={fields.ownerDeclarationAccepted === true} onCheckedChange={checked => set('ownerDeclarationAccepted', checked === true)} className="mt-0.5 rounded-none" />
              <span>אני בעל/ת הנכס או מי מטעמו, ללא רישיון תיווך, ומורשה לפרסם את הנכס והתמונות.</span>
            </label>}
              <div className="flex items-start gap-2 text-sm leading-snug publisher-consents">
                <Checkbox id="publication-consent" aria-label={brokersOnlyMode ? "אישור התקנון והפרטיות" : "אישור התקנון, הפרטיות, מנגנון העמלות ותנאי התיווך"} checked={fields.termsAccepted && Boolean(fields.commissionTermsAccepted)} onCheckedChange={checked => setFields(current => ({ ...current, termsAccepted: checked === true, commissionTermsAccepted: checked === true }))} className="mt-0.5 rounded-none" />
                <span><label htmlFor="publication-consent">קראתי, הבנתי ואני מאשר/ת את </label><Button type="button" variant="link" className="h-auto p-0 text-sm font-bold consent-link" onClick={() => setLegalSection('terms')}>התקנון</Button>{brokersOnlyMode ? ' ו' : ', '}<a href="/privacy-policy" target="_blank" rel="noopener noreferrer" className="font-bold consent-link">הפרטיות</a>{brokersOnlyMode ? '.' : <>, <Dialog>
                  <DialogTrigger asChild>
                    <Button type="button" variant="link" className="h-auto p-0 text-sm font-bold consent-link">מנגנון העמלות</Button>
                  </DialogTrigger>
                  <DialogContent dir="rtl" className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
                    <DialogHeader><DialogTitle className="text-right">איך עובד מנגנון העמלות</DialogTitle></DialogHeader>
                    <div className="space-y-3 text-sm leading-relaxed">
                      <p>שותפים ומשווקים ברשת מפיצים את המודעה שלך. כשליד חדש פונה אליך דרכם, נרשמת פנייה ואתה משלם את העמלה שהגדרת לאותו סוג פנייה.</p>
                      <ul className="list-disc space-y-1 ps-5">
                        <li><b>השארת פרטים בעמוד נחיתה:</b> הפונה השאיר פרטים בטופס המודעה.</li>
                        <li><b>שיחה בוואטסאפ:</b> הפונה פתח שיחה בוואטסאפ וקיבל מענה ממערכת ריטה.</li>
                        <li><b>שיחת טלפון:</b> הפונה התקשר ישירות למספר שבמודעה.</li>
                      </ul>
                      <p><b>מגבלה יומית:</b> מספר הפניות המרבי שתחויב עליהן ביום מכל סוג. לאחר שהגעת למגבלה, המודעה ממשיכה להופיע אך לא תחויב על פניות נוספות מאותו סוג עד היום הבא.</p>
                      <p>כל פנייה נבדקת באמצעות 3 שאלות סינון קצרות שהמפרסם קובע מראש, וכוללת תמליל מלא של השיחה (ובשיחות טלפון גם הקלטה). פנייה נחשבת תקפה וחייבת לחיוב רק אם התשובות חיוביות ומשביעות רצון.</p>
                      <p>עמלה גבוהה יותר מעודדת שותפים לקדם את המודעה שלך. ניתן לשנות את הסכומים והמגבלות בכל עת מתוך המודעות שלי. שדה ריק משאיר את ההגדרה הקיימת או <bdi dir="ltr">{leadPriceLabel(0)}</bdi>.</p>
                      <p>החיוב מתבצע רק על פנייה אמיתית שנרשמה במערכת, ולא על צפיות או קליקים.</p>
                    </div>
                  </DialogContent>
                </Dialog><label htmlFor="publication-consent"> ואת </label><Button type="button" variant="link" className="h-auto p-0 text-sm font-bold consent-link" onClick={() => setLegalSection('brokerage')}>תנאי התיווך</Button>.</>}</span>
              </div>
              <label htmlFor="publisher-marketing-consent" className="flex items-start gap-2 text-sm">
                <Checkbox id="publisher-marketing-consent" className="rounded-none" checked={fields.marketingAccepted} onCheckedChange={(checked) => set('marketingAccepted', checked === true)} />
                אני מסכים/ה לקבל תוכן שיווקי ועדכונים מTORAFF
              </label>

            </div>
          )}
        </div>

        {!(pricingOnly && adminOnlyEdit && !adminUnlocked) && <div data-publisher-footer className="flex shrink-0 items-center justify-between gap-2 border-t border-border bg-background pt-3 pb-[env(safe-area-inset-bottom)]">
            {!pricingOnly && !reviewMode && step > 0 ? <Button type="button" variant="outline" onClick={() => setStep((current) => Math.max(0, current - 1))}>
            <ArrowRight className="h-4 w-4" /> חזרה
           </Button> : <span />}
          {pricingOnly ? (<><Button variant="outline" onClick={() => { setOpen(false); onRecovered?.(); }}>ביטול</Button><Button className="ms-auto" disabled={publishing || !(Number(fields.price) > 0)} onClick={() => { if (Number(fields.price) !== Number(fields.importedListing?.asking_price ?? fields.price)) setPriceConfirm(true); else void submit(); }}>שמירה</Button>
            <AlertDialog open={priceConfirm} onOpenChange={setPriceConfirm}><AlertDialogContent dir="rtl"><AlertDialogHeader><AlertDialogTitle className="text-right text-[21px] leading-snug">לשנות את {fields.dealType === 'rent' ? 'מחיר השכירות' : 'מחיר המכירה'}?</AlertDialogTitle><AlertDialogDescription className="space-y-2 text-right text-[17px] leading-relaxed"><span className="block">שותפים שכבר בחרו לשווק את הנכס נשארים עם התגמולים הנעולים שקיבלו בעת הבחירה, ללא שינוי.</span><span className="block">המחיר החדש והתגמולים המעודכנים יחולו רק על שותפים שיצטרפו מעכשיו ועל פניות חדשות.</span><span className="block">{fields.dealType === 'rent' ? 'עמלת הסגירה מוצגת בש״ח ותחושב מחדש לפי השכירות החדשה.' : 'עמלת הסגירה באחוזים תחושב מחדש לפי מחיר המכירה החדש.'}</span></AlertDialogDescription></AlertDialogHeader><AlertDialogFooter className="flex-row items-center justify-between gap-2 sm:flex-row sm:justify-between sm:space-x-0"><AlertDialogCancel className="mt-0 text-[17px]">ביטול</AlertDialogCancel><AlertDialogAction className="text-[17px]" onClick={() => void submit()}>אישור ושמירה</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog></>) : reviewMode || isLast ? (
            <div className="flex w-full flex-col items-stretch justify-end gap-3 sm:flex-row sm:items-center">
              {!canPublish && <span className="text-xs text-destructive" role="status">חסר: {missingPublish.join(' · ')}</span>}
              <Button type="button" disabled={publishing || !canPublish} title={canPublish ? undefined : `עדיין חסרים: ${missingPublish.join(' · ')}`} onClick={() => void submit()} className="shrink-0 bg-success text-[18px] font-bold text-success-foreground hover:bg-success/90">
                {publishing ? <><Loader2 className="h-4 w-4 animate-spin" /> מפרסם…</> : user ? (brokersOnlyMode ? 'שמירת נכס' : 'פרסום הנכס') : 'הרשמה ופרסום'}
              </Button>
            </div>
          ) : !reviewMode && step > 1 ? (
            <Button type="button" onClick={() => void goNext()}>לשלב הבא <ArrowLeft className="h-4 w-4" /></Button>
          ) : <span />}
        </div>}
  </>);

  return (
    <>
    {!resumeDraft && !hideTrigger && <Button disabled={disabled || entryPending} onClick={() => openNewPublication()} className={`h-9 whitespace-nowrap text-[15px] sm:text-[19px] font-bold leading-none bg-success text-success-foreground hover:bg-success/90 ${triggerClassName}`}>{label}</Button>}
    <Dialog open={otpOpen} onOpenChange={(value) => { if (!value) { if (guestStage === 'certificate') return; pendingAuthPublish.current = null; authThenConfirm.current = false; awaitingCertificate.current = false; } setOtpOpen(value); }}>
      <DialogContent dir="rtl" className="sm:max-w-sm">
        <DialogHeader><DialogTitle className="text-right">{guestStage === 'certificate' ? 'צילום רישיון התיווך' : 'אימות ופרסום המודעה'}</DialogTitle></DialogHeader>
        {guestStage === 'certificate' && licenseReview ? <div className="space-y-3">
          <BrokerLicensePhotoUpload file={reviewPhoto} onFile={setReviewPhoto} />
          <Button type="button" className="h-12 w-full text-lg font-bold" disabled={!reviewPhoto || reviewBusy || !user} onClick={async () => {
            const pending = pendingAuthPublish.current;
            if (!pending || !reviewPhoto || !user) return;
            setReviewBusy(true);
            try {
              await requestBrokerLicenseReview(pending.fields.brokerLicense || guestLicense, await uploadBrokerLicensePhoto(user.id, reviewPhoto));
              const next = { ...pending.fields, brokerLicense: pending.fields.brokerLicense || guestLicense, brokerLicenseReview: true };
              awaitingCertificate.current = false; pendingAuthPublish.current = null; setLicenseReview(false); setGuestStage('otp'); setOtpOpen(false);
              setFields(next); setFiles(pending.files); setVideos(pending.videos);
              await publish(next, pending.files, pending.videos);
            } catch (e) { toast.error(e instanceof Error ? e.message : 'השליחה לבדיקה נכשלה'); }
            finally { setReviewBusy(false); }
          }}>{reviewBusy ? 'שולח...' : 'המשך'}</Button>
        </div> : guestStage === 'certificate' ? <BrokerCertificateCheck onResult={(result) => {
          const pending = pendingAuthPublish.current;
          if (!result?.matched || !pending || !awaitingCertificate.current) return;
          if (result.licenseNumber && result.licenseNumber.replace(/^0+/, '') !== (pending.fields.brokerLicense ?? '').replace(/^0+/, '')) return;
          awaitingCertificate.current = false; setGuestStage('otp'); setOtpOpen(false);
          // Re-trigger the post-auth publication effect now that the certificate matched.
          void (async () => { pendingAuthPublish.current = null; setFields(pending.fields); setFiles(pending.files); setVideos(pending.videos); publicationAudio.current = preparePublicationSound(); await publish(pending.fields, pending.files, pending.videos); })();
        }} /> : <>
        {fields.publisherType === 'broker' && !isBroker && <Input aria-label="מספר רישיון תיווך *" placeholder="* מספר רישיון תיווך" inputMode="numeric" dir="ltr" className="text-right placeholder:[direction:rtl]" value={guestLicense} onChange={(e) => setGuestLicense(brokerLicenseDigits(e.target.value))} />}
        {(fields.publisherType !== 'broker' || isBroker || brokerLicenseSchema.safeParse(guestLicense).success) && <WhatsAppOtpVerify smsOnly title="אימות ב-SMS" onEmailFallback={() => { setOtpOpen(false); pendingAuthPublish.current = null; authThenConfirm.current = false; setOpen(false); navigate('/auth', { state: { tab: 'signup', returnTo: window.location.pathname } }); }} defaultPhone={fields.contactWhatsapp} description="נשלח אליך קוד בן 6 ספרות ב-SMS. לאחר האימות החשבון ייפתח והמודעה תפורסם מיד." onVerified={async (result) => {
          const brokerFlow = fields.publisherType === 'broker' && !isBroker;
          if (brokerFlow && pendingAuthPublish.current) { pendingAuthPublish.current = { ...pendingAuthPublish.current, fields: { ...pendingAuthPublish.current.fields, brokerLicense: guestLicense } }; awaitingCertificate.current = true; }
          const tokenHash = result.token_hash;
          const { error } = result.session ? await supabase.auth.setSession(result.session) : tokenHash ? (await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' }).then(r => r.error ? supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'email' }) : r)) : { error: new Error('missing session') };
          if (error) { awaitingCertificate.current = false; throw new Error('האימות הצליח אך הכניסה נכשלה. נסו שוב.'); }
          if (!brokerFlow) { setOtpOpen(false); return; }
          // Broker license is checked against the official registry, then a matching certificate photo is mandatory.
          try { await verifyBrokerLicense(guestLicense, 'verify'); await refetchRoles(); setGuestStage('certificate'); }
          catch { await refetchRoles(); setLicenseReview(true); setReviewPhoto(null); setGuestStage('certificate'); }
        }} />}
        </>}
      </DialogContent>
    </Dialog>
    <MaybeDialog inline={inline} open={open && !entryPending} onOpenChange={onMainOpenChange}>
      {inline ? (open && !entryPending && <div ref={inlinePanel} dir="rtl" data-publisher-inline className="relative mx-auto flex w-full max-w-2xl flex-col pb-2 pt-1 animate-in fade-in slide-in-from-top-2 duration-300">
        {mainBody}
        {fadeTop !== null && createPortal(<div aria-hidden="true" className="fixed inset-x-0 bottom-0 z-30 bg-background" style={{ top: fadeTop }} onClick={e => e.stopPropagation()} />, document.body)}
      </div>) : <DialogContent dir="rtl" onOpenAutoFocus={event => event.preventDefault()} onClick={event => event.stopPropagation()} className={cn("h-[100dvh] w-screen max-w-none translate-x-[-50%] translate-y-[-50%] grid grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-0 overflow-hidden rounded-none border-0 p-4 sm:rounded-none sm:p-6 [&>button:last-child]:top-4 [&>button:last-child]:left-4 [&>button:last-child]:right-auto [&>button:last-child]:flex [&>button:last-child]:h-10 [&>button:last-child]:w-10 [&>button:last-child]:items-center [&>button:last-child]:justify-center sm:[&>button:last-child]:top-6 sm:[&>button:last-child]:left-6", pricingOnly && "!flex !flex-col !overflow-y-auto mx-auto h-[calc(100dvh-2rem)] w-[calc(100%-1rem)] max-w-2xl rounded-2xl bg-muted sm:rounded-2xl [&>button:last-child]:left-auto [&>button:last-child]:right-4 [&>button:last-child]:top-4 [&>button:last-child]:flex [&>button:last-child]:h-10 [&>button:last-child]:w-10 [&>button:last-child]:items-center [&>button:last-child]:justify-center sm:[&>button:last-child]:right-6 sm:[&>button:last-child]:top-6", pricingOnly && adminOnlyEdit && !adminUnlocked && "grid-rows-[auto_minmax(0,1fr)]")}>
        {mainBody}
      </DialogContent>}
      <ImageDeleteConfirmation open={pendingFileDelete !== null} onOpenChange={open => { if (!open) setPendingFileDelete(null); }} onConfirm={() => { setFiles(current => current.filter(file => file !== pendingFileDelete)); setVideos(current => current.filter(file => file !== pendingFileDelete)); setPendingFileDelete(null); }} />
      <Dialog open={legalSection !== null} onOpenChange={value => { if (!value) setLegalSection(null); }}>
        <DialogContent dir="rtl" className="grid h-[100dvh] w-screen max-w-none grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-none p-4 sm:max-w-3xl" onOpenAutoFocus={event => { event.preventDefault(); if (false) requestAnimationFrame(() => document.querySelector('[data-publisher-legal] #brokerage-commissions')?.scrollIntoView({ block: 'start' })); }}>
          <DialogHeader className="px-8"><DialogTitle>{legalSection === 'brokerage' ? 'תנאי התיווך' : 'התקנון'}</DialogTitle></DialogHeader>
          <div data-publisher-legal className="min-h-0 overflow-y-auto">{legalSection === 'brokerage' ? <BrokerageTermsContent /> : <Terms embedded />}</div>
        </DialogContent>
      </Dialog>
      <AlertDialog open={marketingInfoOpen} onOpenChange={setMarketingInfoOpen}>
        <AlertDialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>פניות ועדכונים על הפעילות שלך</AlertDialogTitle>
            <AlertDialogDescription className="text-right text-base leading-relaxed">
              רוצה לקבל מאת ריטה ו TORAFF הזדמנויות וכלים לקידום הנכס בווטסאפ, בSMS, במייל ובטלפון? ההסכמה מאפשרת עדכונים בהתאם להעדפות ולהרשאות שלך, לא שליחה בלתי מוגבלת בשמך. אפשר להמשיך בלי להסכים; פניות לנכס והודעות שירות ימשיכו כרגיל.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
            <Button type="button" variant="outline" className="h-auto whitespace-normal" onClick={() => { setMarketingInfoOpen(false); void submit(true); }}>המשך ללא הסכמה</Button>
            <Button type="button" className="h-auto whitespace-normal" onClick={() => { set('marketingAccepted', true); setMarketingInfoOpen(false); void submit(true, true); }}>אני מסכים/ה, המשך</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={confirming} onOpenChange={setConfirming}><DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">{!brokersOnlyMode && <PublicationLeadHelp />}<DialogHeader className="px-6"><DialogTitle className="text-right">{brokersOnlyMode ? 'אישור פרסום' : 'מחירים ותגמולים לפני פרסום'}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          {primaryPhoto && <img src={primaryPhoto} alt="תמונת הנכס הראשית" className="aspect-video w-full rounded-md object-cover" />}
          <p className="text-xs font-semibold text-muted-foreground">{fields.dealType === 'rent' ? 'להשכרה' : 'למכירה'} · {fields.propertyType}</p>
          <p className="break-words text-lg font-bold">{[addressLine, fields.city].filter(Boolean).join(', ')}</p>
          {fields.neighborhood && <p className="text-sm text-muted-foreground">{fields.neighborhood}</p>}
          <p className="text-2xl font-bold text-primary">₪{Number(fields.price || 0).toLocaleString('he-IL')}{fields.dealType === 'rent' ? ' / לחודש' : ''}</p>
          <dl className="grid grid-cols-3 gap-2 border-y border-border py-3 text-center text-sm">
            {fields.rooms && <div><dt className="text-xs text-muted-foreground">חדרים</dt><dd className="mt-1 font-semibold">{fields.rooms}</dd></div>}
            {fields.floor && <div><dt className="text-xs text-muted-foreground">קומה</dt><dd className="mt-1 font-semibold">{fields.floor}{fields.totalFloors && fields.totalFloors !== UNKNOWN_TOTAL_FLOORS ? ` מתוך ${fields.totalFloors}` : ''}</dd></div>}
            {(fields.sqm || fields.builtSqm) && <div><dt className="text-xs text-muted-foreground">שטח</dt><dd className="mt-1 font-semibold">{fields.sqm || fields.builtSqm} מ״ר</dd></div>}
          </dl>
        </div>
        <p className="rounded-md border border-primary/30 bg-primary/5 p-3 text-[16px] font-medium leading-relaxed text-foreground">{fields.brokerLicenseReview ? 'הנכס יישמר וימתין לאישור הרישיון לפני פרסום.' : brokersOnlyMode ? 'לאחר האישור הנכס יפורסם מיד ויישמר בנכסים שלי.' : allLeadPricesZero(fields) ? 'לאחר האישור הנכס יפורסם מיד למתווכים שותפים מורשים בלבד. הוא לא יוצג בלוח הציבורי לכל השותפים ויישאר בנכסים שלי.' : 'לאחר האישור הנכס יפורסם מיד בלוח הנכסים הציבורי ובעמוד הנכסים שלי שלך.'}</p>
        {!brokersOnlyMode && allLeadPricesZero(fields) && <ZeroLeadPriceWarning />}
        {renderStep(8)}
        {user && !brokersOnlyMode && <AccountLeadBudget key={activeWorkspaceId} ownerId={activeWorkspaceId} />}
        <div className="flex justify-between gap-2"><Button variant="outline" disabled={publishing} onClick={() => setConfirming(false)}>ביטול</Button><Button className="bg-success text-success-foreground hover:bg-success/90" disabled={publishing || !canPublish} title={canPublish ? undefined : `עדיין חסרים: ${missingPublish.join(' · ')}`} onClick={() => void submit()}>{publishing ? 'מפרסם…' : brokersOnlyMode ? 'שמירת נכס' : 'שמירת מחירים ופרסום'}</Button></div>
      </DialogContent></Dialog>
    </MaybeDialog>
    </>
  );
}

const toNum = (raw: unknown): number | null => {
  const n = Number(String(raw ?? '').replace(/[^\d.]/g, ''));
  return String(raw ?? '').trim() && Number.isFinite(n) ? n : null;
};
const decimalInput = (v: string) => { const c = v.replace(/[^\d.]/g, ''); const [a, ...rest] = c.split('.'); return rest.length ? `${a}.${rest.join('').slice(0, 2)}` : a; };
const toInt = (raw: unknown): number | null => { const n = toNum(raw); return n == null ? null : Math.round(n); };

export default PublicListingPublisher;

/** The publisher opens as a dialog, or inline as a panel under the page's add button. */
function MaybeDialog({ inline, open, onOpenChange, children }: { inline: boolean; open: boolean; onOpenChange: (value: boolean) => void; children: ReactNode }) {
  return inline ? <>{children}</> : <Dialog open={open} onOpenChange={onOpenChange}>{children}</Dialog>;
}
function MainTitle({ inline, children }: { inline: boolean; children: ReactNode }) {
  return inline ? <h2 className="text-lg font-semibold leading-none tracking-tight">{children}</h2> : <DialogTitle>{children}</DialogTitle>;
}

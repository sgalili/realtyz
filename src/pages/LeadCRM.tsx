import { LeadDescription } from '@/components/leads/LeadDescription';
import { useReportHeroSearchEmpty } from '@/lib/heroSearchAvailability';
import { ClientsAddButton } from '@/components/leads/ClientsAddButton';
import { TypewriterBanner } from '@/components/public/TypewriterBanner';
import { ClientWhatsAppScanPanel } from '@/components/leads/ClientWhatsAppScanPanel';
import { CardToolButton, CardToolPanel, cardToolButtonClass, FitToScreenBottom, ChatsIcon, HousePlusIcon, PersonPlusIcon, SignaturePlusIcon, WhatsAppScanIcon } from '@/components/leads/cardTools/CardTools';
import { RitaAutomationIcon } from '@/components/RitaAutomationIcon';
import { PersonalWhatsAppGate } from '@/components/profile/PersonalWhatsAppGate';
import { buildClientChatNavigation } from '@/lib/clientChatNavigation';
import { lazy, Suspense, type ReactNode } from 'react';
import { useSidebarCounts } from '@/hooks/useSidebarCounts';
import { ENTITY_ICONS, type EntityIconKey } from '@/lib/entityIcons';
const OwnerPropertiesPage = lazy(() => import('@/pages/Properties'));
// The chats page in embedded mode: only this client's WhatsApp conversation, inside the card's tool panel.
const EmbeddedClientChat = lazy(() => import('@/pages/OmnichannelInbox'));
import { effectiveWhatsApp } from '@/lib/propertyAttributes';
import { phoneLast9, phoneLast9Pattern } from '@/lib/personalReplyRouting';
import { LeadScreeningSettings } from '@/components/leads/LeadScreeningSettings';
import { BuyerRequirements } from '@/components/leads/BuyerRequirements';
import { BuyerMatchedProperties, useBuyerMatchCount } from '@/components/leads/BuyerMatchedProperties';
import { ClientLinkedProperties, useClientLinkedProperties } from '@/components/leads/ClientLinkedProperties';
import { ClientCardsList } from '@/components/leads/ClientCardsList';
import { Activity, CircleUserRound, MoreVertical } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLeadTimelineCounts } from '@/hooks/useLeadTimelineCounts';
import { RitaModeSelector } from '@/components/RitaModeSelector';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ritaAvatarRings } from '@/components/AiResponseToggle';
import { leadModePatch, resolveRitaMode, workspaceRitaMode, RITA_MODE_LABEL, type RitaMode } from '@/lib/ritaMode';
import { ritaIdentityFor } from '@/lib/ritaIdentity';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { resolveBuyerLeadKind } from '@/lib/buyerLeadKind';
import { ClientMatchButton, ClientMatchInlineResults } from '@/components/leads/ClientMatchButton';
import { InlineLabeledField } from '@/components/forms/InlineLabeledField';
import { AiResponseToggle } from '@/components/AiResponseToggle';
import { useBrokersOnly } from '@/hooks/usePlatformMode';
const RITA_TONE: Record<RitaMode, 'ritaSemi' | 'ritaAuto' | 'ritaOff'> = { semi: 'ritaSemi', autopilot: 'ritaAuto', off: 'ritaOff' };
function BrokerBuyerDetails({ lead, lockedKind, linked }: { linked?: ReactNode; lead:{ id:string;full_name:string;workspace_owner_id:string;lead_category?:string | null;address?:string | null;city?:string | null;preferences?:Record<string,unknown> }; lockedKind?: ClientPageKind }) {
  const brokersOnly = useBrokersOnly();
  const preferences = lead.preferences ?? {};
  const kind = resolveBuyerLeadKind(preferences['lead_kind'], lead.lead_category, lockedKind) ?? String(lockedKind ?? preferences['lead_kind'] ?? lead.lead_category ?? '');
  if (!brokersOnly || !['buyer','renter','seller','landlord','trader'].includes(kind)) return <>{linked}</>;
  return <><BuyerRequirements key={lead.id} leadId={lead.id} workspaceId={lead.workspace_owner_id} fullName={lead.full_name} kind={kind} preferences={preferences} leadCity={lead.city ?? null} matchingOnly={kind === 'buyer' || kind === 'renter'} {...(lead.address !== undefined ? { address:lead.address } : {})} />{linked}{(kind === 'buyer' || kind === 'renter') && <BuyerMatchedProperties key={`matches:${lead.id}`} leadId={lead.id} preferences={preferences} kind={kind} />}</>;
}
import SmartTimelineCard from '@/components/SmartTimelineCard';
import { ToraffLoader } from '@/components/ui/toraff-loader';
import { safeRows } from '@/lib/spreadsheetSafe';
import { showFullClientCard } from '@/lib/clientCardVisibility';
import { leadProgressFloor } from '@/lib/leadProgress';

import { useQuery, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { requestBuyerSearch, startBuyerSearch } from '@/lib/buyerSearch.functions';
import { BulkClientActions, type BulkClientAction } from '@/components/leads/BulkClientActions';
import { TemperatureGauge } from '@/components/leads/TemperatureGauge';
import { Link, useParams, useNavigate, useLocation, useSearchParams } from '@/lib/router-compat';
import { supabase } from '@/lib/supabaseClient';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { HorizontalTableScroll } from '@/components/ui/horizontal-table-scroll';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { Checkbox } from '@/components/ui/checkbox';
import { CallHistoryList } from '@/components/dealroom/CallHistoryList';
import { RitaLatestCallBadge, RitaQualificationTags } from '@/components/dealroom/RitaCallSummary';
import { parseRitaCallSummary } from '@/lib/ritaCallSummary';
import { Progress } from '@/components/ui/progress';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { OutcomePicker, OutcomeBadge, type InteractionOutcome } from '@/components/dealroom/OutcomePicker';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  Search, CheckCircle2, XCircle, User, MapPin, Tag, Clock,
  ArrowUpRight, ArrowDownLeft, Upload, FileSpreadsheet, AlertTriangle,
  Users, Trash2, X, Eye, Filter,
  Heart, MessageCircle, UserPlus, Map, Smile, Meh, Frown,
  Wallet, Compass, Radio, Target, Home as HomeIcon, Phone as PhoneIcon, Mail,
  Loader2, Pencil, Check, Send, SlidersHorizontal, Snowflake, Sun, Flame, Handshake, PenLine, Mountain,
  Square, SquareCheckBig, MessageSquare } from 'lucide-react';
import { useState, useRef, useMemo, useCallback, useEffect, useLayoutEffect } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { format } from 'date-fns';
import { toast } from 'sonner';
import type { WorkBook } from 'xlsx';
import { parsePdfToRows } from '@/lib/parsePdfTable';
import { importLeadBatch } from '@/lib/importLeads';
import { sendToN8n } from '@/lib/n8nService';
import { formatPhoneDisplay, isValidIsraeliPhone } from '@/lib/formatPhone';
import { useWorkspaceFeatures } from '@/hooks/useWorkspaceFeatures';
import { RitaAvatar } from '@/components/RitaAvatar';
import { AutomationAvatar } from '@/components/AutomationAvatar';
import { renderBrokerFirstOutreach, BROKER_WA_TEMPLATE_NAME } from '@/lib/brokerOutreachTemplates';
import { resolveLeadGender } from '@/lib/hebrewGender';
import VoterAvatar from '@/components/VoterAvatar';
import { BrandIcon } from '@/components/BrandIcon';
import { useAuth } from '@/hooks/useAuth';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useHomelyConnection } from '@/hooks/useHomelyConnection';
import { useDemoMode } from '@/hooks/useDemoMode';
import { useDemoGuard } from '@/hooks/useDemoGuard';
import { getDemoCandidateMessages, getDemoCandidateVoters } from '@/lib/demoData';
import {
  RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar,
  ResponsiveContainer
} from 'recharts';
import NewLeadDialog from '@/components/leads/NewLeadDialog';
import LinkedPropertiesField from '@/components/leads/LinkedPropertiesField';
import { ClosingRoomDialog, defaultSignatureTemplate } from '@/components/dealroom/ClosingRoomDialog';
import TaskFormDialog, { TASK_TYPE_NEW_TITLE, type TaskFormValues } from '@/components/tasks/TaskFormDialog';
import { TaskBellIcon } from '@/components/tasks/TaskBellIcon';
import { useClientSignatures, useClientTasks, useClientUnreadCount } from '@/hooks/useClientToolBadges';
import { ClientSignaturePanelBody, ClientTaskPanelBody } from '@/components/leads/cardTools/ClientTaskList';
import { FileSignature } from 'lucide-react';
import { LeadSignatureStatusSelect } from '@/components/signature/LeadSignatureStatusSelect';
import LeadEnrichmentPanel, { LeadEnrichmentButton, LeadEnrichmentIconButton } from '@/components/leads/LeadEnrichmentPanel';
import { ExcelIcon } from '@/components/icons/ExcelIcon';
import { useFreemiumStatus } from '@/hooks/useFreemiumStatus';
import { PriceTag } from '@/components/PriceTag';
import { Phone, Rows, Rows3, ArrowRight, Home, Building2, Plus, Upload as UploadIcon, UserRoundPlus, DownloadCloud } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { HomelyBulkSyncDialog } from '@/components/properties/HomelyBulkSyncDialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import OwnerPropertyGrid from '@/components/leads/OwnerPropertyGrid';
import LeadDirectionTabs from '@/components/leads/LeadDirectionTabs';
import { useUserRole } from '@/hooks/useUserRole';
import { useAffiliateLicense } from '@/hooks/useAffiliateLicense';
import { activeLeadSide, leadCategoryOrFilter, leadKindsForSide, parseLeadSide, resolveLeadKind, visibleLeadKinds, type LeadKind, type LeadSide } from '@/lib/leadCategoryFilters';
import { leadCategoryRoute } from '@/lib/leadCategoryRoutes';
import { ALL_CLIENTS_PRESENTATION, CLIENT_TYPE_NAVIGATION, clientKindLabel, clientTypePresentation, isClientPageKind, type ClientPageKind } from '@/lib/clientTypePresentation';
import { applyRealLeadFilters, isBlankPlaceholderLead } from '@/lib/realLeads';

/**
 * isOwnerLead — Sellers and Landlords are property OWNERS, not seekers.
 * Their profile must show property data (the 13 Homely columns) instead
 * of buyer/renter preferences like preferred area or requested budget.
 */
function isOwnerLead(lead: any): boolean {
  const kind = lead?.preferences?.lead_kind;
  if (kind === 'seller' || kind === 'landlord') return true;
  // deal_type 'sell' = listing for sale by owner
  if (lead?.deal_type === 'sell') return true;
  return false;
}

/**
 * Map a numeric budget (preferences.budget_max) to the CRM dropdown token so a
 * budget captured by chat/WhatsApp intake shows up pre-selected.
 * Kept in sync with the budget option lists in the profile sheet.
 */
function budgetTokenFromAmount(amount: number, isRental: boolean): string {
  const v = Number(amount ?? 0);
  if (!isFinite(v) || v <= 0) return '';
  if (isRental) {
    if (v <= 3500) return '0-3500';
    if (v <= 5000) return '3500-5000';
    if (v <= 7000) return '5000-7000';
    if (v <= 10000) return '7000-10000';
    if (v <= 15000) return '10000-15000';
    return '15000+';
  }
  if (v <= 1500000) return '0-1500000';
  if (v <= 2500000) return '1500000-2500000';
  if (v <= 4000000) return '2500000-4000000';
  if (v <= 6000000) return '4000000-6000000';
  if (v <= 10000000) return '6000000-10000000';
  return '10000000+';
}

/** Hebrew display dictionary for the "ערוץ הגעה" (source) dropdown. */
const SOURCE_LABEL_HE: Record<string, string> = {
  webtiv_stream: 'סטרים ובטיב',
  webtiv: 'ובטיב',
  homely: 'הומלי',
  shortlink: 'קמפיין פייסבוק',
  facebook: 'פייסבוק',
  facebook_groups: 'פייסבוק קבוצות',
  instagram: 'אינסטגרם',
  whatsapp: 'וואטסאפ',
  inbound_call: 'שיחה נכנסת',
  yad2: 'יד2',
  website: 'אתר',
  manual: 'ידנית',
};

/** Hebrew display dictionary for the "סטטוס לקוח" (lead_stage) dropdown. */
const STAGE_LABEL_HE: Record<string, string> = {
  new: 'ליד חדש',
  new_lead: 'ליד חדש',
  contacted: 'יצר קשר',
  engaging: 'בטיפול',
  cold: 'ליד קר',
  qualified: 'ליד מוסמך',
  touring: 'בסיור נכסים',
  offer_pending: 'ממתין להצעה',
  negotiation: 'במשא ומתן',
  closed: 'סגר עסקה',
  broker_new: 'מתווך חדש',
  broker_contacted: 'נוצר קשר',
  broker_interested: 'מתעניין במערכת',
  broker_demo_scheduled: 'נקבעה הדגמה',
  broker_trial: 'בתקופת ניסיון',
  broker_paying: 'לקוח משלם',
  broker_inactive: 'לא פעיל',
};

const BROKER_STAGE_OPTIONS = [
  { v: 'broker_new', l: 'מתווך חדש' },
  { v: 'broker_contacted', l: 'נוצר קשר' },
  { v: 'broker_interested', l: 'מתעניין במערכת' },
  { v: 'broker_demo_scheduled', l: 'נקבעה הדגמה' },
  { v: 'broker_trial', l: 'בתקופת ניסיון' },
  { v: 'broker_paying', l: 'לקוח משלם' },
  { v: 'broker_inactive', l: 'לא פעיל' },
];

function contactSubtitle(lead: any, messages: any[] = [], chats: any[] = []): string {
  const prefs = (lead?.preferences ?? {}) as Record<string, any>;
  const listing = lead?.__listing ?? {};
  const kind = String(prefs.lead_kind ?? '');
  const corpus = [...messages, ...chats].map((row) => String(row?.content ?? '')).join(' ');
  const first = (...values: unknown[]) => values
    .map((value) => String(value ?? '').trim())
    .find(Boolean) ?? '';
  const chatMatch = (pattern: RegExp) => first(corpus.match(pattern)?.[1]);
  const city = first(lead?.city, prefs.city, listing.city);
  const neighborhood = first(
    lead?.neighborhood,
    prefs.neighborhood,
    prefs.preferred_neighborhood,
    chatMatch(/(?:בשכונת|שכונת)\s+([א-ת][א-ת\s'-]{1,30}?)(?=\s+(?:ב|שב)?(?:הרצליה|תל אביב|רמת גן|חיפה|ירושלים|נתניה|רעננה|כפר סבא)\b|[,.]|$)/i),
  );
  const address = first(
    lead?.address,
    prefs.property_address,
    prefs.address,
    listing.address,
    chatMatch(/(?:ברחוב|רחוב)\s+([א-ת][א-ת\s'\-]+?\s+\d+[א-ת]?)(?=[,.]|\s+(?:ב)?[א-ת]{3,}|$)/i),
  );
  const agency = first(
    lead?.agency_name,
    prefs.agency_name,
    prefs.office_name,
    chatMatch(/(?:ממשרד|משרד(?:\s+התיווך)?)\s+([א-תA-Za-z0-9][א-תA-Za-z0-9\s'\-&]{1,40}?)(?=[,.]|$)/i),
  );
  const area = first(lead?.operating_area, prefs.operating_area, prefs.service_area, city);
  const propertyTypeMap: Record<string, string> = {
    apartment: 'דירה', house: 'בית', cottage: 'קוטג׳', penthouse: 'פנטהאוז',
    studio: 'דירת סטודיו', office: 'משרד', land: 'מגרש',
  };
  const propertyType = propertyTypeMap[first(prefs.property_type, prefs.listing_type, listing.property_type)] || 'דירה';
  const location = address
    ? `${address.startsWith('רחוב') ? '' : 'רחוב '}${address}${city && !address.includes(city) ? `, ${city}` : ''}`
    : neighborhood
      ? `שכונת ${neighborhood}${city && neighborhood !== city ? ` ב${city}` : ''}`
      : city;

  const female = resolveLeadGender(lead) === 'female';
  const broker = female ? 'מתווכת' : 'מתווך';
  const partner = female ? 'שותפה' : 'שותף';
  const active = female ? 'הפועלת' : 'הפועל';
  if (kind === 'broker') return agency ? `${broker} ממשרד ${agency}${area && !agency.includes(area) ? `, ${area}` : ''}` : area ? `${broker} ${active} באזור ${area}` : `${broker} נדל״ן`;
  if (kind === 'affiliate') return agency ? `${partner} מ${agency}` : area ? `${partner} ${active} באזור ${area}` : partner;
  if (kind === 'seller') return `${female ? 'מוכרת' : 'מוכר'} ${propertyType}${location ? ` ב${location}` : ''}`;
  if (kind === 'landlord') return `${female ? 'משכירה' : 'משכיר'} ${propertyType}${location ? ` ב${location}` : ''}`;
  if (kind === 'renter' || kind === 'buyer') return `${female ? 'מחפשת' : 'מחפש'} ${propertyType} ${kind === 'renter' ? 'להשכרה' : 'לקנייה'}${location ? ` ב${location}` : ''}`;
  return city;
}

// Lenient phone cleaner. Accepts any standard-length number (8-11 digits),
// with or without a leading zero / country code. Returns a stored form, or
// null only when there really is no usable number.
function normalizeIsraeliPhone(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  let digits = String(raw).replace(/\D/g, '');
  if (!digits) return null;
  // Strip international prefixes: 00972..., +972..., 972...
  if (digits.startsWith('00972')) digits = '0' + digits.slice(5);
  else if (digits.startsWith('972')) digits = '0' + digits.slice(3);
  // Local mobile/landline without a leading zero (e.g. 5XXXXXXXX, 3XXXXXXX)
  if (!digits.startsWith('0') && digits.length >= 8 && digits.length <= 10) digits = '0' + digits;
  // Accept any plausible length after cleaning
  if (digits.length < 8 || digits.length > 12) return null;
  // Israeli local form → international storage form for consistency
  if (/^0\d{7,9}$/.test(digits)) return '972' + digits.slice(1);
  return digits;
}



const interestHebrew: Record<string, string> = {
  Security: 'ביטחון', Economy: 'כלכלה', 'Legal/Judicial': 'משפט',
  Legal: 'משפט', Campaign: 'קמפיין', 'Smart Link': 'קישור חכם', Engagement: 'מעורבות',
};
const statusHebrew: Record<string, string> = {
  // Real-estate CRM lead statuses (Hebrew only in the UI)
  new: 'ליד חדש',
  lead: 'ליד חדש',
  cold: 'ליד קר',
  qualified: 'ליד מוסמך',
  negotiation: 'במשא ומתן',
  closed: 'נסגרה עסקה',
  // Legacy fallbacks
  supporter: 'נסגרה עסקה', active: 'ליד מוסמך',
  inactive: 'לא רלוונטי כרגע', contacted: 'נוצר קשר', voted: 'נסגרה עסקה',
};
/** Hebrew display dictionary for the sentiment ("יחס הלקוח") filter. */
const SENTIMENT_LABEL_HE: Record<string, string> = {
  positive: 'חיובי',
  neutral: 'ניטרלי',
  negative: 'שלילי',
};

const loyaltyConfig: Record<string, { label: string; color: string }> = {
  cold: { label: 'ליד קר', color: 'bg-slate-500/15 text-slate-700 border-slate-300' },
  qualified: { label: 'ליד מוסמך', color: 'bg-emerald-500/15 text-emerald-700 border-emerald-300' },
  negotiation: { label: 'במשא ומתן', color: 'bg-amber-500/15 text-amber-700 border-amber-300' },
  closed: { label: 'נסגר', color: 'bg-emerald-500/15 text-emerald-700 border-emerald-300' },
  // Legacy
  supporter: { label: 'נסגר', color: 'bg-emerald-500/15 text-emerald-700 border-emerald-300' },
  active: { label: 'ליד מוסמך', color: 'bg-emerald-500/15 text-emerald-700 border-emerald-300' },
  lead: { label: 'ליד קר', color: 'bg-slate-500/15 text-slate-700 border-slate-300' },
  inactive: { label: 'לא רלוונטי', color: 'bg-red-500/15 text-red-700 border-red-300' },
  contacted: { label: 'נוצר קשר', color: 'bg-slate-500/15 text-slate-700 border-slate-300' },
  voted: { label: 'נסגר', color: 'bg-emerald-500/15 text-emerald-700 border-emerald-300' },
};
const hebrewLabel = (map: Record<string, string>, val: string | null | undefined) =>
  val ? map[val] || val : null;

const radarAxisLabels: Record<string, string> = {
  security: 'ביטחון', economy: 'כלכלה', judicial: 'משפט', social: 'חברה', governance: 'ממשל',
};

const demoInterestOptions = ['ביטחון', 'כלכלה', 'חינוך', 'בריאות', 'תחבורה', 'סביבה', 'דיור', 'תרבות'];

interface ImportRow {
  full_name: string;
  phone_number: string;
  city?: string;
  interest_tag?: string;
  identity_number?: string;
  email?: string;
  agency_name?: string;
  operating_area?: string;
  notes?: string;
  /** All ORIGINAL columns from the source file (header → value), so we never
   * lose data the agent might want later (budget, neighborhood, source, etc.). */
  extra?: Record<string, string>;
}

// Bilingual header mapping (Hebrew + English). Keys are normalized (lowercased, trimmed, quotes stripped)
const HEADER_ALIASES: Record<string, string[]> = {
  first_name: ['first name', 'firstname', 'private name', 'given name', 'שם פרטי', 'שם_פרטי'],
  last_name: ['last name', 'lastname', 'family name', 'surname', 'שם משפחה', 'שם_משפחה', 'משפחה'],
  full_name: ['full name', 'fullname', 'name', 'שם', 'שם מלא', 'full_name'],
  phone: ['phone', 'mobile', 'phone number', 'cell', 'cellphone', 'mobile number', 'טלפון', 'סלולרי', 'נייד', 'מס טלפון', 'מס טלפון 1', 'מספר טלפון', 'phone_number'],
  email: ['email', 'e-mail', 'mail', 'אימייל', 'דוא"ל', 'דואל', 'דואר אלקטרוני'],
  city: ['city', 'town', 'locality', 'עיר', 'יישוב', 'ישוב'],
  identity_number: ['id', 'id number', 'identity number', 'national id', 'ת.ז', 'תז', 'מספר זהות', 'תעודת זהות', 'identity_number'],
  interest_tag: ['interest', 'tag', 'topic', 'נושא', 'נושא עניין', 'תג', 'interest_tag'],
  agency_name: ['agency', 'office', 'agency name', 'office name', 'company', 'brokerage', 'משרד', 'שם משרד', 'משרד תיווך', 'סוכנות', 'חברה'],
  operating_area: ['area', 'operating area', 'region', 'activity area', 'coverage', 'אזור', 'אזור פעילות', 'איזור פעילות', 'אזורי פעילות', 'איזור'],
  notes: ['notes', 'note', 'comments', 'remarks', 'הערות', 'הערה', 'תגובות'],
};

function normalizeHeader(h: string): string {
  return String(h ?? '')
    .replace(/["'`]/g, '')
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

// Specific fields are matched BEFORE generic ones so a column like "שם משרד"
// is never swallowed by the generic "שם" (full_name) alias.
const FIELD_PRIORITY = [
  'agency_name',
  'operating_area',
  'notes',
  'email',
  'identity_number',
  'phone',
  'city',
  'interest_tag',
  'first_name',
  'last_name',
  'full_name',
];

function buildHeaderMap(headers: string[]): Record<string, string> {
  // Returns: { canonicalField: actualHeaderInFile }
  const map: Record<string, string> = {};
  const normalized = headers.map((h) => ({ raw: h, norm: normalizeHeader(h) }));
  const claimed = new Set<string>();
  const fields = FIELD_PRIORITY.filter((f) => HEADER_ALIASES[f]).concat(
    Object.keys(HEADER_ALIASES).filter((f) => !FIELD_PRIORITY.includes(f)),
  );

  // Pass 1: exact alias match
  for (const field of fields) {
    const aliasSet = new Set(HEADER_ALIASES[field].map(normalizeHeader));
    const hit = normalized.find((h) => !claimed.has(h.raw) && aliasSet.has(h.norm));
    if (hit) { map[field] = hit.raw; claimed.add(hit.raw); }
  }

  // Pass 2: fuzzy fallback — header CONTAINS an alias (handles "שם המשרד",
  // "אזור הפעילות", "טלפון נייד", "הערות נוספות", "שם מלא של המתווך"...)
  for (const field of fields) {
    if (map[field]) continue;
    const aliases = HEADER_ALIASES[field]
      .map(normalizeHeader)
      .filter((a) => a.length >= 2)
      .sort((a, b) => b.length - a.length);
    const hit = normalized.find(
      (h) => !claimed.has(h.raw) && h.norm && aliases.some((a) => h.norm.includes(a)),
    );
    if (hit) { map[field] = hit.raw; claimed.add(hit.raw); }
  }

  return map;
}

function getInitials(name: string | null): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return parts[0].substring(0, 2).toUpperCase();
}

const CircularScore = ({ score }: { score: number }) => {
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;
  const color = score >= 60 ? 'hsl(var(--success))' : score >= 30 ? 'hsl(var(--warning))' : 'hsl(var(--destructive))';
  return (
    <div className="relative w-28 h-28 mx-auto">
      <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="hsl(var(--muted))" strokeWidth="8" />
        <circle cx="50" cy="50" r={radius} fill="none" stroke={color} strokeWidth="8"
          strokeDasharray={circumference} strokeDashoffset={offset}
          strokeLinecap="round" className="transition-all duration-700" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-bold" style={{ color }}>{score}</span>
        <span className="text-[10px] text-muted-foreground">מתוך 100</span>
      </div>
    </div>
  );
};

const PAGE_SIZE = 50;

const CRM_MESSAGE_CHANNELS = [
  { key: 'whatsapp', brand: 'whatsapp', label: 'וואטסאפ', textClass: 'text-social-whatsapp' },
  { key: 'messenger', brand: 'messenger', label: 'מסנג׳ר', textClass: 'text-social-messenger' },
  { key: 'instagram', brand: 'instagram', label: 'אינסטגרם', textClass: 'text-social-instagram' },
  { key: 'linkedin', brand: 'linkedin', label: 'לינקדאין', textClass: 'text-social-linkedin' },
  { key: 'x', brand: 'x', label: 'X', textClass: 'text-social-x' },
  { key: 'tiktok', brand: 'tiktok', label: 'טיקטוק', textClass: 'text-social-tiktok' },
  { key: 'telegram', brand: 'telegram', label: 'טלגרם', textClass: 'text-social-telegram' },
  { key: 'sms', brand: null, label: 'מסרון', textClass: 'text-social-sms' },
  { key: 'email', brand: null, label: 'דוא״ל', textClass: 'text-social-email' },
] as const;

function socialHandleFromLead(lead: any, platform: string): string | null {
  const prefs = (lead?.preferences ?? {}) as Record<string, any>;
  const socials = Array.isArray(prefs.socials) ? prefs.socials : [];
  const fromArr = socials.find((s: any) => String(s?.platform || '').toLowerCase() === platform)?.handle;
  const value =
    platform === 'instagram' ? (lead?.instagram_handle || fromArr) :
    platform === 'facebook' ? (lead?.facebook_handle || lead?.facebook_user_id || prefs.facebook_url || fromArr) :
    platform === 'messenger' ? (lead?.messenger_id || lead?.facebook_user_id || lead?.facebook_handle || prefs.facebook_url || fromArr) :
    platform === 'linkedin' ? (prefs.linkedin_url || fromArr) :
    platform === 'x' ? (lead?.x_username || lead?.twitter_username || prefs.x_handle || fromArr) :
    platform === 'tiktok' ? (lead?.tiktok_username || lead?.tiktok_handle || prefs.tiktok_handle || fromArr) :
    platform === 'youtube' ? (lead?.youtube_handle || prefs.youtube_url || fromArr) :
    platform === 'telegram' ? (lead?.telegram_username || fromArr) :
    null;
  return value ? String(value) : null;
}

function EditableInlineText({
  value,
  placeholder,
  onSave,
  validate,
  inputMode,
  dir,
  className,
  ariaLabel,
}: {
  value: string;
  placeholder: string;
  onSave: (next: string) => Promise<void> | void;
  validate?: (v: string) => string | null;
  inputMode?: 'text' | 'tel' | 'email';
  dir?: 'rtl' | 'ltr';
  className?: string;
  ariaLabel: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (!editing) setDraft(value); }, [value, editing]);

  const commit = async () => {
    const trimmed = draft.trim();
    if (trimmed === value.trim()) { setEditing(false); return; }
    const err = validate?.(trimmed);
    if (err) { toast.error(err); return; }
    setSaving(true);
    try {
      await onSave(trimmed);
      setEditing(false);
    } catch (e: any) {
      toast.error(e?.message || 'שמירה נכשלה');
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <div className="flex items-center gap-1">
        <Input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); commit(); }
            if (e.key === 'Escape') { e.preventDefault(); setEditing(false); setDraft(value); }
          }}
          inputMode={inputMode}
          dir={dir}
          aria-label={ariaLabel}
          placeholder={placeholder}
          className={`h-10 text-base ${className || ''}`}
        />
        <Button type="button" size="icon" variant="ghost" className="h-9 w-9 text-emerald-600" onClick={commit} disabled={saving} aria-label="שמור">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
        </Button>
        <Button type="button" size="icon" variant="ghost" className="h-9 w-9 text-muted-foreground" onClick={() => { setEditing(false); setDraft(value); }} aria-label="ביטול">
          <X className="h-4 w-4" />
        </Button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); setEditing(true); }}
      className={`group inline-flex items-center gap-1 text-right hover:text-primary transition-colors ${className || ''}`}
      aria-label={ariaLabel}
      dir={dir}
    >
      <span className="min-w-0 whitespace-normal break-words">{value || placeholder}</span>
      <Pencil className="h-4 w-4 opacity-0 group-hover:opacity-70 transition-opacity shrink-0" />
    </button>
  );
}


const LeadCRM = ({ activityOnly = false, embeddedLeadId, onEmbeddedClose, lockedKind, allClients = false }: { activityOnly?: boolean; embeddedLeadId?: string; onEmbeddedClose?: () => void; lockedKind?: LeadKind; allClients?: boolean } = {}) => {
  const { connected: homelyConnected } = useHomelyConnection();
  const { user } = useAuth();
  const { recruitmentMode, listingsEnabled } = useWorkspaceFeatures();
  const activeWorkspaceId = useActiveWorkspaceOwnerId();

  /**
   * Owner id used when saving contacts. Falls back to the signed-in user when the
   * cached active workspace is one this user is not actually a member of, otherwise
   * the saved row would be invisible to them and the write is rejected.
   */
  const resolveOwnerId = async (): Promise<string | null> => {
    const uid = user?.id ?? null;
    if (!activeWorkspaceId || !uid || activeWorkspaceId === uid) return uid;
    try {
      const { data } = await supabase
        .from('workspace_memberships')
        .select('workspace_owner_id')
        .eq('user_id', uid)
        .eq('workspace_owner_id', activeWorkspaceId)
        .maybeSingle();
      return data ? activeWorkspaceId : uid;
    } catch {
      return uid;
    }
  };
  const { isDemoMode, demoCandidateId } = useDemoMode();
  const blockDemoAction = useDemoGuard();
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());

  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const searchExpanded = searchFocused || search.trim().length > 0;
  const [interestFilter, setInterestFilter] = useState<string>('all');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [profileFilter, setProfileFilter] = useState<string>('all');
  const [dealTypeFilter, setDealTypeFilter] = useState<string>('all');
  const [leadKindsState, setLeadKinds] = useState<LeadKind[]>(lockedKind ? [lockedKind] : []);
  // Dedicated client-type pages (sellers/buyers/landlords/renters) pin one category.
  const leadKinds = lockedKind ? [lockedKind] : leadKindsState;
  const typeCopy = allClients && !lockedKind ? ALL_CLIENTS_PRESENTATION : clientTypePresentation(lockedKind);
  const leadKindFilter = leadKinds.length ? [...leadKinds].sort().join(',') : 'all';
  const brokersOnlyMode = useBrokersOnly();
  const roleInfo = useUserRole();
  const termsAcceptedAt = useAffiliateLicense().license.termsAcceptedAt;
  const isDeveloperView = roleInfo.isDeveloper && !roleInfo.isTeamMember;
  const isOwnerOnlyView = roleInfo.isPropertyOwnerOnly;
  const isBrokerView = roleInfo.roles.some((role) => ['managing_broker', 'lead_agent', 'agent', 'assistant', 'junior_agent'].includes(role));
  // Pills shown depend on the signed-in account type; partners appear only after accepted affiliate terms.
  const leadKindOptions = useMemo(() => {
    const all: { v: LeadKind; label: string }[] = [
      { v: 'buyer', label: 'קונים' }, { v: 'seller', label: 'מוכרים' }, { v: 'renter', label: 'שוכרים' },
      { v: 'landlord', label: 'משכירים' }, { v: 'broker', label: 'מתווכים' }, { v: 'affiliate', label: 'שותפים' },
    ];
    if (allClients) return all.filter((option) => isClientPageKind(option.v));
    const allowed = visibleLeadKinds({
      ownerOnly: isOwnerOnlyView,
      developer: isDeveloperView,
      broker: isBrokerView,
      affiliateConsented: !!user && roleInfo.isAffiliate && !!termsAcceptedAt,
    });
    return all.filter((o) => allowed.includes(o.v) && (!brokersOnlyMode || o.v !== 'affiliate'));
  }, [allClients, isOwnerOnlyView, isDeveloperView, isBrokerView, roleInfo.isAffiliate, termsAcceptedAt, user, brokersOnlyMode]);
  const categoryOrFilter = lockedKind ? leadCategoryOrFilter([lockedKind], [lockedKind], !isDemoMode) : allClients && leadKinds.length === 0 ? '' : leadCategoryOrFilter(leadKinds, leadKindOptions.map((option) => option.v));
  useEffect(() => {
    setLeadKinds((cur) => cur.filter((k) => leadKindOptions.some((o) => o.v === k)));
  }, [leadKindOptions]);
  const [sentimentFilter, setSentimentFilter] = useState<string>('all');
  const [channelFilter, setChannelFilter] = useState<string>('all');
  const [compactMode, setCompactMode] = useState<boolean>(() => {
    try { return localStorage.getItem('crm.compact') === '1'; } catch { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem('crm.compact', compactMode ? '1' : '0'); } catch {}
  }, [compactMode]);
  const freemium = useFreemiumStatus();
  const { leadId: routeLeadId } = useParams<{ leadId?: string }>();
  const navigate = useNavigate();
  const routeLocation = useLocation();
  // Sidebar 'new contacts' button opens the list pre-filtered to untreated contacts.
  useEffect(() => {
    if (new URLSearchParams(routeLocation.search).get('filter') === 'untreated') setStatusFilter('untreated');
  }, [routeLocation.search]);
  // Broker hubs: ?side=supply|demand preselects that side's granular categories.
  const urlSide = parseLeadSide(new URLSearchParams(routeLocation.search).get('side'));
  useEffect(() => {
    if (urlSide) setLeadKinds(leadKindsForSide(urlSide, leadKindOptions.map((o) => o.v)));
  }, [urlSide, leadKindOptions]);
  const currentSide = activeLeadSide(leadKinds, leadKindOptions.map((o) => o.v));
  const selectSide = (side: LeadSide) => {
    const params = new URLSearchParams(routeLocation.search);
    if (currentSide === side) { params.delete('side'); setLeadKinds([]); }
    else params.set('side', side);
    const q = params.toString();
    navigate({ pathname: routeLocation.pathname, search: q ? `?${q}` : '' }, { replace: true, state: routeLocation.state });
  };
  const returnLeadId = (routeLocation.state as { profileReturnLeadId?: string } | null)?.profileReturnLeadId;
  const [selectedVoterId, setSelectedVoterId] = useState<string | null>(embeddedLeadId ?? routeLeadId ?? returnLeadId ?? null);
  const listReturnLeadRef = useRef<string | null>(null);
  // The client's pinned tools row: its height lets a property opened in the card pin right under it.
  const crmToolsRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = crmToolsRef.current; if (!el || typeof ResizeObserver === 'undefined') return;
    const set = () => document.documentElement.style.setProperty('--crm-tools-h', `${el.offsetHeight}px`);
    set(); const ro = new ResizeObserver(set); ro.observe(el);
    return () => { ro.disconnect(); document.documentElement.style.removeProperty('--crm-tools-h'); };
  });
  const openLeadCard = (id: string) => { listReturnLeadRef.current = id; setSelectedVoterId(id); };
  const [timelineOpenKey, setTimelineOpenKey] = useState(0);
  // Event counter click: open the card, expand the full timeline and scroll to it.
  const openLeadTimeline = (id: string) => {
    openLeadCard(id); setTimelineOpenKey(k => k + 1);
    [120, 400, 900].forEach(d => window.setTimeout(() => document.getElementById('lead-full-timeline')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), d));
  };
  const cardFromList = (!!lockedKind || allClients) && !embeddedLeadId && !routeLeadId && !!selectedVoterId;
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('client-card:state', { detail: cardFromList }));
    if (!cardFromList) return;
    const onBack = () => {
      const rowId = listReturnLeadRef.current;
      setSelectedVoterId(null);
      if (rowId) [60, 300].forEach(d => window.setTimeout(() => document.querySelector(`[data-lead-row="${CSS.escape(rowId)}"]`)?.scrollIntoView({ block: 'center' }), d));
    };
    window.addEventListener('client-card:back', onBack);
    return () => { window.removeEventListener('client-card:back', onBack); window.dispatchEvent(new CustomEvent('client-card:state', { detail: false })); };
  }, [cardFromList]);

  // Sync sheet open-state with the URL param so /lead-crm/:id opens the profile.
  useEffect(() => {
    if (embeddedLeadId) { setSelectedVoterId(embeddedLeadId); return; }
    if (routeLeadId && routeLeadId !== selectedVoterId) setSelectedVoterId(routeLeadId);
    if (!routeLeadId && !returnLeadId && selectedVoterId) setSelectedVoterId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeLeadId, embeddedLeadId]);
  const [statusInfoOpen, setStatusInfoOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectMode, setSelectMode] = useState(false);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [newLeadOpen, setNewLeadOpen] = useState(false);
  const [homelyContactsSyncOpen, setHomelyContactsSyncOpen] = useState(false);
  const [homelySyncing, setHomelySyncing] = useState(false);

  const handleHomelySync = async () => {
    if (homelySyncing || !homelyConnected) return;
    setHomelySyncing(true);
    window.dispatchEvent(new Event('leads:busy:on'));
    const t = toast.loading('מסנכרן לידים מהומלי...');
    try {
      const { data, error } = await supabase.functions.invoke('homely-leads', { body: { wipe_first: true } });
      if (error) throw error;
      const imported = (data as any)?.imported ?? 0;
      const note = (data as any)?.note;
      if (!(data as any)?.connected) {
        const desc = note === 'no_credentials' ? 'הגדר אישורי Homely בהגדרות API'
          : note === 'no_password' ? 'סיסמת Homely חסרה'
          : note === 'missing_guids' ? 'תצורת סנכרון Webtiv חסרה — אין GUID של קונים/מוכרים. עדכן בהגדרות.'
          : (data as any)?.error || 'בדוק אישורים בהגדרות';
        toast.error('Homely לא מחובר', { id: t, description: desc });
      } else {
        const total = (data as any)?.total ?? 0;
        const skipped = (data as any)?.skipped ?? 0;
        toast.success('הסנכרון מול Homely הושלם בהצלחה!', { id: t, description: imported ? `נוספו ${imported} רשומות (סה"כ ${total}, דילוג ${skipped})` : `אין רשומות חדשות (נסרקו ${total})` });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['leads-infinite'] }),
        queryClient.invalidateQueries({ queryKey: ['leads-total'] }),
        queryClient.invalidateQueries({ queryKey: ['lead-filter-options'] }),
        queryClient.invalidateQueries({ queryKey: ['inbox-chats'] }),
      ]);
    } catch (e: any) {
      toast.error('סנכרון Homely נכשל', { id: t, description: e?.message ?? String(e) });
    } finally {
      setHomelySyncing(false);
      window.dispatchEvent(new Event('leads:busy:off'));
    }
  };

  const [deleting, setDeleting] = useState(false);
  const [importPreview, setImportPreview] = useState<ImportRow[]>([]);
  const [importStats, setImportStats] = useState<{ total: number; valid: number; duplicates: number; invalid: number; healthPct: number; detectedFields: string[]; missingPhone: boolean } | null>(null);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  // Lead kind selected by the agent BEFORE confirming an import. Drives deal_type
  // and preferences.lead_kind on every inserted row so buyers/sellers/renters/landlords
  // stay in the right pipeline from day one.
  const [importLeadKind, setImportLeadKind] = useState<'buyer' | 'seller' | 'renter' | 'landlord' | 'broker' | 'affiliate'>(lockedKind ?? 'buyer');
  useEffect(() => { if (lockedKind) setImportLeadKind(lockedKind); }, [lockedKind]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [addVoterOpen, setAddVoterOpen] = useState(false);
  useEffect(() => { if (addVoterOpen) window.scrollTo({ top: 0, behavior: 'smooth' }); }, [addVoterOpen]);
  const nestedMenuAtRef = useRef(0);
  useEffect(() => {
    const mark = () => { if (document.querySelector('[data-radix-select-viewport], [data-radix-menu-content], [data-radix-popper-content-wrapper]')) nestedMenuAtRef.current = Date.now(); };
    document.addEventListener('pointerdown', mark, true);
    document.addEventListener('keydown', mark, true);
    return () => { document.removeEventListener('pointerdown', mark, true); document.removeEventListener('keydown', mark, true); };
  }, []);
  const [singleDeleteId, setSingleDeleteId] = useState<string | null>(null);
  const [deletingSingle, setDeletingSingle] = useState(false);
  const [newVoter, setNewVoter] = useState({ full_name: '', phone_number: '', city: '', identity_number: '', instagram_handle: '', telegram_username: '' });
  const [addingVoter, setAddingVoter] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importIsJson, setImportIsJson] = useState(false);
  const queryClient = useQueryClient();

  const [debouncedSearch, setDebouncedSearch] = useState('');
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tableContainerRef = useRef<HTMLDivElement>(null);
  // The table always runs down to the bottom of the page area (just above the footer), on every screen size.
  useLayoutEffect(() => {
    const el = tableContainerRef.current;
    const main = el?.closest('main') as HTMLElement | null;
    if (!el || !main) return;
    const fit = () => {
      const offset = el.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop;
      const pad = parseFloat(getComputedStyle(main).paddingBottom) || 0;
      el.style.height = `${Math.max(240, Math.floor(main.clientHeight - offset - pad))}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(main);
    if (el.parentElement) observer.observe(el.parentElement.parentElement ?? el.parentElement);
    window.addEventListener('resize', fit);
    return () => { observer.disconnect(); window.removeEventListener('resize', fit); };
  });

  // Debounce search input
  useEffect(() => {
    searchTimerRef.current = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(searchTimerRef.current);
  }, [search]);

  // Silent WhatsApp profile-photo sweep for contacts without a photo; no reports, toasts or buttons.
  const handleSyncProfilePictures = async () => {
    try {
      const { error } = await supabase.functions.invoke('fetch-wa-avatars', { body: { limit: 2000, owner_id: activeWorkspaceId } });
      if (!error) { queryClient.invalidateQueries({ queryKey: ['leads-infinite'] }); }
    } catch { /* silent by design */ }
  };
  const silentAvatarSweepRef = useRef<string | null>(null);
  useEffect(() => {
    if (isDemoMode || !activeWorkspaceId || silentAvatarSweepRef.current === activeWorkspaceId) return;
    silentAvatarSweepRef.current = activeWorkspaceId;
    void handleSyncProfilePictures();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorkspaceId, isDemoMode]);

  // Nothing to search in a completely empty list: the hero magnifier is ignored and reported as unavailable.
  const nothingToSearchRef = useRef(false);
  useEffect(() => {
    const toggle = () => { if (!nothingToSearchRef.current) setSearchOpen((open) => !open); };
    const request = () => window.dispatchEvent(new CustomEvent('leads:search-state', { detail: { open: searchOpen, available: !nothingToSearchRef.current } }));
    window.addEventListener('leads:toggle-search', toggle);
    window.addEventListener('leads:request-search-state', request);
    return () => {
      window.removeEventListener('leads:toggle-search', toggle);
      window.removeEventListener('leads:request-search-state', request);
    };
  }, [searchOpen]);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('leads:search-state', { detail: { open: searchOpen, available: !nothingToSearchRef.current } }));
  }, [searchOpen]);

  // Listen for hero-emitted add events (the '+' button lives in PageHero now).
  useEffect(() => {
    const handler = (e: Event) => {
      const action = (e as CustomEvent<{ action: 'manual' | 'import' | 'homely' | 'avatars' }>).detail?.action;
      if (action === 'manual') setAddVoterOpen(true);
      else if (action === 'import') fileInputRef.current?.click();
      else if (action === 'homely' && homelyConnected) handleHomelySync();
      else if (action === 'avatars') handleSyncProfilePictures();
    };
    window.addEventListener('leads:add', handler);
    return () => window.removeEventListener('leads:add', handler);
  }, [homelyConnected]);


  useRealtimeSubscription('messages', [['lead-messages', selectedVoterId ?? '']]);

  // Server-side paginated + filtered query
  const {
    data: voterPages,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ['leads-infinite', user?.id, activeWorkspaceId, debouncedSearch, interestFilter, cityFilter, statusFilter, dealTypeFilter, leadKindFilter, categoryOrFilter, sentimentFilter, channelFilter],
    enabled: !isDemoMode && !!user && !!activeWorkspaceId,
    queryFn: async ({ pageParam = 0, signal }) => {
      if (!activeWorkspaceId) return { rows: [], total: 0, page: pageParam };
      // Only the first page needs the exact total; later pages skip the full count.
      let query = pageParam === 0 ? supabase.from('leads').select('*', { count: 'exact' }) : supabase.from('leads').select('*');
      query = applyRealLeadFilters(query.eq('workspace_owner_id', activeWorkspaceId));

      // Broad multi-field search: match any partial value across name, phone,
      // email, city, address, neighborhood, identity, social handles, tags.
      // Falls back to tsvector when the query is complex.
      if (debouncedSearch.trim()) {
        const raw = debouncedSearch.trim().replace(/[,()"']/g, ' ').replace(/\s+/g, ' ').trim();
        const like = `*${raw}*`;
        const conds = [
          `full_name.ilike.${like}`,
          `email.ilike.${like}`,
          `city.ilike.${like}`,
          `address.ilike.${like}`,
          `neighborhood.ilike.${like}`,
          `identity_number.ilike.${like}`,
          `interest_tag.ilike.${like}`,
          `status.ilike.${like}`,
          `lead_stage.ilike.${like}`,
          `notes.ilike.${like}`,
          `agency_name.ilike.${like}`,
          `operating_area.ilike.${like}`,
          `instagram_handle.ilike.${like}`,
          `telegram_username.ilike.${like}`,
        ];
        // Phone: match with or without the leading zero / country prefix so
        // "053...", "53...", "97253..." all find the same stored number.
        const digits = raw.replace(/\D/g, '');
        if (digits.length >= 3) {
          const variants = new Set<string>([digits]);
          variants.add(digits.replace(/^0+/, ''));
          variants.add(digits.replace(/^972/, ''));
          [...variants].filter(Boolean).forEach((d) => conds.push(`phone_number.ilike.*${d}*`));
        }
        // Property details (address / title / city of a linked property).
        try {
          const { data: matchedListings } = await supabase
            .from('listings')
            .select('id')
            .or(`property_title.ilike.${like},address.ilike.${like},city.ilike.${like}`)
            .limit(200);
          const listingIds = (matchedListings ?? []).map((l: any) => l.id);
          if (listingIds.length) {
            const { data: links } = await supabase
              .from('lead_listings')
              .select('lead_id')
              .in('listing_id', listingIds)
              .limit(500);
            const leadIds = Array.from(new Set((links ?? []).map((r: any) => r.lead_id)));
            if (listingIds.length) conds.push(`linked_listing_id.in.(${listingIds.join(',')})`);
            if (leadIds.length) conds.push(`id.in.(${leadIds.join(',')})`);
          }
        } catch {
          /* property matching is best-effort — never blocks contact search */
        }
        query = query.or(conds.join(','));
      }
      if (interestFilter !== 'all') query = query.eq('interest_tag', interestFilter);
      if (cityFilter !== 'all') query = query.eq('city', cityFilter);
      if (statusFilter === 'untreated') query = query.or('lead_stage.is.null,lead_stage.in.(new,new_lead)');
      else if (statusFilter !== 'all') query = query.eq('status', statusFilter);
      if (dealTypeFilter !== 'all') query = query.eq('deal_type', dealTypeFilter);
      if (categoryOrFilter) query = query.or(categoryOrFilter);
      if (sentimentFilter !== 'all') query = query.eq('sentiment', sentimentFilter);
      if (channelFilter !== 'all') query = query.eq('preferences->>arrival_channel', channelFilter);

      const from = pageParam * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      const { data, count, error } = await query
        .order('created_at', { ascending: false })
        .range(from, to).abortSignal(signal);
      if (error) throw error;
      const rows = data ?? [];
      const total = pageParam === 0 ? (count ?? 0) : from + rows.length + (rows.length === PAGE_SIZE ? 1 : 0);
      return { rows, total, page: pageParam };
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage) => {
      const nextPage = lastPage.page + 1;
      return nextPage * PAGE_SIZE < lastPage.total ? nextPage : undefined;
    },
    staleTime: 0,
    gcTime: 10 * 60 * 1000,
    refetchOnMount: 'always',
    refetchInterval: 20_000,
  });

  const dbVoters = useMemo(
    () => (voterPages?.pages.flatMap(p => p.rows) ?? []).filter((v) => !isBlankPlaceholderLead(v)),
    [voterPages],
  );
  const demoVoters = useMemo(() => getDemoCandidateVoters(demoCandidateId), [demoCandidateId]);
  const demoMessages = useMemo(() => getDemoCandidateMessages(demoCandidateId), [demoCandidateId]);
  const leads = useMemo(() => {
    if (!isDemoMode) return dbVoters;
    const demoIds = new Set(demoVoters.map((v) => v.id));
    return [...demoVoters, ...dbVoters.filter((v) => !demoIds.has(v.id))] as typeof dbVoters;
  }, [isDemoMode, dbVoters, demoVoters]);
  const totalCount = isDemoMode ? Math.max(1_000_000, leads.length) : (voterPages?.pages[0]?.total ?? 0);

  // Hydrate WhatsApp avatars for the rows actually on screen. Each lead is
  // attempted once per session so scrolling never re-hammers the edge function.
  const avatarTried = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (isDemoMode) return;
    const missing = leads
      .filter((l: any) => !l.profile_picture_url && l.phone_number && !avatarTried.current.has(l.id))
      .map((l: any) => l.id as string)
      .slice(0, 50);
    if (!missing.length) return;
    // Marked as tried only when the request really goes out: the list refetches often (every 20 seconds and right
    // after mount), and marking before the delay let a refetch cancel the timer and skip these rows for the session.
    const t = window.setTimeout(() => {
      missing.forEach((id) => avatarTried.current.add(id));
      supabase.functions
        .invoke('fetch-wa-avatars', { body: { lead_ids: missing, owner_id: activeWorkspaceId } })
        .then(() => queryClient.invalidateQueries({ queryKey: ['leads-infinite'] }))
        .catch(() => {});
    }, 400);
    return () => window.clearTimeout(t);
  }, [leads, isDemoMode, queryClient, activeWorkspaceId]);
  // A row still without a photo borrows the one saved for the same phone (last 9 digits) on another card of this
  // office or on a TORAFF user, like the notifications do: a buyer who is also a seller shows the same face everywhere.
  const photoGapPhones = useMemo(() => [...new Set(leads.filter((l: any) => !l.profile_picture_url).map((l: any) => phoneLast9(effectiveWhatsApp(l))).filter(Boolean))].slice(0, 60), [leads]);
  const { data: photoByPhone = {} } = useQuery({
    queryKey: ['lead-photo-by-phone', activeWorkspaceId, photoGapPhones.join(',')],
    enabled: !isDemoMode && !!activeWorkspaceId && photoGapPhones.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const filter = (column: string) => photoGapPhones.map(d => `${column}.ilike.${phoneLast9Pattern(d)}`).join(',');
      const [cards, users] = await Promise.all([
        supabase.from('leads').select('phone_number, profile_picture_url').eq('workspace_owner_id', activeWorkspaceId!).not('profile_picture_url', 'is', null).or(filter('phone_number')).limit(200),
        supabase.from('profiles').select('phone, avatar_url').not('avatar_url', 'is', null).or(filter('phone')).limit(100),
      ]);
      const out: Record<string, string> = {};
      for (const row of (cards.data ?? []) as { phone_number: string | null; profile_picture_url: string | null }[]) { const k = phoneLast9(row.phone_number); if (k && row.profile_picture_url && !out[k]) out[k] = row.profile_picture_url; }
      for (const row of (users.data ?? []) as { phone: string | null; avatar_url: string | null }[]) { const k = phoneLast9(row.phone); if (k && row.avatar_url && !out[k]) out[k] = row.avatar_url; }
      return out;
    },
  });
  const rowPhoto = (lead: any): string | null => lead.profile_picture_url || photoByPhone[phoneLast9(effectiveWhatsApp(lead))] || null;



  // Discover extra columns dynamically from imported preferences.extra_fields.
  // Keep keys that don't duplicate an already-shown native column, ordered by frequency.
  const SKIP_EXTRA_KEYS = new Set([
    'שם', 'שם מלא', 'full name', 'fullname', 'name',
    'טלפון', 'טלפון1', 'טלפון 1', 'phone', 'mobile', 'נייד', 'סלולרי',
    'עיר', 'city',
  ].map((s) => s.toLowerCase().trim()));
  const extraColumns = useMemo<string[]>(() => {
    const counts: Record<string, number> = {};
    for (const lead of leads) {
      const ex = (lead as any).preferences?.extra_fields;
      if (!ex || typeof ex !== 'object') continue;
      for (const k of Object.keys(ex)) {
        if (SKIP_EXTRA_KEYS.has(k.toLowerCase().trim())) continue;
        counts[k] = (counts[k] ?? 0) + 1;
      }
    }
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([k]) => k);
  }, [leads]);
  // Avatar/selection, name, phone, city, type and stage are always stable columns.
  const baseColCount = lockedKind ? 7 : 6;

  // Owner-only Homely columns. Only injected when the agent has filtered the
  // table to sellers or landlords (property owners). Each column is rendered
  // from the linked `listings` row referenced by `leads.linked_listing_id`.
  const isOwnerView = leadKinds.length > 0 && leadKinds.every((k) => k === 'seller' || k === 'landlord');
  // Owner view: keep ONLY contact-profile related columns. Property structural
  // columns (rooms/price/floor/elevator/city/street/area/house_no) live in the
  // Properties table — never duplicate them in the contacts dashboard.
  const HOMELY_OWNER_COLUMNS: { key: string; label: string; render: (l: any) => string }[] = [
    { key: 'agent',   label: 'סוכן',   render: (l) => l.__listing?.source_metadata?.agent ?? '-' },
    { key: 'updated', label: 'עדכון',  render: (l) => l.__listing?.updated_at ? format(new Date(l.__listing.updated_at), 'dd/MM/yy') : '-' },
  ];

  // Hydrate the visible owner leads with their linked listing rows in ONE query.
  const ownerLinkedIds = useMemo(() => {
    if (!isOwnerView) return [] as string[];
    const ids = new Set<string>();
    for (const l of leads as any[]) if (l?.linked_listing_id) ids.add(l.linked_listing_id);
    return Array.from(ids);
  }, [isOwnerView, leads]);
  const { data: ownerListings } = useQuery({
    queryKey: ['owner-listings-bulk', user?.id, activeWorkspaceId, ownerLinkedIds.sort().join(',')],
    enabled: ownerLinkedIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('listings').select('*').in('id', ownerLinkedIds);
      if (error) throw error;
      const map: Record<string, any> = {};
      for (const row of data ?? []) map[row.id] = row;
      return map;
    },
    staleTime: 30_000,
  });
  const listingsById: Record<string, any> = ownerListings ?? {};

  const totalColCount = baseColCount + extraColumns.length + (isOwnerView ? HOMELY_OWNER_COLUMNS.length : 0) + 1 + (selectMode ? 1 : 0);

  // Lightweight query for filter options (distinct values)
  const { data: filterOptions } = useQuery({
    queryKey: ['lead-filter-options', user?.id, activeWorkspaceId, lockedKind ?? 'all'],
    enabled: !isDemoMode && !!user && !!activeWorkspaceId,
    queryFn: async () => {
      let optionsQuery = applyRealLeadFilters(supabase.from('leads').select('city, interest_tag, status, sentiment, preferences').eq('workspace_owner_id', activeWorkspaceId ?? ''));
      if (lockedKind) optionsQuery = isDemoMode ? (optionsQuery as any).eq('lead_category', lockedKind) : (optionsQuery as any).or(leadCategoryOrFilter([lockedKind], [lockedKind], true));
      const { data } = await optionsQuery;
      const cities = [...new Set((data ?? []).map(v => v.city).filter(Boolean))];
      const interests = [...new Set((data ?? []).map(v => v.interest_tag).filter(Boolean))];
      const statuses = [...new Set((data ?? []).map(v => v.status).filter(Boolean))];
      const sentiments = [...new Set((data ?? []).map(v => v.sentiment).filter(Boolean))];
      const channels = [...new Set((data ?? []).map(v => (v.preferences as any)?.arrival_channel).filter(Boolean))] as string[];
      return { cities, interests, statuses, sentiments, channels };
    },
    staleTime: 10 * 60 * 1000,
  });

  // Unfiltered total - reflects ALL real leads in the user's account
  // Per-category totals for the pills (RLS scopes to the active workspace).
  const { data: categoryCounts = {} as Partial<Record<LeadKind, number>> } = useQuery({
    queryKey: ['lead-category-counts', user?.id, activeWorkspaceId, leadKindOptions.map((o) => o.v).join(',')],
    enabled: !isDemoMode && !!user && !!activeWorkspaceId && leadKindOptions.length > 0,
    queryFn: async () => {
      const entries = await Promise.all(leadKindOptions.map(async (o) => {
        const { count, error } = await applyRealLeadFilters((supabase.from('leads') as any).select('id', { count: 'exact', head: true })
          .eq('workspace_owner_id', activeWorkspaceId)
          .eq('lead_category', o.v));
        if (error) throw error;
        return [o.v, count ?? 0] as const;
      }));
      return Object.fromEntries(entries) as Partial<Record<LeadKind, number>>;
    },
    staleTime: 0,
    refetchInterval: 20_000,
  });
  const { data: realTotalCount = 0, isFetched: realTotalFetched } = useQuery({
    queryKey: ['leads-total', user?.id, activeWorkspaceId, lockedKind ?? 'all'],
    enabled: !isDemoMode && !!user && !!activeWorkspaceId,
    queryFn: async () => {
      let totalQuery = applyRealLeadFilters(supabase
        .from('leads')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_owner_id', activeWorkspaceId ?? ''));
      if (lockedKind) totalQuery = isDemoMode ? (totalQuery as any).eq('lead_category', lockedKind) : (totalQuery as any).or(leadCategoryOrFilter([lockedKind], [lockedKind], true));
      const { count, error } = await totalQuery;
      if (error) throw error;
      return count ?? 0;
    },
    staleTime: 0,
    refetchInterval: 20_000,
  });
  const uniqueCities = isDemoMode
    ? [...new Set([...demoVoters.map((v) => v.city).filter(Boolean), ...(filterOptions?.cities ?? [])])]
    : filterOptions?.cities ?? [];
  const uniqueInterests = isDemoMode
    ? [...new Set([...demoInterestOptions, ...(filterOptions?.interests ?? [])])]
    : filterOptions?.interests ?? [];
  const uniqueStatuses = isDemoMode
    ? [...new Set([...demoVoters.map((v) => v.status).filter(Boolean), ...(filterOptions?.statuses ?? [])])]
    : filterOptions?.statuses ?? [];

  const { data: voterMessages } = useQuery({
    queryKey: ['lead-messages', selectedVoterId, user?.id, activeWorkspaceId],
    enabled: !!selectedVoterId && !!activeWorkspaceId && !isDemoMode,
    queryFn: async () => {
      const { data } = await supabase.from('messages').select('*').eq('lead_id', selectedVoterId!).order('created_at', { ascending: true });
      return data ?? [];
    },
    staleTime: 2 * 60 * 1000,
  });

  const { data: voterChatHistory } = useQuery({
    queryKey: ['lead-chat-history', selectedVoterId, user?.id, activeWorkspaceId],
    enabled: !!selectedVoterId && !!activeWorkspaceId && !isDemoMode,
    queryFn: async () => {
      const { data } = await supabase.from('chat_history').select('*').eq('lead_id', selectedVoterId!).order('created_at', { ascending: true });
      return data ?? [];
    },
    staleTime: 2 * 60 * 1000,
  });


  // A contact opened straight from a URL (for example a Facebook chat card) is
  // often NOT inside the paginated/filtered table, which used to render a blank
  // sheet. Fetch that single row on demand so the card always populates.
  const listedVoter = leads?.find((v) => v.id === selectedVoterId);
  const { data: fetchedVoter, isLoading: fetchingSelectedVoter } = useQuery({
    queryKey: ['lead-single', selectedVoterId, user?.id, activeWorkspaceId],
    enabled: !!selectedVoterId && !!activeWorkspaceId && !listedVoter && !isDemoMode && !selectedVoterId.startsWith('demo-lead-'),
    queryFn: async () => {
      if (!selectedVoterId || !activeWorkspaceId) return null;
      const { data, error } = await supabase.from('leads').select('*').eq('id', selectedVoterId).eq('workspace_owner_id', activeWorkspaceId).maybeSingle();
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
  });
  const selectedVoter = (listedVoter ?? fetchedVoter ?? undefined) as any;
  const [cardTaskType, setCardTaskType] = useState<string | null>(null);
  const [cardSignatureTitle, setCardSignatureTitle] = useState<string | null>(null);
  const [cardPanel, setCardPanel] = useState<'rita' | 'task' | 'signature' | 'matching' | 'clientMatching' | 'whatsappScan' | 'whatsapp' | null>(null);
  // A chat menu can open the card straight on one of its panels (for example a new task).
  const openPanelFromRoute = (routeLocation.state as { openCardPanel?: string } | null)?.openCardPanel;
  // A card's bell in the list opens the client card straight on the task panel.
  const pendingCardPanel = useRef<'task' | null>(null);
  useEffect(() => { const pending = pendingCardPanel.current; pendingCardPanel.current = null; setCardPanel(selectedVoter?.id && (pending || openPanelFromRoute === 'task') ? 'task' : null); }, [selectedVoter?.id, openPanelFromRoute]);
  const { data: clientTasks } = useClientTasks(selectedVoter?.id);
  const { data: clientSignatures } = useClientSignatures(selectedVoter?.id);
  const { data: clientUnread = 0 } = useClientUnreadCount(selectedVoter?.id);
  useEffect(() => { if (cardPanel !== 'whatsapp') void queryClient.invalidateQueries({ queryKey: ['client-unread-count'] }); }, [cardPanel, queryClient]);
  const saveCardTask = async (values: TaskFormValues) => {
    const text = values.text.trim();
    const { error } = await (supabase as any).from('scheduled_items').insert({
      user_id: user!.id, title: text.slice(0, 120), content: text, item_type: 'task', channel: 'internal', status: 'pending',
      scheduled_for: new Date(values.when).toISOString(),
      metadata: { lead_id: values.lead?.id ?? null, lead_name: values.lead?.full_name ?? null, priority: values.priority, action_type: values.actionType ?? 'follow_up', whatsapp_reminder_recipient: values.whatsappRecipient ?? 'none', calendar_sync: values.calendarSync !== false, source: 'client_card' },
    });
    if (error) throw error;
    toast.success('המשימה נשמרה');
    queryClient.invalidateQueries({ queryKey: ['command-center-tasks'] });
    queryClient.invalidateQueries({ queryKey: ['smart-timeline'] });
    queryClient.invalidateQueries({ queryKey: ['client-tasks', values.lead?.id] });
  };
  // Auto-import the WhatsApp profile photo (Green API helper) once per lead+phone
  // whenever a card with a phone but no photo is opened or its phone changes.
  const autoAvatarTried = useRef(new Set<string>());
  const autoAvatarKey = selectedVoter?.id && effectiveWhatsApp(selectedVoter) && !selectedVoter.profile_picture_url
    ? `${selectedVoter.id}:${effectiveWhatsApp(selectedVoter)}` : null;
  useEffect(() => {
    if (!autoAvatarKey || !activeWorkspaceId || autoAvatarTried.current.has(autoAvatarKey)) return;
    autoAvatarTried.current.add(autoAvatarKey);
    const leadId = autoAvatarKey.split(':')[0];
    void supabase.functions
      .invoke('fetch-wa-avatars', { body: { lead_ids: [leadId], owner_id: activeWorkspaceId, force: true } })
      .then(({ data }) => { if (((data as any)?.updated ?? 0) > 0) void queryClient.invalidateQueries({ queryKey: ['leads-infinite'] }); })
      .catch(() => {});
  }, [autoAvatarKey, activeWorkspaceId, queryClient]);
  const activeVoterMessages = (isDemoMode && selectedVoterId?.startsWith('demo-lead-')
    ? demoMessages.filter((m) => m.lead_id === selectedVoterId)
    : voterMessages) as any[];
  const activeVoterChatHistory = isDemoMode && selectedVoterId?.startsWith('demo-lead-')
    ? demoMessages.filter((m) => m.lead_id === selectedVoterId)
    : voterChatHistory;

  const filtered = useMemo(() => {
    if (!leads) return leads;
    if (profileFilter === 'all') return leads;
    return leads.filter((v) => {
      const stage = String((v as any).lead_stage || v.status || '');
      const score = computeLeadTemp(v);
      const badge = ['closed','supporter','voted'].includes(stage) ? 'נסגר' : stage === 'negotiation' ? 'במשא ומתן' : stage === 'touring' ? 'בסיור נכסים' : score >= 60 ? 'ליד מוסמך' : score >= 30 ? 'בטיפול' : 'ליד קר';
      return badge === profileFilter;
    });
  }, [leads, profileFilter]);
  const listEmpty = !isLoading && filtered?.length === 0;
  // Nothing to search in the list on screen (the account, or only this tab or type, with no filter set): the magnifier hides.
  const noListFilter = !search && interestFilter === 'all' && cityFilter === 'all' && statusFilter === 'all' && profileFilter === 'all';
  const nothingToSearch = (!isDemoMode && realTotalFetched && realTotalCount === 0) || (listEmpty && noListFilter);
  // Nothing to search yet: the hero magnifier (emptyKey "leads") is hidden.
  useReportHeroSearchEmpty('leads', realTotalFetched || isDemoMode ? nothingToSearch : undefined);
  useEffect(() => {
    nothingToSearchRef.current = nothingToSearch;
    if (nothingToSearch) setSearchOpen(false);
    window.dispatchEvent(new CustomEvent('leads:search-state', { detail: { open: nothingToSearch ? false : searchOpen, available: !nothingToSearch } }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nothingToSearch]);
  const { data: timelineCounts } = useLeadTimelineCounts(lockedKind ? (filtered ?? []).map((l: any) => l.id) : []);

  const getScoreColor = (score: number | null) => {
    if (!score || score < 30) return 'bg-red-500/10 text-red-600';
    if (score < 60) return 'bg-amber-500/10 text-amber-600';
    return 'bg-emerald-500/10 text-emerald-600';
  };

  const getLoyalty = (status: string | null) => loyaltyConfig[status || 'lead'] || loyaltyConfig.lead;

  const getSentimentForVoter = (score: number | null) => {
    const s = score ?? 0;
    if (s >= 60) return { key: 'positive' as const, emoji: '😊', label: 'חיובי', color: 'text-emerald-600', cssColor: 'hsl(var(--success))' };
    if (s >= 30) return { key: 'neutral' as const, emoji: '😐', label: 'ניטרלי', color: 'text-orange-500', cssColor: 'hsl(25 95% 53%)' };
    return { key: 'negative' as const, emoji: '😟', label: 'שלילי', color: 'text-red-600', cssColor: 'hsl(var(--destructive))' };
  };

  // Derive a 0-100 lead-temperature score from every signal we already have on
  // the row: AI-computed engagement_score (primary), recent message activity,
  // and the broker's office notes (homely_notes / preferences.summary) — the
  // ingested "הערות משרד" feed gives us strong intent signals that the DB
  // score may not yet reflect.
  function computeLeadTemp(lead: any): number {
    const base = Number(lead?.engagement_score ?? 0);
    let bonus = 0;
    const prefs = (lead?.preferences ?? {}) as Record<string, any>;
    const raw = (prefs.homely_raw ?? {}) as Record<string, any>;
    const notes = String(prefs.homely_notes ?? prefs.summary ?? lead?.notes ?? raw.comments1 ?? '');
    if (notes.length > 0) bonus += Math.min(20, Math.ceil(notes.length / 40));
    if (/בלעדי|חתימה|מ"מ|משא ומתן|negotiation|סגור|חתום/i.test(notes)) bonus += 25;
    if (/לא רלוונטי|לא מעוניין|לא עובד/i.test(notes)) bonus -= 30;
    // Homely / KB intent signals (budget, search criteria, assigned broker)
    if (prefs.budget_max || prefs.desired_city || prefs.rooms || prefs.budget_range) bonus += 10;
    if (Number(raw.priceshekel) > 0 || Number(raw.priceshekel_max) > 0) bonus += 12;
    if (raw.room || raw.objectresidence || raw.shcuna1) bonus += 6;
    if (raw.agent && String(raw.agent).trim()) bonus += 8;       // assigned office manager
    if (lead?.last_contact_at) {
      const ageDays = (Date.now() - new Date(lead.last_contact_at).getTime()) / 86_400_000;
      if (ageDays < 3) bonus += 15; else if (ageDays > 30) bonus -= 10;
    }
    const lastDate = raw.lastdate ? new Date(raw.lastdate).getTime() : null;
    if (lastDate) {
      const ageDays = (Date.now() - lastDate) / 86_400_000;
      if (ageDays < 30) bonus += 10; else if (ageDays > 365) bonus -= 8;
    }
    // Minimum floor for Homely-imported leads with any real signal so we never default to ❄️.
    const hasHomelySignal = !!(prefs.source === 'homely' && (notes || raw.priceshekel || raw.agent || raw.room));
    const score = Math.max(leadProgressFloor(lead), Math.max(0, Math.min(100, base + bonus)));
    return hasHomelySignal ? Math.max(score, 35) : score;
  };

  // Real-estate temperature tiers driven by the dynamic score.
  // 0-29 = קר ❄️, 30-59 = פושר 🌤️, 60-79 = חם 🔥, 80-100 = רותח 🌋
  const getPoliticalProfile = (status: string | null, engagement: number | null, lead?: any) => {
    const score = lead ? computeLeadTemp(lead) : Math.max(0, Math.min(100, Number(engagement ?? 0)));
    const sent = getSentimentForVoter(score);

    // Pipeline overrides (closed/negotiation always win over temperature).
    if (status === 'closed' || status === 'supporter' || status === 'voted') {
      return { ...sent, score, badge: 'נסגר', emoji: '🤝', badgeClass: 'bg-emerald-600 text-white border-emerald-700' };
    }
    if (lead?.lead_stage === 'touring' || status === 'touring') return { ...sent, score, badge: 'בסיור נכסים', emoji: '🔥', badgeClass: 'bg-orange-500 text-white border-orange-600' };
    if (status === 'negotiation') {
      return { ...sent, score, badge: 'במשא ומתן', emoji: '✍️', badgeClass: 'bg-amber-500 text-white border-amber-600' };
    }

    if (score >= 80) return { ...sent, score, badge: 'ליד רותח', emoji: '🌋', badgeClass: 'bg-red-600 text-white border-red-700' };
    if (score >= 60) return { ...sent, score, badge: 'ליד חם',   emoji: '🔥', badgeClass: 'bg-orange-500 text-white border-orange-600' };
    if (score >= 30) return { ...sent, score, badge: 'ליד פושר', emoji: '🌤️', badgeClass: 'bg-amber-400 text-amber-950 border-amber-500' };
    return { ...sent, score, badge: 'ליד קר', emoji: '❄️', badgeClass: 'bg-slate-500 text-white border-slate-600' };
  };


  const getSentimentFromMessages = (messages: typeof voterMessages) => {
    if (!messages || messages.length === 0) return { key: 'neutral' as const, emoji: '😐', label: 'ניטרלי', color: 'text-amber-500' };
    const recent = messages.slice(-5);
    const positiveWords = ['תודה', 'מעולה', 'אהבתי', 'תומך', 'בעד'];
    const negativeWords = ['נגד', 'גרוע', 'מאכזב', 'בושה'];
    let score = 0;
    recent.forEach(m => {
      const c = m.content?.toLowerCase() || '';
      positiveWords.forEach(w => { if (c.includes(w)) score++; });
      negativeWords.forEach(w => { if (c.includes(w)) score--; });
    });
    if (score > 0) return { key: 'positive' as const, emoji: '😊', label: 'חיובי', color: 'text-emerald-500' };
    if (score < 0) return { key: 'negative' as const, emoji: '😠', label: 'שלילי', color: 'text-red-500' };
    return { key: 'neutral' as const, emoji: '😐', label: 'ניטרלי', color: 'text-amber-500' };
  };

  // Batch selection
  const allFilteredSelected = filtered && filtered.length > 0 && filtered.every(v => selectedIds.has(v.id));
  const toggleAll = () => {
    if (allFilteredSelected) setSelectedIds(new Set());
    else setSelectedIds(new Set(filtered?.map(v => v.id) ?? []));
  };
  const toggleOne = (id: string) => {
    const next = new Set(selectedIds);
    next.has(id) ? next.delete(id) : next.add(id);
    setSelectedIds(next);
  };

  // Selection starts with a long press on a row (no select-all button by default): the row is picked and a checkbox
  // column opens with one box above it for everyone. Clearing every row leaves selection.
  const pressTimer = useRef<number | null>(null);
  const pressStart = useRef<{ x: number; y: number } | null>(null);
  const pressFired = useRef(false);
  const cancelPress = () => { if (pressTimer.current) window.clearTimeout(pressTimer.current); pressTimer.current = null; pressStart.current = null; };
  const rowPressHandlers = (id: string) => ({
    onPointerDown: (event: React.PointerEvent) => {
      if (event.button !== 0) return;
      cancelPress();
      pressFired.current = false;
      pressStart.current = { x: event.clientX, y: event.clientY };
      pressTimer.current = window.setTimeout(() => {
        pressFired.current = true;
        pressTimer.current = null;
        if (!selectMode) { setSelectMode(true); setSelectedIds(new Set([id])); }
        else toggleOne(id);
        try { navigator.vibrate?.(15); } catch { /* not every device vibrates */ }
      }, 480);
    },
    onPointerMove: (event: React.PointerEvent) => { const start = pressStart.current; if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) cancelPress(); },
    onPointerUp: cancelPress,
    onPointerCancel: cancelPress,
    onPointerLeave: cancelPress,
    onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
  });
  /** True once, for the click that ends a long press, so it does not also open the card. */
  const consumePressClick = () => { const fired = pressFired.current; pressFired.current = false; return fired; };
  const exitSelectMode = () => { setSelectMode(false); setSelectedIds(new Set()); };
  useEffect(() => { if (selectMode && selectedIds.size === 0) setSelectMode(false); }, [selectMode, selectedIds.size]);

  const [bulkRitaBusy, setBulkRitaBusy] = useState(false);
  const { settings: ritaWsSettings } = usePlatformSettings();
  // Explicit per-card autopilot for every selected card; it overrides the workspace mode for those cards only.
  const handleBulkRitaAutopilot = async () => {
    const ids = [...selectedIds];
    if (!ids.length) return;
    setBulkRitaBusy(true);
    try {
      for (let i = 0; i < ids.length; i += 200) {
        const { error } = await supabase.from('leads').update(leadModePatch('autopilot') as any).in('id', ids.slice(i, i + 200));
        if (error) throw error;
      }
      toast.success(`ריטה הופעלה בטייס אוטומטי עבור ${ids.length} כרטיסים`);
      queryClient.invalidateQueries({ queryKey: ['leads-infinite'] });
    } catch { toast.error('ההפעלה נכשלה'); } finally { setBulkRitaBusy(false); }
  };
  const setCardRitaMode = async (id: string, mode: RitaMode) => {
    const { error } = await supabase.from('leads').update(leadModePatch(mode) as any).eq('id', id);
    if (error) { toast.error('שמירת מצב ריטה נכשלה'); return; }
    queryClient.invalidateQueries({ queryKey: ['leads-infinite'] }); queryClient.invalidateQueries({ queryKey: ['lead-single'] });
    toast.success(`מצב טיפול אוטומטי ללקוח זה: ${RITA_MODE_LABEL[mode]}`);
  };
  const handleExportExcel = async (mode: 'selected' | 'filtered') => {
    const source = mode === 'selected'
      ? leads?.filter(v => selectedIds.has(v.id))
      : filtered;
    const rows = source?.map(v => ({
      'שם מלא': v.full_name, 'טלפון': formatPhoneDisplay(v.phone_number), 'עיר': v.city,
      'נושא עניין': v.interest_tag, 'דרגת נאמנות': getLoyalty(v.status).label,
      'שלב איש קשר': getPoliticalProfile(v.status, v.engagement_score).badge,
      'הצביע': v.is_voted ? 'כן' : 'לא', 'ציון מעורבות': v.engagement_score,
    }));
    if (!rows?.length) { toast.error('אין נתונים לייצוא'); return; }
    const progress = toast.loading('מכין קובץ לייצוא…');
    try {
    const XLSX = await import('xlsx');
    const ws = XLSX.utils.json_to_sheet(safeRows(rows));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, typeCopy.plural);
    XLSX.writeFile(wb, `${typeCopy.plural}_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
    toast.success(`${rows.length} ${typeCopy.plural} יוצאו בהצלחה`);
    } catch { toast.error('לא ניתן לייצא את הקובץ כרגע'); }
    finally { toast.dismiss(progress); }
  };


  /**
   * Broker recruitment hub: fire the exact personal first-touch message to every
   * selected agent over WhatsApp. Sent one by one so a single bad number never
   * aborts the batch, and each send is reported back to the user.
   */
  const [sendingFirstOutreach, setSendingFirstOutreach] = useState(false);
  const handleBrokerFirstOutreach = async () => {
    const selected = (leads ?? []).filter((v) => selectedIds.has(v.id));
    if (!selected.length) return;
    setSendingFirstOutreach(true);
    let sent = 0;
    const failed: string[] = [];
    try {
      for (const lead of selected) {
        const phone = String(lead.phone_number ?? '').replace(/\D/g, '');
        const name = (lead.full_name ?? '').trim();
        if (!phone || phone.startsWith('no-phone')) {
          failed.push(name || 'ללא שם');
          continue;
        }
        try {
          // Official Meta template: invitation_to_realestate_brokers ({{1}} = broker full name).
          const sendTemplate = async (body: Record<string, unknown>) => {
            const { data, error } = await supabase.functions.invoke('send-whatsapp', { body });
            const res = data as { success?: boolean; error?: string; details?: unknown } | null;
            if (error || !res || res.success === false) {
              throw new Error(res?.error || error?.message || 'שליחה נכשלה');
            }
          };
          const base = {
            lead_id: lead.id,
            phone_number: phone,
            template_id: BROKER_WA_TEMPLATE_NAME,
            // Hebrew inflects for the recipient: pick the male/female wording.
            message: renderBrokerFirstOutreach(name, resolveLeadGender(lead as any)),
          };
          try {
            await sendTemplate({ ...base, template_variables: { '1': name || 'שלום' } });
          } catch {
            // Cache miss on the template body: build {{1}} explicitly.
            await sendTemplate({
              ...base,
              template_language: 'he',
              template_components: [
                { type: 'body', parameters: [{ type: 'text', text: name || 'שלום' }] },
              ],
            });
          }
          sent += 1;
        } catch {
          failed.push(name || formatPhoneDisplay(phone));
        }
      }
      if (sent) {
        toast.success(`הודעת הפתיחה נשלחה ל-${sent} מתווכים`, {
          description: failed.length ? `לא נשלחו: ${failed.slice(0, 5).join(', ')}` : undefined,
        });
      } else {
        toast.error('לא נשלחה אף הודעה', {
          description: failed.slice(0, 5).join(', ') || undefined,
        });
      }
      queryClient.invalidateQueries({ queryKey: ['leads-infinite'] }); queryClient.invalidateQueries({ queryKey: ['incoming-leads-count'] });
    } finally {
      setSendingFirstOutreach(false);
    }
  };


  const handleBulkInterestTag = async (tag: string) => {
    if (blockDemoAction('bulk-interest-tag')) return;
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    try {
      const { data: count, error } = await supabase.rpc('bulk_update_leads', {
        lead_ids: ids,
        new_interest_tag: tag,
      });
      if (error) throw error;
      queryClient.invalidateQueries({ queryKey: ['leads-infinite'] }); queryClient.invalidateQueries({ queryKey: ['incoming-leads-count'] });
      queryClient.invalidateQueries({ queryKey: ['lead-filter-options'] });
      setSelectedIds(new Set());
      toast.success(`${count ?? ids.length} לידים עודכנו לתגית "${tag}"`);
    } catch (err: any) {
      toast.error('שגיאה בעדכון תגית: ' + (err?.message || ''));
    }
  };

  const requestSearch = useServerFn(requestBuyerSearch);
  const runSearch = useServerFn(startBuyerSearch);
  const selectedLeads = () => (leads ?? []).filter(v => selectedIds.has(v.id));
  const buyerSide = lockedKind === 'buyer' || lockedKind === 'renter';
  // The actions offered for the selected clients, by list: each opens a confirmation first (BulkClientActions).
  const bulkActions: BulkClientAction[] = [
    ...(buyerSide ? [{
      key: 'match', label: 'איתור נכסים לכל הנבחרים', icon: <HousePlusIcon className="h-5 w-5 text-[#16a34a]" strokeWidth={1.8} />, confirmLabel: 'אשר והפעל איתור', limit: 10,
      summary: (n: number) => `ריטה תחפש נכסים מתאימים ביד2 ובמאגר שלך לכל אחד מ${n} הלקוחות לפי הדרישות בכרטיס. התוצאות יופיעו בכרטיס של כל לקוח. לא נשלח דבר ללקוחות.`,
      run: async () => {
        if (!activeWorkspaceId) return;
        const picked = selectedLeads().slice(0, 10);
        for (const lead of picked) {
          const { jobId } = await requestSearch({ data: { leadId: lead.id, workspaceId: activeWorkspaceId, kind: lockedKind === 'renter' ? 'renter' : 'buyer' } });
          void runSearch({ data: { jobId } }).catch(() => {});
        }
        toast.success(`איתור נכסים הופעל עבור ${picked.length} לקוחות`);
        void queryClient.invalidateQueries({ queryKey: ['buyer-search'] });
      },
    }] : []),
    {
      key: 'scan', label: 'סריקת וואטסאפ', icon: <WhatsAppScanIcon className="h-5 w-5 text-[#25D366]" />, confirmLabel: 'אשר והתחל סריקה', limit: 25,
      summary: (n: number) => `ריטה תסרוק את שיחות הוואטסאפ עם ${n} הלקוחות מ7 הימים האחרונים, תסכם כל שיחה ותציע מטלות לאישורך. לא נשלחת אף הודעה.`,
      run: () => navigate(`/whatsapp-scan?range=7&ids=${selectedLeads().slice(0, 25).map(v => v.id).join(',')}`),
    },
    {
      key: 'task', label: 'מטלת מעקב לכולם', icon: <TaskBellIcon className="h-5 w-5 text-[#7c3aed]" strokeWidth={1.8} />, confirmLabel: 'אשר וצור מטלות',
      summary: (n: number) => `תיווצר מטלת מעקב למחר ב10:00 לכל אחד מ${n} הלקוחות, בעמוד המטלות ובכרטיס שלו.`,
      run: async () => {
        if (!user) return;
        const when = new Date(); when.setDate(when.getDate() + 1); when.setHours(10, 0, 0, 0);
        const rows = selectedLeads().map(lead => ({ user_id: user.id, title: `מעקב: ${lead.full_name || 'לקוח'}`.slice(0, 120), content: `מעקב אחרי ${lead.full_name || 'הלקוח'}`, item_type: 'task', channel: 'internal', status: 'pending', scheduled_for: when.toISOString(), metadata: { lead_id: lead.id, lead_name: lead.full_name, priority: 'medium', action_type: 'follow_up' } }));
        const { error } = await (supabase as any).from('scheduled_items').insert(rows);
        if (error) { toast.error('יצירת המטלות נכשלה'); return; }
        toast.success(`נוצרו ${rows.length} מטלות מעקב למחר`);
        void queryClient.invalidateQueries({ queryKey: ['command-center-tasks'] });
      },
    },
    {
      key: 'rita', label: 'ריטה בטייס אוטומטי', icon: <AutomationAvatar mode="auto" size={26}><RitaAvatar className="h-full w-full rounded-none ring-0" /></AutomationAvatar>, confirmLabel: 'אשר והפעל את ריטה',
      summary: (n: number) => `ריטה תענה ותמשיך בעצמה את השיחות עם ${n} הלקוחות, בלי לחכות לאישורך לכל הודעה. אפשר לשנות בכל כרטיס בנפרד.`,
      run: () => handleBulkRitaAutopilot(),
    },
    ...(recruitmentMode ? [{
      key: 'outreach', label: 'הודעת פתיחה למתווכים', icon: <Send className="h-5 w-5 text-primary" />, confirmLabel: 'אשר ושלח',
      summary: (n: number) => `תישלח הודעת פתיחה בוואטסאפ ל${n} המתווכים הנבחרים.`,
      run: () => handleBrokerFirstOutreach(),
    }] : []),
    {
      key: 'excel', label: 'ייצוא לאקסל', icon: <ExcelIcon className="h-5 w-5" />, confirmLabel: 'אשר והורד קובץ',
      summary: (n: number) => `יורד קובץ אקסל עם הפרטים של ${n} הלקוחות.`,
      run: () => handleExportExcel('selected'),
    },
    { key: 'delete', label: 'מחיקת הנבחרים', icon: <Trash2 className="h-5 w-5" />, confirmLabel: `מחיקת ${selectedIds.size === 1 ? 'לקוח אחד' : `${selectedIds.size} לקוחות`}`, danger: true, summary: (n: number) => `${n === 1 ? 'הכרטיס יימחק' : `${n} כרטיסים יימחקו`} לצמיתות, עם ההיסטוריה שלהם.`, run: async () => { if (blockDemoAction('delete-leads')) return; await confirmBatchDelete(); } },
  ];

  const confirmBatchDelete = async () => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    setDeleting(true);
    try {
      const { data, error } = await supabase.rpc('delete_leads_cascade', { _ids: ids });
      if (error) {
        toast.error('שגיאה במחיקה: ' + error.message);
        return;
      }
      const deleted = typeof data === 'number' ? data : Number(data ?? 0);
      if (deleted === 0) {
        toast.error('המחיקה נחסמה - אין הרשאה למחוק את הרשומות שנבחרו');
        return;
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['leads-infinite'] }),
        queryClient.invalidateQueries({ queryKey: ['lead-filter-options'] }),
        queryClient.invalidateQueries({ queryKey: ['leads-total'] }),
      ]);
      setSelectedIds(new Set());
      
      toast.success(`${deleted} לידים נמחקו בהצלחה`);
    } finally {
      setDeleting(false);
    }
  };



  /**
   * "Add Lead" no longer writes a placeholder row. The NewLeadDialog collects
   * name + phone (and pipeline fields) and only then inserts a real lead, so
   * the CRM can never accumulate blank "לקוח חדש" records.
   */

  /** Permanently delete a single lead from the CRM profile sheet. */
  const deleteSingleLead = async (leadId: string) => {
    setDeletingSingle(true);
    try {
      const { data, error } = await supabase.rpc('delete_leads_cascade', { _ids: [leadId] } as any);
      if (error) throw error;
      const deleted = typeof data === 'number' ? data : Number(data ?? 0);
      if (deleted === 0) {
        toast.error('המחיקה נחסמה - אין הרשאה למחוק את הרשומה');
        return;
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['leads-infinite'] }),
        queryClient.invalidateQueries({ queryKey: ['leads-total'] }),
        queryClient.invalidateQueries({ queryKey: ['lead-filter-options'] }),
      ]);
      setSingleDeleteId(null);
      setSelectedVoterId(null);
      if (routeLeadId) navigate(leadCategoryRoute(resolveLeadKind(selectedVoter)));
      toast.success('הליד נמחק לצמיתות');
    } catch (err: any) {
      toast.error('מחיקה נכשלה: ' + (err?.message || 'שגיאה'));
    } finally {
      setDeletingSingle(false);
    }
  };

  const handleAddVoter = async () => {
    if (blockDemoAction('add-lead')) return;
    if (!newVoter.full_name.trim() || !newVoter.phone_number.trim()) {
      toast.error('שם מלא וטלפון הם שדות חובה');
      return;
    }
    const phone = normalizeIsraeliPhone(newVoter.phone_number);
    if (!phone) {
      toast.error('מספר טלפון לא תקין');
      return;
    }
    setAddingVoter(true);
    try {
      const ownerId = await resolveOwnerId();
      const insertData: Record<string, any> = {
        full_name: newVoter.full_name.trim(),
        phone_number: phone,
        city: newVoter.city.trim() || null,
        identity_number: newVoter.identity_number.trim() || null,
        assigned_to: ownerId,
      };
      if (newVoter.instagram_handle.trim()) insertData.instagram_handle = newVoter.instagram_handle.trim();
      if (newVoter.telegram_username.trim()) insertData.telegram_username = newVoter.telegram_username.trim();
      // Instant write: return the full row immediately so the UI reflects it
      // without waiting for background sync / realtime.
      const { data: inserted, error } = await supabase
        .from('leads')
        .insert(insertData as any)
        .select('*')
        .single();
      if (error) throw error;
      // Prime the infinite list cache so the new lead appears instantly.
      try {
        queryClient.setQueriesData({ queryKey: ['leads-infinite'] }, (old: any) => {
          if (!old?.pages?.length) return old;
          const pages = [...old.pages];
          pages[0] = { ...pages[0], data: [inserted, ...(pages[0]?.data ?? [])] };
          return { ...old, pages };
        });
      } catch { /* non-fatal cache prime */ }
      queryClient.invalidateQueries({ queryKey: ['leads-infinite'] }); queryClient.invalidateQueries({ queryKey: ['incoming-leads-count'] });
      queryClient.invalidateQueries({ queryKey: ['lead-filter-options'] });
      queryClient.invalidateQueries({ queryKey: ['leads-total'] });
      toast.success('ליד נוסף בהצלחה');
      // Fire-and-forget Green API avatar fetch so the new row gets a real WA photo.
      supabase.functions
        .invoke('fetch-wa-avatars', { body: { lead_ids: [(inserted as any).id], owner_id: activeWorkspaceId, force: true } })
        .then(() => queryClient.invalidateQueries({ queryKey: ['leads-infinite'] }))
        .catch(() => {});
      setAddVoterOpen(false);
      setNewVoter({ full_name: '', phone_number: '', city: '', identity_number: '', instagram_handle: '', telegram_username: '' });

    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.includes('TRIAL_RECORD_LIMIT')) {
        toast.error('מסלול הניסיון מוגבל ל-100 רשומות. שדרג עכשיו כדי לנהל את כל מאגר הלידים שלך', {
          duration: 8000,
          action: { label: 'שדרג עכשיו', onClick: () => window.location.assign('/wallet') },
        });
      } else {
        toast.error('שגיאה בהוספת ליד: ' + (err?.message || 'שגיאה'));
      }
    } finally {
      setAddingVoter(false);
    }
  };

  const getRadarData = (lead: any) => {
    const defaults = { security: 0, economy: 0, judicial: 0, social: 0, governance: 0 };
    const scores = (lead as any).interest_score_json || defaults;
    return Object.entries({ ...defaults, ...scores }).map(([key, value]) => ({
      subject: radarAxisLabels[key] || key,
      value: typeof value === 'number' ? value : 0,
      fullMark: 100,
    }));
  };

  // Import logic - bilingual header mapping (Hebrew + English), CSV + XLSX + JSON support
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isCsv = /\.csv$/i.test(file.name);
    const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
    const isJson = /\.json$/i.test(file.name) || file.type === 'application/json';
    setImportIsJson(isJson);

    // Hard reset of every trace of a previously uploaded file so we only ever
    // stage the freshly selected one (no stale rows, previews or stats).
    try { delete (window as any).__importRows; } catch { (window as any).__importRows = undefined; }
    (window as any).__importRows = [];
    setImportPreview([]);
    setImportStats(null);
    try {
      Object.keys(localStorage)
        .filter((k) => /^(crm|leads|contacts)[.:_-]?import/i.test(k) || /import(Rows|Preview|Stats|Queue)/i.test(k))
        .forEach((k) => localStorage.removeItem(k));
      Object.keys(sessionStorage)
        .filter((k) => /import/i.test(k))
        .forEach((k) => sessionStorage.removeItem(k));
    } catch {}

    const processRows = (rows: Record<string, any>[]) => {
      try {
        if (rows.length === 0) { toast.error('הקובץ ריק'); return; }


        // Build canonical->actualHeader map from the union of row keys (JSON rows can vary)
        const headers = Array.from(new Set(rows.slice(0, 200).flatMap((r) => Object.keys(r ?? {}))));
        const headerMap = buildHeaderMap(headers);

        const get = (row: Record<string, any>, field: string): string => {
          const key = headerMap[field];
          return key ? String(row[key] ?? '').trim() : '';
        };

        // Detected fields summary (in Hebrew)
        const fieldLabels: Record<string, string> = {
          first_name: 'שם פרטי', last_name: 'שם משפחה', full_name: 'שם',
          phone: 'טלפון', email: 'אימייל', city: 'עיר',
          identity_number: 'ת.ז', interest_tag: 'נושא',
          agency_name: 'משרד', operating_area: 'אזור פעילות', notes: 'הערות',
        };
        const detectedFields = Object.keys(headerMap).map((k) => fieldLabels[k] ?? k);
        const hasPhoneColumn = !!headerMap.phone;

        if (!hasPhoneColumn) {
          toast.error('עמודת טלפון חסרה - לא ניתן לייבא ללא מספר טלפון', { duration: 6000 });
          setImportStats({ total: rows.length, valid: 0, duplicates: 0, invalid: rows.length, healthPct: 0, detectedFields, missingPhone: true });
          setImportPreview([]);
          setImportDialogOpen(true);
          (window as any).__importRows = [];
          return;
        }

        const existingPhones = new Set(leads?.map((v) => v.phone_number) ?? []);
        const seenPhones = new Set<string>();
        const validRows: ImportRow[] = [];
        let duplicates = 0;
        let invalid = 0;

        for (const row of rows) {
          const firstName = get(row, 'first_name');
          const lastName = get(row, 'last_name');
          const fullNameDirect = get(row, 'full_name');
          const name = fullNameDirect || [firstName, lastName].filter(Boolean).join(' ').trim();

          const rawPhone = get(row, 'phone');
          const city = get(row, 'city') || undefined;
          const identityNumber = get(row, 'identity_number') || undefined;
          const interest = get(row, 'interest_tag') || undefined;
          const email = get(row, 'email') || undefined;
          const agencyName = get(row, 'agency_name') || undefined;
          const operatingArea = get(row, 'operating_area') || undefined;
          const notes = get(row, 'notes') || undefined;

          if (!name) { invalid++; continue; }
          const phone = normalizeIsraeliPhone(rawPhone);
          if (!phone) { invalid++; continue; }
          // JSON imports intentionally allow existing contacts through so their
          // phone numbers get updated (upsert) instead of being skipped.
          if (seenPhones.has(phone) || (!isJson && existingPhones.has(phone))) { duplicates++; continue; }
          seenPhones.add(phone);

          // Capture EVERY original column from the source file (mapped + unmapped),
          // skipping empties. Keys are the original headers so the agent recognises them.
          const extra: Record<string, string> = {};
          for (const [origKey, value] of Object.entries(row)) {
            if (value == null) continue;
            const str = String(value).trim();
            if (!str) continue;
            // Skip the phone column — it's already normalized into phone_number
            if (headerMap.phone === origKey) continue;
            extra[origKey] = str;
          }

          validRows.push({
            full_name: name,
            phone_number: phone,
            city,
            interest_tag: interest,
            identity_number: identityNumber,
            email,
            agency_name: agencyName,
            operating_area: operatingArea,
            notes,
            extra: Object.keys(extra).length ? extra : undefined,
          });
        }

        const healthPct = rows.length > 0 ? Math.round((validRows.length / rows.length) * 100) : 0;
        setImportPreview(validRows.slice(0, 50));
        setImportStats({ total: rows.length, valid: validRows.length, duplicates, invalid, healthPct, detectedFields, missingPhone: false });
        setImportDialogOpen(true);
        (window as any).__importRows = validRows;
      } catch (err: any) {
        console.error('Import parse error:', err);
        toast.error('שגיאה בקריאת הקובץ: ' + (err?.message || 'פורמט לא נתמך'));
      }
    };

    if (isPdf) {
      parsePdfToRows(file)
        .then((res) => {
          if (!res.rows.length) { toast.error('לא נמצאו שורות נתונים ב-PDF'); return; }
          processRows(res.rows);
        })
        .catch((err) => {
          console.error('PDF parse error:', err);
          toast.error('שגיאה בקריאת PDF: ' + (err?.message || ''));
        })
        .finally(() => { e.target.value = ''; });
      return;
    }

    if (isJson) {
      const jsonReader = new FileReader();
      jsonReader.onload = (evt) => {
        try {
          const parsed = JSON.parse(String(evt.target?.result ?? ''));
          const pickArray = (val: any): any[] => {
            if (Array.isArray(val)) return val;
            if (val && typeof val === 'object') {
              const preferredKeys = ['contacts', 'leads', 'records', 'data', 'rows', 'items', 'results'];
              for (const k of preferredKeys) if (Array.isArray(val[k])) return val[k];
              for (const v of Object.values(val)) if (Array.isArray(v) && v.some((x) => x && typeof x === 'object')) return v as any[];
              return [val];
            }
            return [];
          };
          // Flatten one level of nested objects so keys like contact.phone are mappable
          const flatten = (obj: any, prefix = ''): Record<string, any> => {
            const out: Record<string, any> = {};
            for (const [k, v] of Object.entries(obj ?? {})) {
              const key = prefix ? `${prefix}.${k}` : k;
              if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(out, flatten(v, key));
              else if (Array.isArray(v)) out[key] = v.filter((x) => typeof x !== 'object').join(', ');
              else out[key] = v;
            }
            return out;
          };
          const rows = pickArray(parsed)
            .filter((r) => r && typeof r === 'object')
            .map((r) => flatten(r));
          if (!rows.length) { toast.error('לא נמצאו רשומות בקובץ ה-JSON'); return; }
          processRows(rows);
        } catch (err: any) {
          console.error('JSON parse error:', err);
          toast.error('שגיאה בקריאת JSON: ' + (err?.message || 'מבנה לא תקין'));
        }
      };
      jsonReader.readAsText(file, 'UTF-8');
      e.target.value = '';
      return;
    }


    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const XLSX = await import('xlsx');
        let workbook: WorkBook;
        if (isCsv) {
          let text = evt.target?.result as string;
          if (text && text.charCodeAt(0) === 0xfeff) text = text.slice(1);
          workbook = XLSX.read(text, { type: 'string', raw: false });
        } else {
          const data = new Uint8Array(evt.target?.result as ArrayBuffer);
          workbook = XLSX.read(data, { type: 'array' });
        }
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows: Record<string, any>[] = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });
        processRows(rows);
      } catch (err: any) {
        console.error('Import parse error:', err);
        toast.error('שגיאה בקריאת הקובץ: ' + (err?.message || 'פורמט לא נתמך'));
      }
    };
    if (isCsv) reader.readAsText(file, 'UTF-8');
    else reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const handleImportConfirm = async () => {
    if (blockDemoAction('import-leads')) return;
    const rows: ImportRow[] = (window as any).__importRows;
    if (!rows || rows.length === 0) {
      toast.error('אין שורות תקינות לייבוא');
      return;
    }
    setImporting(true);
    setImportProgress(0);
    let totalInserted = 0;
    const ownerId = activeWorkspaceId || user?.id;
    if (!ownerId) { setImporting(false); toast.error('יש להתחבר לפני ייבוא'); return; }

    // ---- JSON mode: match existing contacts and update their phone numbers ----
    if (importIsJson) {
      try {
        const norm = (s?: string | null) => (s ?? '').toString().trim().toLowerCase().replace(/\s+/g, ' ');
        const { data: existing, error: exErr } = await supabase
          .from('leads')
          .select('id, full_name, email, phone_number, identity_number')
          .eq('workspace_owner_id', ownerId);
        if (exErr) throw exErr;

        const byEmail: Record<string, string> = {};
        const byId: Record<string, string> = {};
        const byName: Record<string, string> = {};
        const byPhone: Record<string, string> = {};
        for (const l of existing ?? []) {
          if (l.email) byEmail[norm(l.email)] = l.id;
          if ((l as any).identity_number) byId[norm((l as any).identity_number)] = l.id;
          if (l.full_name) byName[norm(l.full_name)] = l.id;
          if (l.phone_number) byPhone[String(l.phone_number)] = l.id;
        }

        const dealType = importLeadKind === 'renter' || importLeadKind === 'landlord' ? 'rent' : 'sale';
        const toInsert: any[] = [];
        let updated = 0;
        let processed = 0;

        for (const r of rows) {
          const matchId =
            (r.email ? byEmail[norm(r.email)] : undefined) ||
            (r.identity_number ? byId[norm(r.identity_number)] : undefined) ||
            byPhone[r.phone_number] ||
            byName[norm(r.full_name)];

          if (matchId) {
            const patch: any = { phone_number: r.phone_number };
            if (r.email) patch.email = r.email;
            if (r.city) patch.city = r.city;
            if (r.interest_tag) patch.interest_tag = r.interest_tag;
            if (r.identity_number) patch.identity_number = r.identity_number;
            if (r.agency_name) patch.agency_name = r.agency_name;
            if (r.operating_area) patch.operating_area = r.operating_area;
            if (r.notes) patch.notes = r.notes;
            const { error } = await supabase.from('leads').update(patch).eq('id', matchId).eq('workspace_owner_id', ownerId);
            if (error) throw error;
            updated++;
          } else {
            toInsert.push({
              full_name: r.full_name,
              phone_number: r.phone_number,
              email: r.email || null,
              city: r.city || null,
              interest_tag: r.interest_tag || null,
              identity_number: r.identity_number || null,
              agency_name: r.agency_name || null,
              operating_area: r.operating_area || null,
              notes: r.notes || null,
              status: 'uploaded',
              deal_type: dealType,
              assigned_to: ownerId,
              preferences: {
                lead_kind: importLeadKind,
                ...(r.extra && Object.keys(r.extra).length ? { extra_fields: r.extra } : {}),
              },
            });
          }
          processed++;
          setImportProgress(Math.round((processed / rows.length) * 90));
        }

        let inserted = 0;
        for (let i = 0; i < toInsert.length; i += 500) {
          const { data, error } = await importLeadBatch(toInsert.slice(i, i + 500));
          if (error) throw error;
          inserted += data?.length ?? 0;
        }
        setImportProgress(100);

        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['leads-infinite'] }),
          queryClient.invalidateQueries({ queryKey: ['lead-filter-options'] }),
          queryClient.invalidateQueries({ queryKey: ['leads-total'] }),
        ]);

        toast.success(
          `ייבוא JSON הושלם: ${updated.toLocaleString('he-IL')} מספרי טלפון עודכנו, ${inserted.toLocaleString('he-IL')} לידים חדשים נוספו`,
          { duration: 7000 },
        );

        setImportDialogOpen(false);
        setImportPreview([]);
        setImportStats(null);
        setImportIsJson(false);
        delete (window as any).__importRows;
      } catch (err: any) {
        toast.error('שגיאה בייבוא JSON: ' + (err?.message || 'שגיאה לא ידועה'));
      } finally { setImporting(false); }
      return;
    }

    try {

      const batchSize = 500;
      const totalRows = rows.length;
      for (let i = 0; i < rows.length; i += batchSize) {
        const dealType = importLeadKind === 'renter' || importLeadKind === 'landlord' ? 'rent' : 'sale';
        const batch = rows.slice(i, i + batchSize).map((r) => ({
          full_name: r.full_name,
          phone_number: r.phone_number,
          email: r.email || null,
          city: r.city || null,
          interest_tag: r.interest_tag || null,
          identity_number: r.identity_number || null,
          agency_name: r.agency_name || null,
          operating_area: r.operating_area || null,
          notes: r.notes || null,
          status: 'uploaded',
          deal_type: dealType,
          assigned_to: ownerId,
          // Persist the agent-chosen kind AND every original column from the file
          // under preferences.extra_fields so nothing the user uploaded is lost.
          preferences: {
            lead_kind: importLeadKind,
            ...(r.extra && Object.keys(r.extra).length ? { extra_fields: r.extra } : {}),
          },
        }));
        const { data, error } = await importLeadBatch(batch);
        if (error) throw error;
        totalInserted += data?.length ?? 0;
        setImportProgress(Math.round(((i + batch.length) / totalRows) * 100));
      }
      // Only after Supabase confirmed: refresh and toast success
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['leads-infinite'] }),
        queryClient.invalidateQueries({ queryKey: ['lead-filter-options'] }),
        queryClient.invalidateQueries({ queryKey: ['leads-total'] }),
      ]);

      toast.success(`ייבוא הושלם: ${totalInserted.toLocaleString('he-IL')} רשומות נשמרו במאגר`);

      // Background Green API avatar fetch for the freshly imported rows.
      supabase.functions.invoke('fetch-wa-avatars', { body: { limit: Math.min(totalInserted + 50, 2000), owner_id: activeWorkspaceId } }).catch(() => {});

      const n8nResult = await sendToN8n('contacts_synced', { imported_count: totalInserted, phone_numbers: rows.map((r) => r.phone_number) });
      if (n8nResult.ok) toast.success('רשימות התפוצה עודכנו');
      else if (!n8nResult.skipped) toast.warning('הייבוא הצליח אך סנכרון n8n נכשל');

      setImportDialogOpen(false);
      setImportPreview([]);
      setImportStats(null);
      delete (window as any).__importRows;
    } catch (err: any) {
      toast.error('שגיאה בייבוא: ' + (err?.message || 'שגיאה לא ידועה'));
    } finally { setImporting(false); }
  };

  const messageSentiment = getSentimentFromMessages(activeVoterMessages);
  const managedLeadOpen = showFullClientCard(user?.id, activeWorkspaceId, selectedVoter, selectedVoterId);
  const ownerKind = lockedKind === 'seller' || lockedKind === 'landlord' || (allClients && !lockedKind);
  const { data: ownerCounts } = useSidebarCounts();
  const propertiesCount = lockedKind === 'seller' ? ownerCounts?.sellers : lockedKind === 'landlord' ? ownerCounts?.landlords : (ownerCounts ? (ownerCounts.sellers ?? 0) + (ownerCounts.landlords ?? 0) : undefined);
  const peopleCount = lockedKind === 'seller' ? ownerCounts?.sellerClients : lockedKind === 'landlord' ? ownerCounts?.landlordClients : ownerCounts?.clients;
  const peopleLabel = lockedKind === 'seller' ? 'מוכרים' : lockedKind === 'landlord' ? 'משכירים' : 'לקוחות';
  const [ownerSearch, setOwnerSearch] = useSearchParams();
  // Opens on the people, unless they are 0 and there are properties (then on the properties); ?view= always wins.
  const savedOwnerView = ownerSearch.get('view');
  // Clients and properties are fully separate pages: only ?view=properties shows the properties, with no tabs between them.
  const ownerView: 'properties' | 'clients' = savedOwnerView === 'properties' ? 'properties' : 'clients';
  void peopleCount; void propertiesCount;
  const propertiesTabLabel = lockedKind === 'seller' ? 'נכסים למכירה' : lockedKind === 'landlord' ? 'נכסים להשכרה' : 'נכסים';
  // Kept in the URL (no new hook this deep in the component): ?deal=sale|rent.
  const propertyDeal: 'sale' | 'rent' | null = ownerSearch.get('deal') === 'sale' ? 'sale' : ownerSearch.get('deal') === 'rent' ? 'rent' : null;
  const setPropertyDeal = (d: 'sale' | 'rent' | null) => setOwnerSearch(current => { const next = new URLSearchParams(current); if (d) next.set('deal', d); else next.delete('deal'); return next; }, { replace: true });
  const setOwnerView = (v: 'properties' | 'clients') => setOwnerSearch(current => { const next = new URLSearchParams(current); next.set('view', v); return next; }, { replace: true });
  // Once the counts are in, the chosen tab is written to the address, so the hero (search, add) follows the same tab.
  const ownerViewResolved = !ownerKind || savedOwnerView || !ownerCounts ? null : ownerView;
  void ownerViewResolved; void setOwnerView; void peopleLabel; void propertiesTabLabel;
  const clientCardPending = Boolean(selectedVoterId);
  const selectedClientKind = selectedVoter ? String(lockedKind ?? selectedVoter.preferences?.lead_kind ?? (selectedVoter as any).lead_category ?? '') : '';
  // Every type the client holds: the main one first, then the extra ones (a client can be a seller and a buyer together).
  const selectedClientKinds: string[] = selectedVoter ? [...new Set([String(selectedVoter.preferences?.lead_kind ?? (selectedVoter as any).lead_category ?? lockedKind ?? ''), ...(Array.isArray(selectedVoter.preferences?.lead_kinds) ? selectedVoter.preferences.lead_kinds.map(String) : [])].filter(Boolean))] : [];
  const selectedMatchKind = selectedVoter ? (selectedClientKinds.find(k => k === 'buyer' || k === 'renter') as 'buyer' | 'renter' | undefined) ?? resolveBuyerLeadKind(selectedVoter.preferences?.lead_kind,(selectedVoter as any).lead_category,lockedKind) : null;
  const { data: linkedForCount = [] } = useClientLinkedProperties(selectedVoter?.id ?? '');
  const matchedForCount = useBuyerMatchCount(selectedMatchKind ? selectedVoter?.id ?? '' : '');
  const matchToolCount = selectedVoter ? linkedForCount.length + matchedForCount : 0;
  const selectedOwnerSide = selectedClientKinds.some(k => k === 'seller' || k === 'landlord') || ['seller','landlord'].includes(String(lockedKind ?? ''));
  const selectedRitaMode = selectedVoter ? resolveRitaMode((selectedVoter as any).rita_mode, (selectedVoter as any).ai_autopilot, workspaceRitaMode(ritaWsSettings as any)) : 'off';
  const [cardScrolled, setCardScrolled] = useState(false);
  const cardTopRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    // Once the hero leaves the screen (window or the main scroller), the frozen bar also shows the client's name row.
    const node = cardTopRef.current;
    if (!node) return;
    // Watch the element that actually scrolls (main on some phones, the window on others): from the first pixel the
    // hanging photo and name would sit on the toolbar, so the frozen bar takes over the name at once.
    let root: HTMLElement | null = node.parentElement;
    while (root && !/(auto|scroll)/.test(getComputedStyle(root).overflowY)) root = root.parentElement;
    const target: HTMLElement | Window = root ?? window;
    const read = () => {
      const top = root ? root.scrollTop : window.scrollY;
      setCardScrolled(top > 2);
      window.dispatchEvent(new CustomEvent('client-card:scroll', { detail: top }));
    };
    read();
    target.addEventListener('scroll', read, { passive: true });
    return () => target.removeEventListener('scroll', read);
  }, [selectedVoter?.id]);
  useEffect(() => { window.dispatchEvent(new CustomEvent('client-card:scrolled', { detail: cardScrolled })); }, [cardScrolled]);
  // Exactly 10px between the client's name (in the top hero) and the toolbar, whatever the hero's height on this device.
  const [heroGapFix, setHeroGapFix] = useState(0);
  useLayoutEffect(() => {
    if (!managedLeadOpen || cardScrolled) return;
    const align = () => {
      const name = document.querySelector('[data-client-hero-name]')?.getBoundingClientRect();
      const tool = document.querySelector('[role=toolbar][aria-label="פעולות לקוח"] button')?.getBoundingClientRect();
      if (!name || !tool || !name.height) return;
      const delta = name.bottom + 10 - tool.top;
      if (Math.abs(delta) > 0.5) setHeroGapFix(fix => Math.round((fix + delta) * 10) / 10);
    };
    const frame = requestAnimationFrame(align);
    window.addEventListener('resize', align);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', align); };
  });
  const selectedClientFemale = selectedVoter ? resolveLeadGender(selectedVoter as any) === 'female' : false;
  const selectedClientKindLabel = (selectedClientKinds.length ? selectedClientKinds : [selectedClientKind]).map(k => clientKindLabel(k, selectedClientFemale)).join(' · ');
  useEffect(() => {
    const publishHero = () => window.dispatchEvent(new CustomEvent('client-card:hero', {
      detail: managedLeadOpen && selectedVoter ? {
        open: true,
        leadId: selectedVoter.id,
        name: selectedVoter.full_name || 'ללא שם',
        kindLabel: selectedClientKindLabel,
        kind: selectedClientKind,
        kinds: selectedClientKinds,
        female: selectedClientFemale,
        avatarUrl: selectedVoter.profile_picture_url || null,
        phone: (selectedVoter.phone_number || effectiveWhatsApp(selectedVoter) || '').replace(/[^\d+]/g, '') || null,
      } : null,
    }));
    publishHero();
    window.addEventListener('client-card:request-hero', publishHero);
    return () => window.removeEventListener('client-card:request-hero', publishHero);
  }, [managedLeadOpen, selectedVoter?.id, selectedVoter?.full_name, selectedVoter?.profile_picture_url, selectedVoter?.phone_number, selectedClientKindLabel, selectedClientKind, selectedClientKinds.join(','), selectedClientFemale]);
  useEffect(() => () => { window.dispatchEvent(new CustomEvent('client-card:hero', { detail: null })); }, []);
  useEffect(() => {
    const rename = async (event: Event) => {
      const detail = (event as CustomEvent<{ leadId?: string; name?: string }>).detail;
      const name = String(detail?.name ?? '').trim();
      if (!selectedVoter?.id || detail?.leadId !== selectedVoter.id || !name) return;
      const { error } = await supabase.from('leads').update({ full_name: name }).eq('id', selectedVoter.id).eq('workspace_owner_id', selectedVoter.workspace_owner_id);
      if (error) { toast.error('שמירת שם הלקוח נכשלה'); return; }
      window.dispatchEvent(new CustomEvent('client-card:hero', { detail: { open: true, leadId: selectedVoter.id, name, kindLabel: selectedClientKindLabel, kind: selectedClientKind, female: selectedClientFemale, avatarUrl: selectedVoter.profile_picture_url || null, phone: (selectedVoter.phone_number || '').replace(/[^\d+]/g, '') || null } }));
      toast.success('שם הלקוח עודכן');
      void queryClient.invalidateQueries({ queryKey: ['leads-infinite'] });
      void queryClient.invalidateQueries({ queryKey: ['lead-single'] });
    };
    window.addEventListener('client-card:rename', rename);
    return () => { window.removeEventListener('client-card:rename', rename); };
  }, [selectedVoter?.id, selectedVoter?.workspace_owner_id, selectedVoter?.profile_picture_url, selectedClientKindLabel, selectedClientKind, selectedClientFemale, queryClient]);
  useEffect(() => {
    const setKind = async (event: Event) => {
      const detail = (event as CustomEvent<{ leadId?: string; kind?: string }>).detail;
      const kind = String(detail?.kind ?? '');
      if (!selectedVoter?.id || detail?.leadId !== selectedVoter.id || !kind) return;
      // Each choice toggles one type on or off; the client always keeps at least one, and the first stays the main type.
      const kinds = selectedClientKinds.includes(kind) ? selectedClientKinds.filter(k => k !== kind) : [...selectedClientKinds, kind];
      if (!kinds.length) { toast.error('ללקוח חייב להיות לפחות סוג אחד'); return; }
      const { data: current, error: readError } = await supabase.from('leads').select('preferences').eq('id', selectedVoter.id).eq('workspace_owner_id', selectedVoter.workspace_owner_id).single();
      if (readError) { toast.error('עדכון סוג הלקוח נכשל'); return; }
      const { error } = await supabase.from('leads').update({ preferences: { ...((current?.preferences ?? {}) as Record<string, unknown>), lead_kind: kinds[0], lead_kinds: kinds } as any }).eq('id', selectedVoter.id).eq('workspace_owner_id', selectedVoter.workspace_owner_id);
      if (error) { toast.error('עדכון סוג הלקוח נכשל'); return; }
      toast.success(kinds.length > 1 ? `הלקוח מוגדר עכשיו כ${kinds.map(k => clientKindLabel(k, selectedClientFemale)).join(' וגם ')}` : 'סוג הלקוח עודכן');
      void queryClient.invalidateQueries({ queryKey: ['leads-infinite'] });
      void queryClient.invalidateQueries({ queryKey: ['lead-single'] });
      // A client that no longer holds this list's type leaves it: reopen the card in the general view.
      if (lockedKind && !kinds.includes(lockedKind)) navigate(`/lead-crm/${selectedVoter.id}`);
    };
    // The hero's small gray trash in the top left corner asks to delete the open client (with the usual confirmation).
    const askDelete = () => { if (selectedVoter?.id) setSingleDeleteId(selectedVoter.id); };
    window.addEventListener('client-card:set-kind', setKind);
    window.addEventListener('client-card:delete', askDelete);
    return () => { window.removeEventListener('client-card:set-kind', setKind); window.removeEventListener('client-card:delete', askDelete); };
  }, [selectedVoter?.id, selectedVoter?.workspace_owner_id, selectedClientKind, selectedClientKinds.join(','), selectedClientFemale, lockedKind, navigate, queryClient]);
  useEffect(() => {
    if (cardPanel === 'matching' && selectedVoter?.id) {
      window.dispatchEvent(new CustomEvent('client-requirements:review', { detail: selectedVoter.id }));
    }
  }, [cardPanel, selectedVoter?.id]);

  return (
    <div className={managedLeadOpen ? "relative pb-20 pt-[84px]" : lockedKind ? "relative pb-0 pt-0" : "space-y-4 relative pb-20 pt-0"}>
      {/* Header + add menu live in the global PageHero (top bar) */}


      <input type="file" ref={fileInputRef} accept=".csv,.xlsx,.xls,.json,.pdf,application/json,text/csv" className="hidden" onChange={handleFileSelect} />
      {/* Desktop: rotating sentences, the clients / properties tabs and the trial summary share one row that scrolls away with the page. Phone: sentences, then the tabs. */}
      {((!activityOnly && !managedLeadOpen && freemium.isTrial) || (!embeddedLeadId && !selectedVoterId && ownerKind && !managedLeadOpen)) && <div className={`${!embeddedLeadId && !selectedVoterId && ownerKind && !managedLeadOpen ? 'mt-2.5 flex' : 'hidden sm:flex'} mb-2 min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 sm:mt-1 sm:flex-nowrap`}>
        {!embeddedLeadId && !selectedVoterId && ownerKind && !managedLeadOpen && <div className="order-1 flex min-w-0 basis-full sm:order-none sm:basis-auto sm:flex-1"><TypewriterBanner brokersOnly /></div>}
        {!activityOnly && !managedLeadOpen && freemium.isTrial && (
          <div className="order-3 hidden shrink-0 sm:order-none sm:flex items-center gap-3 rounded-md border border-border/60 bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground w-fit ms-auto">
            <span>נותרו <span className="font-semibold text-foreground tabular-nums">{freemium.daysLeft}</span> ימי התנסות</span>
            <span className="text-border">·</span>
            <span><span className="font-semibold text-foreground tabular-nums">{freemium.contactsUsed}</span> / {freemium.contactsCap} {typeCopy.plural}</span>
            <span className="text-border">·</span>
            <span>יתרה <PriceTag value={freemium.walletILS} fractionDigits={2} /></span>
          </div>
        )}
      </div>}

      {/* Sellers and landlords: the same properties page as My Properties (only this deal), with a switch to the clients list. */}
      {/* All clients, properties tab: sale / rent chips under the tabs, like the client type chips. */}
      {!embeddedLeadId && !selectedVoterId && allClients && !lockedKind && ownerView === 'properties' && !managedLeadOpen && <div role="toolbar" aria-label="סינון נכסים" className="scrollbar-none mb-2 flex flex-nowrap justify-center gap-1.5 overflow-x-auto">
        {([['sale', 'למכירה', ownerCounts?.sellers, 'saleProperties'], ['rent', 'להשכרה', ownerCounts?.landlords, 'rentProperties'], ['found', 'שמצאתי', ownerCounts?.foundListings, 'foundProperties']] as const).map(([deal, label, n, entity]) => { const on = propertyDeal === deal; const E = ENTITY_ICONS[entity as EntityIconKey]; return <button key={deal ?? 'all'} type="button" aria-pressed={on} onClick={() => deal === 'found' ? navigate('/properties/found') : setPropertyDeal(on ? null : deal)} className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-foreground hover:bg-muted'}`}><E.icon className={`h-3.5 w-3.5 ${on ? '' : E.color}`} aria-hidden /><span className="tabular-nums">{n ?? 0}</span> {label}</button>; })}
      </div>}
      {/* Add Lead: inside the page, not a popup. A real row is inserted only after the broker fills the form. */}
      {addVoterOpen && <NewLeadDialog inline={!embeddedLeadId && !managedLeadOpen} open onOpenChange={setAddVoterOpen} {...(isClientPageKind(lockedKind) ? { lockedKind } : {})} />}
      {!addVoterOpen && !embeddedLeadId && !selectedVoterId && ownerKind && ownerView === 'properties' && !managedLeadOpen && <Suspense fallback={<p role="status" className="py-8 text-center text-muted-foreground">טוען נכסים…</p>}><OwnerPropertiesPage key={propertyDeal ?? 'all'} lockedDeal={lockedKind === 'seller' ? 'sale' : lockedKind === 'landlord' ? 'rent' : propertyDeal ?? undefined} ownOnly hideBanner /></Suspense>}
      {/* Data Table */}
      {!addVoterOpen && !embeddedLeadId && !managedLeadOpen && !(ownerKind && ownerView === 'properties') && <Card className="rounded-none border-0 bg-transparent shadow-none">
        {(!lockedKind || selectMode || searchOpen || filtersOpen) && <CardHeader className="px-[5px] pb-3 pt-3">
          <div className="flex flex-col gap-3">
            {/* Category filters stay here; search opens from the blue hero. */}
            {!lockedKind && <div className="flex min-w-0 items-center gap-1.5" role="toolbar" aria-label={`סינון ${typeCopy.plural}`}>
              <div className="scrollbar-none flex min-w-0 flex-1 flex-nowrap justify-center gap-1.5 overflow-x-auto">
                {(lockedKind ? [] : leadKindOptions).map((t) => {
                  const on = leadKinds.includes(t.v);
                  return (
                    <button
                      key={t.v}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        if (urlSide) { const params = new URLSearchParams(routeLocation.search); params.delete('side'); const q = params.toString(); navigate({ pathname: routeLocation.pathname, search: q ? `?${q}` : '' }, { replace: true, state: routeLocation.state }); }
                        setLeadKinds((cur) => on ? cur.filter((k) => k !== t.v) : [...cur, t.v]);
                      }}
                      className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors ${
                        on
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-foreground hover:bg-muted'
                      }`}
                    >
                      {(() => { const entity = ({ seller: 'sellers', buyer: 'buyers', landlord: 'landlords', renter: 'renters' } as Record<string, EntityIconKey>)[t.v]; if (!entity) return null; const E = ENTITY_ICONS[entity]; return <E.icon className={`h-3.5 w-3.5 ${on ? '' : E.color}`} aria-hidden />; })()}
                      <span className="tabular-nums">{categoryCounts[t.v] ?? 0}</span> {t.label}
                    </button>
                  );
                })}
              </div>
            </div>}
            {searchOpen && (
              <div id="lead-search-drawer" className={`relative min-w-0 flex-1 origin-top animate-fade-in rounded-lg border border-border/60 bg-background shadow-sm transition-[padding] duration-200 ${searchExpanded ? 'p-3' : 'p-2'}`}>
                <Search className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  autoFocus
                  placeholder={typeCopy.searchPlaceholder}
                  className={`w-full pl-10 pr-10 transition-[height,padding] duration-200 ${searchExpanded ? 'h-11 py-3' : 'h-9'}`}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setSearchFocused(false)}
                />
                <button
                  type="button"
                  onClick={() => setFiltersOpen((open) => !open)}
                  className="absolute left-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground focus:outline-hidden focus:ring-2 focus:ring-ring"
                  aria-label="סינון וייצוא"
                >
                  <SlidersHorizontal className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
          {filtersOpen && <div className="flex flex-wrap gap-2 pt-2 animate-fade-in">
            <Select value={interestFilter} onValueChange={setInterestFilter}>
              <SelectTrigger className="w-[160px] h-8 text-xs"><Tag className="h-3 w-3 ml-1" /><SelectValue placeholder="סנן לפי נושא" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">כל הנושאים</SelectItem>
                {uniqueInterests.map((t) => <SelectItem key={t} value={t!}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={cityFilter} onValueChange={setCityFilter}>
              <SelectTrigger className="w-[160px] h-8 text-xs"><MapPin className="h-3 w-3 ml-1" /><SelectValue placeholder="סנן לפי עיר" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">כל הערים</SelectItem>
                {uniqueCities.map((c) => <SelectItem key={c} value={c!}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[140px] h-8 text-xs"><SelectValue placeholder="סנן לפי סטטוס" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">כל הסטטוסים</SelectItem>
                <SelectItem value="untreated">טרם טופלו</SelectItem>
                {uniqueStatuses.map((s) => <SelectItem key={s} value={s!}>{hebrewLabel(statusHebrew, s) || s}</SelectItem>)}
              </SelectContent>
            </Select>
            {(allClients || !isOwnerOnlyView) && <Select value={profileFilter} onValueChange={setProfileFilter}>
              <SelectTrigger className="w-[160px] h-8 text-xs"><SelectValue placeholder="שלב" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">כל השלבים</SelectItem>
                <SelectItem value="ליד קר">ליד קר</SelectItem>
                <SelectItem value="ליד מוסמך">ליד מוסמך</SelectItem>
                <SelectItem value="בטיפול">בטיפול</SelectItem><SelectItem value="בסיור נכסים">בסיור נכסים</SelectItem><SelectItem value="במשא ומתן">במשא ומתן</SelectItem>
                <SelectItem value="נסגר">נסגר</SelectItem>
              </SelectContent>
            </Select>}
            {(allClients || !isDeveloperView) && <Select value={dealTypeFilter} onValueChange={setDealTypeFilter}>
              <SelectTrigger className="w-[150px] h-8 text-xs"><Home className="h-3 w-3 ml-1" /><SelectValue placeholder="סוג עסקה" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">כל סוגי העסקה</SelectItem>
                <SelectItem value="sale">קנייה / מכירה</SelectItem>
                <SelectItem value="rent">שכירות / השכרה</SelectItem>
              </SelectContent>
            </Select>}
            <Select value={sentimentFilter} onValueChange={setSentimentFilter}>
              <SelectTrigger className="w-[150px] h-8 text-xs"><SelectValue placeholder="יחס הלקוח" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">כל רמות היחס</SelectItem>
                {(filterOptions?.sentiments ?? ['positive', 'neutral', 'negative']).map((s) => (
                  <SelectItem key={s} value={s!}>{SENTIMENT_LABEL_HE[s!] || 'ניטרלי'}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {(allClients || !isOwnerOnlyView) && <Select value={channelFilter} onValueChange={setChannelFilter}>
              <SelectTrigger className="w-[160px] h-8 text-xs"><SelectValue placeholder="ערוץ הגעה" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">כל ערוצי ההגעה</SelectItem>
                {(filterOptions?.channels ?? []).map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>}
          </div>}
        </CardHeader>}
        <CardContent className="p-0">
          {selectMode && <BulkClientActions count={selectedIds.size} names={(filtered ?? []).filter(v => selectedIds.has(v.id)).map(v => v.full_name || '')} actions={bulkActions} onExit={exitSelectMode}>
            <PersonalWhatsAppGate source="לידים" compact />
          </BulkClientActions>}
          {/* An empty list shows only the centered empty state: no column headers, no table. */}
          {listEmpty && (() => {
            const hasFilter = !!search || interestFilter !== 'all' || cityFilter !== 'all' || statusFilter !== 'all' || profileFilter !== 'all';
            const accountIsEmpty = !isDemoMode && realTotalCount === 0 && !hasFilter;
            return <div role="status" className="mx-auto flex w-full max-w-sm flex-col items-center px-6 py-16 text-center animate-fade-in">
              <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-muted/40">
                {accountIsEmpty ? <Users className="h-7 w-7 text-muted-foreground/40" /> : <Search className="h-7 w-7 text-muted-foreground/40" />}
              </div>
              <p className="mb-1 text-base font-semibold text-foreground">{accountIsEmpty ? typeCopy.emptyLabel : typeCopy.noResultsLabel}</p>
              <p className="mb-4 text-sm leading-6 text-muted-foreground">{accountIsEmpty ? typeCopy.emptyHint : 'נסו לשנות את הסינון או את החיפוש'}</p>
              {accountIsEmpty ? <div className="flex flex-wrap justify-center gap-2">
                <Button size="sm" variant="success" className="gap-1.5" onClick={() => setAddVoterOpen(true)}><Plus className="h-4 w-4" />{typeCopy.addLabel}</Button>
                <Button size="sm" variant="outline" className="gap-1.5 border-success text-success hover:bg-success/10 hover:text-success" onClick={() => fileInputRef.current?.click()}><Upload className="h-4 w-4" />{typeCopy.importLabel}</Button>
              </div> : hasFilter && <Button size="sm" variant="outline" onClick={() => { setInterestFilter('all'); setCityFilter('all'); setStatusFilter('all'); setProfileFilter('all'); setSearch(''); }}>ניקוי הסינון</Button>}
            </div>;
          })()}
          {!listEmpty && !!lockedKind && <div className="h-[calc(100dvh-11rem)] min-h-[240px] overflow-y-auto overscroll-contain px-1 pb-4" onScroll={(e) => {
              const el = e.currentTarget;
              if (el.scrollHeight - el.scrollTop - el.clientHeight < 300 && hasNextPage && !isFetchingNextPage) fetchNextPage();
            }}>
            {isLoading && <div className="flex flex-col items-center gap-3 py-12"><ToraffLoader /><p className="text-sm text-muted-foreground">{typeCopy.loadingLabel}</p></div>}
            <ClientCardsList
              leads={(filtered ?? []).map((lead: any) => {
                const profile = getPoliticalProfile(lead.status, lead.engagement_score, lead);
                const kind = resolveLeadKind(lead) ?? undefined;
                const kinds: Record<string, { label: string; cls: string }> = {
                  buyer: { label: 'קונה', cls: 'border-transparent text-success font-semibold' },
                  seller: { label: 'מוכר', cls: 'border-transparent text-orange-600 font-semibold' },
                  renter: { label: 'שוכר', cls: 'bg-[#0b3982]/10 text-[#0b3982] border-[#0b3982]/40' },
                  landlord: { label: 'משכיר', cls: 'bg-purple-500/10 text-purple-700 border-purple-300' },
                };
                return { id: lead.id, name: lead.full_name || '', phone: lead.phone_number ?? null, city: lead.city ?? null, photo: rowPhoto(lead), kind: kind && kinds[kind] && kind !== lockedKind ? kinds[kind] : null, stage: profile.badge, score: profile.score, activities: Number(timelineCounts?.[lead.id] ?? 0) };
              })}
              selectMode={selectMode}
              selectedIds={selectedIds}
              pressHandlers={rowPressHandlers}
              onCaptureClick={(id) => { const afterPress = consumePressClick(); if (!afterPress && !selectMode) return false; if (!afterPress) toggleOne(id); return true; }}
              renderTools={(id, openOn) => { const row = (filtered ?? []).find((l: any) => l.id === id); return row ? <ListCardTools lead={row} lockedKind={isClientPageKind(lockedKind) ? lockedKind : null} listingsEnabled={listingsEnabled} ritaSettings={ritaWsSettings} saveTask={saveCardTask} setRitaMode={setCardRitaMode} onOpenCard={openLeadCard} onDelete={setSingleDeleteId} openOn={openOn} /> : null; }}
              onToggle={toggleOne}
            />
            {isFetchingNextPage && <p className="py-4 text-center text-sm text-muted-foreground">טוען עוד...</p>}
          </div>}
          {!listEmpty && !lockedKind && <HorizontalTableScroll
            ref={tableContainerRef}
            className="scrollbar-none [&>[data-table-edge-hint]]:hidden h-[calc(100dvh-11rem)] !max-h-none min-h-[240px] overscroll-contain [&_thead_tr]:bg-card [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-20 [&_thead_th]:bg-card"
            onScroll={(e) => {
              const el = e.currentTarget;
              if (el.scrollHeight - el.scrollTop - el.clientHeight < 200 && hasNextPage && !isFetchingNextPage) {
                fetchNextPage();
              }
            }}
          >
            <Table scrollMode="table" className="w-full [&_th]:whitespace-nowrap [&_td]:whitespace-nowrap [&_th]:!px-3 [&_td]:!px-3">
              <TableHeader>
                <TableRow className="hover:bg-transparent bg-muted/30">
                  {/* A long press on a row opens this column: a box per row and, above them, one for all. */}
                  {selectMode && <TableHead data-locked-column className="w-10 min-w-10 text-center"><Checkbox className="rounded-none align-middle" checked={allFilteredSelected} onCheckedChange={toggleAll} aria-label="בחירת כולם" title="בחירת כולם" /></TableHead>}
                  <TableHead data-locked-column className="w-14 min-w-14" aria-label="תמונה" />
                  <TableHead className="w-auto text-start font-semibold text-xs">שם</TableHead>
                  <TableHead className="w-auto text-start font-semibold text-xs">טלפון</TableHead>
                  <TableHead className="w-auto text-start font-semibold text-xs">עיר</TableHead>
                  <TableHead className="w-auto text-start font-semibold text-xs">סוג</TableHead>
                  <TableHead className="w-auto text-start font-semibold text-xs">שלב</TableHead>
                  {lockedKind && <TableHead className="w-auto text-start font-semibold text-xs">פעילויות</TableHead>}
                  {extraColumns.map((col) => (
                    <TableHead key={`h-${col}`} className="w-auto font-semibold text-xs text-center">{col}</TableHead>
                  ))}
                  {isOwnerView && HOMELY_OWNER_COLUMNS.map((col) => (
                    <TableHead key={`oh-${col.key}`} className="w-auto font-semibold text-xs text-center bg-emerald-50/60">{col.label}</TableHead>
                  ))}
                  <TableHead data-column-controls data-locked-column className="w-12 min-w-12 text-center" />
                </TableRow>
              </TableHeader>
              <TableBody>
                  {isLoading && (
                    <TableRow><TableCell colSpan={totalColCount} className="py-12">
                      <div className="flex flex-col items-center gap-3">
                        <ToraffLoader />
                        <p className="text-sm text-muted-foreground">{typeCopy.loadingLabel}</p>
                      </div>
                    </TableCell></TableRow>
                  )}
                  {filtered?.map((lead) => {
                    const profile = getPoliticalProfile(lead.status, lead.engagement_score, lead);
                    const eng = profile.score;
                    const picked = selectMode && selectedIds.has(lead.id);
                    const rowCls = `${picked ? 'bg-primary/10 ' : ''}cursor-pointer select-none [-webkit-touch-callout:none] hover:bg-accent/40 transition-colors ${compactMode ? 'text-sm leading-snug [&>td]:py-1.5' : 'text-base [&>td]:py-2'} [&>td]:!px-3`;
                    const prefs = (lead as any).preferences ?? {};
                    const sourceLabel = homelyConnected && (prefs.homely_id || prefs.source === 'homely') ? 'הומלי' : 'TORAFF CRM';
                    const sourceCls = prefs.homely_id || prefs.source === 'homely'
                      ? 'bg-emerald-500/10 text-emerald-700 border-emerald-300'
                      : 'bg-primary/10 text-primary border-primary/30';
                    const cleanPhone = String(lead.phone_number ?? '').replace(/\D/g, '');
                    const waHref = cleanPhone ? `/inbox?lead=${encodeURIComponent(lead.id)}&channel=whatsapp` : null;
                    const homelyId = prefs.homely_id ? String(prefs.homely_id) : null;
                    return (
                      <TableRow key={lead.id} data-lead-row={lead.id} aria-selected={selectMode ? picked : undefined} className={rowCls} tabIndex={0} {...rowPressHandlers(lead.id)} onClickCapture={event => { const afterPress = consumePressClick(); if (!afterPress && !selectMode) return; event.stopPropagation(); event.preventDefault(); if (!afterPress) toggleOne(lead.id); }} onClick={() => openLeadCard(lead.id)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); if (selectMode) toggleOne(lead.id); else openLeadCard(lead.id); } }}>
                        {selectMode && <TableCell className="w-10 min-w-10 text-center"><Checkbox className="pointer-events-none rounded-none align-middle" checked={picked} aria-label={`בחירת ${lead.full_name || 'הלקוח'}`} /></TableCell>}
                        <TableCell className="w-14 min-w-14 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <VoterAvatar fullName={lead.full_name} profilePictureUrl={rowPhoto(lead)} className="h-9 w-9" textClassName="text-xs" />
                          </div>
                        </TableCell>
                        <TableCell className="text-start font-medium !whitespace-normal">
                          <div className="flex min-w-0 items-center gap-2">
                            <div className="flex flex-col min-w-0">
                              <span className="line-clamp-2 max-w-[9.5rem] whitespace-pre-line break-words text-sm font-semibold leading-5">{(lead.full_name || '-').replace(/\s*\(/, '\n(')}</span>
                              <RitaLatestCallBadge summary={parseRitaCallSummary(prefs.rita_last_call)} />
                              {(() => { const call = parseRitaCallSummary(prefs.rita_last_call); return call ? <div className="max-w-72 whitespace-normal"><RitaQualificationTags summary={call} /></div> : null; })()}
                              <div className="flex items-center gap-1.5">
                                {(prefs.homely_id || prefs.source === 'homely') && (
                                  <Badge variant="outline" className={`text-[10px] font-normal h-4 px-1.5 ${sourceCls}`}>{sourceLabel}</Badge>
                                )}
                                {homelyId && (
                                  <span className="text-[10px] text-muted-foreground font-mono">#{homelyId}</span>
                                )}
                              </div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-start text-sm tabular-nums"><span dir="ltr">{isValidIsraeliPhone(lead.phone_number) ? formatPhoneDisplay(lead.phone_number) : '—'}</span></TableCell>
                        <TableCell className="text-start text-sm">{lead.city || '-'}</TableCell>
                        <TableCell className="text-start">
                          {(() => {
                            const kind = resolveLeadKind(lead as any) ?? undefined;
                            const map: Record<string, { label: string; cls: string }> = {
                              buyer:    { label: 'קונה',   cls: 'border-transparent bg-transparent text-success font-semibold' },
                              seller:   { label: 'מוכר',   cls: 'border-transparent bg-transparent text-orange-600 font-semibold' },
                              renter:   { label: 'שוכר',   cls: 'bg-[#0b3982]/10 text-[#0b3982] border-[#0b3982]/40' },
                              landlord: { label: 'משכיר', cls: 'bg-purple-500/10 text-purple-700 border-purple-300' },
                              broker:   { label: 'מתווך/ת', cls: 'bg-amber-500/10 text-amber-700 border-amber-300' },
                              affiliate:{ label: 'שותף',  cls: 'bg-teal-500/10 text-teal-700 border-teal-300' },
                            };
                            const m = kind ? map[kind] : null;
                            return m
                              ? <Badge variant="outline" className={`text-xs font-normal ${m.cls}`}>{m.label}</Badge>
                              : <span className="text-xs text-muted-foreground">-</span>;
                          })()}
                        </TableCell>
                        <TableCell className="text-start">
                          {/* A dial from cold to hot: the needle shows the stage, the colour its heat. */}
                          <span className="inline-flex flex-col items-center gap-0.5" title={`${profile.badge} · ציון חום ${eng}/100`}>
                            <TemperatureGauge stage={profile.badge} score={eng} />
                            <span className="text-[11px] font-medium leading-none text-muted-foreground">{profile.badge.replace(/^ליד /, '')}</span>
                          </span>
                        </TableCell>

                        {lockedKind && <TableCell className="text-start">
                          <button type="button" onClick={() => openLeadTimeline(lead.id)} aria-label={`פתיחת הפעילויות של ${lead.full_name || 'הלקוח'}`} title="פתיחת הפעילויות" className="min-w-8 rounded px-2 py-1 text-sm font-semibold tabular-nums text-primary hover:underline">{timelineCounts?.[lead.id] ?? '…'}</button>
                        </TableCell>}
                        {extraColumns.map((col) => {
                          const ex = (lead as any).preferences?.extra_fields ?? {};
                          const val = ex?.[col];
                          return (
                            <TableCell
                              key={`c-${lead.id}-${col}`}
                              className="text-[11px] text-center text-muted-foreground"
                              onClick={() => openLeadCard(lead.id)}
                              title={val ? String(val) : ''}
                            >
                              <span className="inline-block max-w-[160px] truncate align-middle">{val != null && val !== '' ? String(val) : '-'}</span>
                            </TableCell>
                          );
                        })}
                        {isOwnerView && (() => {
                          const linked = (lead as any).linked_listing_id ? listingsById[(lead as any).linked_listing_id] : null;
                          const hydrated = { ...(lead as any), __listing: linked };
                          return HOMELY_OWNER_COLUMNS.map((col) => {
                            const val = col.render(hydrated);
                            return (
                              <TableCell key={`oc-${lead.id}-${col.key}`}
                                className="text-[11px] text-center text-slate-700 bg-emerald-50/30"
                                onClick={() => openLeadCard(lead.id)}
                                title={String(val)}>
                                <span className="inline-block max-w-[140px] truncate align-middle">{val}</span>
                              </TableCell>
                            );
                          });
                        })()}
                        <TableCell className="w-12 min-w-12" aria-hidden="true" />
                      </TableRow>
                    );
                  })}
                  {isFetchingNextPage && (
                    <TableRow><TableCell colSpan={totalColCount} className="text-center text-muted-foreground py-4">טוען עוד...</TableCell></TableRow>
                  )}
              </TableBody>
            </Table>
          </HorizontalTableScroll>}
          {hasNextPage && (
            <div className="px-4 py-2 border-t flex justify-center">
              <Button variant="ghost" size="sm" className="text-xs h-6" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
                טען עוד
              </Button>
            </div>
          )}
        </CardContent>
      </Card>}
      {!embeddedLeadId && !managedLeadOpen && !selectedVoterId && !(ownerKind && ownerView === 'properties') && !(listEmpty && (lockedKind === 'buyer' || lockedKind === 'renter')) && <ClientsAddButton label={lockedKind === 'seller' ? 'הוסף מוכרים' : lockedKind === 'landlord' ? 'הוסף משכירים' : lockedKind === 'buyer' ? 'הוסף קונים' : lockedKind === 'renter' ? 'הוסף שוכרים' : 'הוסף לקוחות'} />}

      {/* Communication Status Info Dialog */}
      <Dialog open={statusInfoOpen} onOpenChange={setStatusInfoOpen}>
        <DialogContent className="sm:max-w-md" dir="rtl">
          {(() => {
            const v = leads?.find((x) => x.id === selectedVoterId);
            const status = v?.status || 'cold';
            const cfg = getLoyalty(status);
            const descriptions: Record<string, string> = {
              cold: 'ליד קר — נרשם במערכת אך עדיין לא הייתה אינטראקציה משמעותית. ריטה תנסה ליצור קשר ראשוני.',
              qualified: 'ליד מוסמך — נוצר קשר, אומתו צרכים בסיסיים (תקציב/אזור/סוג נכס). מוכן לשלב הצגת נכסים.',
              negotiation: 'במשא ומתן — התקיים סיור או הוצגה הצעה. שלב רגיש: הסוכן מעדיף תשובה אישית של הברוקר.',
              closed: 'נסגר — העסקה הושלמה. הלקוח עובר למאגר חיזוק קשר ולא ייפנה אוטומטית.',
              contacted: 'נוצר קשר — בוצעה פנייה ראשונית. ממתינים לתגובה כדי להעלות לשלב הבא.',
              inactive: 'לא רלוונטי — לא מתאים כרגע. לא תישלחנה פניות עד שינוי ידני של הסטטוס.',
              lead: 'ליד קר — נרשם במערכת אך עדיין לא הייתה אינטראקציה משמעותית.',
              supporter: 'נסגר — העסקה הושלמה.',
              active: 'ליד מוסמך — קשר פעיל ושוטף.',
              voted: 'נסגר — העסקה הושלמה.',
            };
            const lastInteraction = v?.last_interaction_at
              ? format(new Date(v.last_interaction_at), 'dd/MM/yyyy HH:mm')
              : 'לא נרשמה אינטראקציה';
            const createdAt = (v as any)?.created_at
              ? format(new Date((v as any).created_at), 'dd/MM/yyyy HH:mm')
              : '—';
            return (
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <span className={`border text-xs rounded-md px-2.5 py-1 font-medium ${cfg.color}`}>{cfg.label}</span>
                    <span>סטטוס תקשורת</span>
                  </DialogTitle>
                  <DialogDescription className="text-right">{descriptions[status] || 'אין תיאור זמין לסטטוס זה.'}</DialogDescription>
                </DialogHeader>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between border-b border-border/40 py-2">
                    <span className="text-muted-foreground">נוצר במערכת</span>
                    <span className="font-medium">{createdAt}</span>
                  </div>
                  <div className="flex justify-between border-b border-border/40 py-2">
                    <span className="text-muted-foreground">אינטראקציה אחרונה</span>
                    <span className="font-medium">{lastInteraction}</span>
                  </div>
                  <div className="flex justify-between border-b border-border/40 py-2">
                    <span className="text-muted-foreground">סוכן דיגיטלי</span>
                    <span className="font-medium">{v?.ai_autopilot ? 'פעיל' : 'כבוי'}</span>
                  </div>
                  <div className="flex justify-between py-2">
                    <span className="text-muted-foreground">ציון מעורבות</span>
                    <span className="font-medium">{v?.engagement_score ?? 0}</span>
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setStatusInfoOpen(false)}>סגור</Button>
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>


      {/* Full Lead Profile Sheet */}
      {clientCardPending && !managedLeadOpen && <div className="py-8 text-center text-muted-foreground" role="status">{isLoading || fetchingSelectedVoter ? 'טוען כרטיס לקוח…' : 'הלקוח אינו זמין במרחב העבודה הנוכחי'}</div>}
      {(() => {
        if (!managedLeadOpen) return null;
        // Standard page flow keeps the global site header and PageHero visible;
        // nested menus cannot dismiss the client page through overlay events.
        return (
      <div dir="rtl" role="region" aria-label="כרטיס לקוח" className="mx-auto min-h-full w-full max-w-3xl bg-background">
        <div className="w-full pb-12">
          
          {selectedVoter && (() => {
            // Health Score: based on user replies in chat_history
            const userReplies = activeVoterChatHistory?.filter(m => m.role === 'user').length ?? 0;
            const totalMessages = activeVoterChatHistory?.length ?? 0;
            const healthScore = totalMessages > 0 ? Math.min(100, Math.round((userReplies / Math.max(totalMessages, 1)) * 100 * 1.5)) : 0;
            const healthColor = healthScore >= 60 ? 'text-emerald-500' : healthScore >= 30 ? 'text-amber-500' : 'text-destructive';

            // Build unified timeline events
            type TimelineEvent = { id: string; date: string; type: 'created' | 'message_in' | 'message_out' | 'chat_user' | 'chat_ai' | 'status'; label: string; detail: string; };
            const events: TimelineEvent[] = [];

            // Creation event
            if (selectedVoter.created_at) {
              events.push({ id: 'created', date: selectedVoter.created_at, type: 'created', label: 'נוסף למערכת', detail: selectedVoter.full_name || 'ליד חדש' });
            }

            // Messages from messages table
            activeVoterMessages?.forEach(msg => {
              const channelLabel = ((): string => {
                const p = String((msg as any).platform || (msg as any).channel || '').toLowerCase();
                if (p.includes('whatsapp')) return 'וואטסאפ';
                if (p.includes('instagram')) return 'אינסטגרם';
                if (p.includes('facebook') || p.includes('messenger')) return 'פייסבוק';
                if (p.includes('email')) return 'אימייל';
                if (p.includes('sms')) return 'מסרון';
                return '';
              })();
              const isOut = msg.direction === 'outbound';
              const who = isOut
                ? ((msg as any).sender_type === 'ai' ? 'ריטה שלחה' : 'נשלחה הודעה')
                : 'הודעה מהלקוח';
              events.push({
                id: `msg-${msg.id}`,
                date: msg.created_at || '',
                type: isOut ? 'message_out' : 'message_in',
                label: channelLabel ? `${who} · ${channelLabel}` : who,
                detail: msg.content?.slice(0, 80) || 'אין תוכן',
              });
            });

            // Chat history
            activeVoterChatHistory?.forEach(ch => {
              events.push({
                id: `chat-${ch.id}`,
                date: ch.created_at || '',
                type: ch.role === 'assistant' ? 'chat_ai' : 'chat_user',
                label: ch.role === 'assistant' ? 'תיאום סיור / עדכון של ריטה' : 'הערות לקוח עודכנו במערכת',
                detail: ch.content?.slice(0, 80) || '',
              });
            });

            // Dedupe: drop events whose normalized content+direction matches another
            // event within a 30s window (covers messages mirrored into chat_history).
            const norm = (s: string) => (s || '').replace(/\s+/g, ' ').trim().slice(0, 60).toLowerCase();
            const sideOf = (t: TimelineEvent['type']) =>
              t === 'message_out' || t === 'chat_ai' ? 'out' :
              t === 'message_in' || t === 'chat_user' ? 'in' : 'other';
            const seen: { key: string; ts: number; preferMsg: boolean }[] = [];
            const deduped: TimelineEvent[] = [];
            for (const e of events) {
              const ts = e.date ? new Date(e.date).getTime() : 0;
              const key = `${sideOf(e.type)}::${norm(e.detail)}`;
              const isMsg = e.type === 'message_in' || e.type === 'message_out';
              const dup = seen.find(s => s.key === key && Math.abs(s.ts - ts) < 30000);
              if (dup) {
                // prefer the messages-table row over the chat_history mirror
                if (isMsg && !dup.preferMsg) {
                  const idx = deduped.findIndex(x => `${sideOf(x.type)}::${norm(x.detail)}` === key);
                  if (idx >= 0) deduped[idx] = e;
                  dup.preferMsg = true;
                }
                continue;
              }
              seen.push({ key, ts, preferMsg: isMsg });
              deduped.push(e);
            }
            events.length = 0;
            events.push(...deduped);
            events.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

            const getEventIcon = (type: TimelineEvent['type']) => {
              switch (type) {
                case 'created': return <UserPlus className="h-3.5 w-3.5" />;
                case 'message_out': return <ArrowUpRight className="h-3.5 w-3.5" />;
                case 'message_in': return <ArrowDownLeft className="h-3.5 w-3.5" />;
                case 'chat_ai': return <RitaAvatar className="h-4 w-4 border-0 ring-0" />;
                case 'chat_user': return <MessageCircle className="h-3.5 w-3.5" />;
                case 'status': return <Tag className="h-3.5 w-3.5" />;
                default: return <Clock className="h-3.5 w-3.5" />;
              }
            };
            const getEventColor = (type: TimelineEvent['type']) => {
              switch (type) {
                case 'created': return 'bg-primary/15 text-primary';
                case 'message_out': return 'bg-primary/10 text-primary';
                case 'message_in': return 'bg-accent text-accent-foreground';
                case 'chat_ai': return 'bg-primary/10 text-primary';
                case 'chat_user': return 'bg-accent text-accent-foreground';
                case 'status': return 'bg-muted text-muted-foreground';
                default: return 'bg-muted text-muted-foreground';
              }
            };

            // A description the broker wrote by hand wins over the automatic summary.
            const manualDescription = typeof selectedVoter.preferences?.card_description === 'string' ? selectedVoter.preferences.card_description.trim() : '';
            const leadDescription = manualDescription || [contactSubtitle(selectedVoter, activeVoterMessages, activeVoterChatHistory as any[]), selectedVoter.preferences?.notes].filter(Boolean).join(' · ');
            const saveDescription = async (value: string) => {
              const { data: current, error: readError } = await supabase.from('leads').select('preferences').eq('id', selectedVoter.id).eq('workspace_owner_id', selectedVoter.workspace_owner_id).single();
              if (readError) { toast.error('שמירת התיאור נכשלה'); throw readError; }
              const { error } = await supabase.from('leads').update({ preferences: { ...((current?.preferences ?? {}) as Record<string, unknown>), card_description: value } as any }).eq('id', selectedVoter.id).eq('workspace_owner_id', selectedVoter.workspace_owner_id);
              if (error) { toast.error('שמירת התיאור נכשלה'); throw error; }
              toast.success('תיאור הלקוח עודכן');
              void queryClient.invalidateQueries({ queryKey: ['leads-infinite'] });
              void queryClient.invalidateQueries({ queryKey: ['lead-single'] });
            };

            return (
              <>
                <div ref={cardTopRef} aria-hidden="true" className="h-px" style={heroGapFix ? { marginTop: heroGapFix } : undefined} />
                <div ref={crmToolsRef} className="sticky top-0 z-30 bg-background" style={managedLeadOpen ? { top: 'var(--client-sticky-top, 0px)' } : undefined}>
                <div className={`relative flex min-h-16 items-center justify-center pt-4 ${cardPanel ? 'pb-[22px]' : 'pb-[10px]'}`} role="toolbar" aria-label="פעולות לקוח">
                  {/* Deleting the client: small and gray, at the left end of the tools row. */}
                  <button type="button" aria-label="מחיקת הלקוח" title="מחיקת הלקוח" onClick={() => window.dispatchEvent(new Event('client-card:delete'))} className="absolute left-1 top-5 inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"><Trash2 className="h-4 w-4" strokeWidth={1.8} /></button>
                  {(() => {
                    const phoneDigits = (selectedVoter.phone_number || '').replace(/\D/g, '');
                    const inboundChannels = new Set(
                      (activeVoterMessages ?? [])
                        .filter((m: any) => m?.direction === 'inbound' && m?.channel)
                        .map((m: any) => String(m.channel))
                    );
                    const hasPhone = !!phoneDigits;
                    const isChatAvailable = (key: string) => inboundChannels.has(key) || (key === 'whatsapp' && hasPhone);
                    const channels = CRM_MESSAGE_CHANNELS
                      .filter((c) => c.key === 'whatsapp')
                      .map((c) => ({
                        ...c,
                        active: isChatAvailable(c.key),
                        disabled: !hasPhone,
                        onClick: () => navigate(`/inbox?lead=${encodeURIComponent(selectedVoter.id)}&channel=${encodeURIComponent(c.key)}`, { state: buildClientChatNavigation({
                          leadId: selectedVoter.id,
                          name: selectedVoter.full_name || 'ללא שם',
                          avatarUrl: (selectedVoter as any).profile_picture_url ?? null,
                          returnTo: embeddedLeadId ? `${routeLocation.pathname}${routeLocation.search}` : `/lead-crm/${selectedVoter.id}`,
                          returnScroll: window.scrollY,
                          ...(embeddedLeadId ? { profileReturnLeadId: selectedVoter.id } : {}),
                        }) }),
                        icon: <BrandIcon name="whatsapp" className="h-[23px] w-[23px]" />,
                      }));
                    return (
                      <div className="flex h-10 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap sm:gap-2">
                        <CardToolButton tone={RITA_TONE[selectedRitaMode as RitaMode] ?? 'rita'} active={cardPanel === 'rita'} label="מצב טיפול אוטומטי ללקוח זה" onClick={() => setCardPanel(p => p === 'rita' ? null : 'rita')}><RitaAutomationIcon showPlus mode={selectedRitaMode} scopes={[`lead:${selectedVoter.id}`]} /></CardToolButton>
                        {channels.map((c) => {
                          const base = `inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-transparent transition-colors hover:bg-muted ${c.textClass} ${c.active ? '' : 'opacity-55'}`;
                          const aria = { 'aria-label': c.label, title: c.label } as const;
                          // The chats button sits at the far left end of the toolbar.
                          if (c.key === 'whatsapp') return null;
                          return <button key={c.key} {...aria} type="button" disabled={c.disabled} onClick={c.onClick} className={base}>{c.icon}</button>;
                        })}
                        {listingsEnabled && (
                          <CardToolButton tone="signature" active={cardPanel === 'signature'} label="חתימה דיגיטלית" onClick={() => setCardPanel(p => p === 'signature' ? null : 'signature')}><SignaturePlusIcon className="h-[23px] w-[23px]" strokeWidth={1.8} count={clientSignatures?.open.length ?? 0} /></CardToolButton>
                        )}
                        <CardToolButton tone="task" active={cardPanel === 'task'} label={clientTasks?.open.length ? `${clientTasks.open.length} מטלות פתוחות` : 'הוספת מטלה ללקוח'} onClick={() => setCardPanel(p => p === 'task' ? null : 'task')}><TaskBellIcon className="h-[23px] w-[23px]" strokeWidth={1.8} count={clientTasks?.open.length ?? 0} /></CardToolButton>
                        <CardToolButton tone="scan" active={cardPanel === 'whatsappScan'} label="סריקת וואטסאפ" title="ייבוא וסריקת שיחת הוואטסאפ מול הלקוח" onClick={() => setCardPanel(p => p === 'whatsappScan' ? null : 'whatsappScan')}><WhatsAppScanIcon className="h-[25px] w-[25px]" /></CardToolButton>
                        {selectedOwnerSide && <ClientMatchButton leadId={selectedVoter.id} inline open={cardPanel === 'clientMatching'} onOpenChange={open => setCardPanel(open ? 'clientMatching' : null)} />}
                        {selectedMatchKind && <CardToolButton tone="matching" active={cardPanel === 'matching'} label="איתור נכסים" title="איתור נכסים: יד2 ואז המאגר הפנימי" onClick={() => setCardPanel(p => p === 'matching' ? null : 'matching')}><HousePlusIcon className="h-[23px] w-[23px]" strokeWidth={1.8} count={matchToolCount} /></CardToolButton>}
                        {channels.some(item => item.key === 'whatsapp') && <CardToolButton tone="chats" active={cardPanel === 'whatsapp'} label="צ׳אטים" title={`צ׳אטים עם ${selectedVoter.full_name || 'הלקוח'}`} disabled={channels.find(item => item.key === 'whatsapp')?.disabled} onClick={() => setCardPanel(p => p === 'whatsapp' ? null : 'whatsapp')}><ChatsIcon className="h-[24px] w-[24px]" strokeWidth={1.8} count={(activeVoterMessages ?? []).length} /></CardToolButton>}
                      </div>
                    );
                  })()}
                </div>
                </div>

                {cardPanel === 'rita' && <CardToolPanel tone={RITA_TONE[selectedRitaMode as RitaMode] ?? 'rita'} icon={<RitaAutomationIcon mode={selectedRitaMode} scopes={[`lead:${selectedVoter.id}`]} />} title={`מצב טיפול: ${selectedRitaMode === 'semi' ? 'חצי אוטומטי' : RITA_MODE_LABEL[selectedRitaMode as RitaMode]}${selectedRitaMode === 'off' ? '' : ritaIdentityFor(ritaWsSettings.extra, [`lead:${selectedVoter.id}`]) === 'rita' ? ' (בשם ריטה)' : ' (בשמי)'}`} onClose={() => setCardPanel(null)}><div className="p-3"><RitaModeSelector label="מצב טיפול אוטומטי ללקוח זה" identityScopes={[`lead:${selectedVoter.id}`]} value={selectedRitaMode} onChange={mode => void setCardRitaMode(selectedVoter.id, mode)} /></div></CardToolPanel>}
                {cardPanel === 'whatsapp' && <CardToolPanel tone="chats" icon={<MessageSquare className="h-[23px] w-[23px]" strokeWidth={1.8} />} title={`צ׳אטים עם ${selectedVoter.full_name || 'הלקוח'}`} onClose={() => setCardPanel(null)}>
                  <FitToScreenBottom><Suspense fallback={<div className="flex h-full items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}><EmbeddedClientChat embeddedLeadId={selectedVoter.id} embeddedName={selectedVoter.full_name || 'ללא שם'} /></Suspense></FitToScreenBottom>
                </CardToolPanel>}
                {cardPanel === 'whatsappScan' && <CardToolPanel tone="scan" icon={<WhatsAppScanIcon className="h-[25px] w-[25px]" />} title={`סריקת וואטסאפ (${selectedVoter.full_name || 'ללא שם'})`} onClose={() => setCardPanel(null)}><ClientWhatsAppScanPanel leadId={selectedVoter.id} workspaceId={selectedVoter.workspace_owner_id} fullName={selectedVoter.full_name || 'ללא שם'} phone={effectiveWhatsApp(selectedVoter) || null} ritaMode={resolveRitaMode((selectedVoter as any).rita_mode, (selectedVoter as any).ai_autopilot, workspaceRitaMode(ritaWsSettings as any))} onRitaModeChange={mode => setCardRitaMode(selectedVoter.id, mode)} onClose={() => setCardPanel(null)} /></CardToolPanel>}
                {cardPanel === 'matching' && <CardToolPanel tone="matching" icon={<HousePlusIcon className="h-[23px] w-[23px]" strokeWidth={1.8} />} title={`איתור נכסים עבור ${selectedVoter.full_name || "הלקוח"}`} onClose={() => setCardPanel(null)}><BrokerBuyerDetails lead={selectedVoter as any} {...(isClientPageKind(lockedKind) ? { lockedKind } : {})} linked={<ClientLinkedProperties key={`linked:${selectedVoter.id}`} leadId={selectedVoter.id} kind={selectedMatchKind ?? 'buyer'} />} /></CardToolPanel>}
                {cardPanel === 'clientMatching' && <CardToolPanel tone="matching" icon={<PersonPlusIcon className="h-[23px] w-[23px]" strokeWidth={1.8} />} title="איתור קונים ושוכרים" onClose={() => setCardPanel(null)}><ClientMatchInlineResults leadId={selectedVoter.id} /></CardToolPanel>}
                {cardPanel === 'task' && <CardToolPanel tone="task" icon={<TaskBellIcon className="h-[23px] w-[23px]" strokeWidth={1.8} />} title={cardTaskType ? (TASK_TYPE_NEW_TITLE[cardTaskType] ?? 'מטלה חדשה') : clientTasks?.open.length ? 'מטלות' : 'מטלה חדשה'} onClose={() => setCardPanel(null)}><ClientTaskPanelBody leadId={selectedVoter.id} form={<TaskFormDialog inline lockLead onTypeChange={setCardTaskType} open onOpenChange={(v) => { if (!v) setCardPanel(null); }} title={`משימה חדשה: ${selectedVoter.full_name || 'ללא שם'}`} submitLabel="שמור משימה" initial={{ lead: { id: selectedVoter.id, full_name: selectedVoter.full_name, phone_number: selectedVoter.phone_number, city: selectedVoter.city, deal_type: selectedVoter.deal_type, profile_picture_url: selectedVoter.profile_picture_url } as any }} onSubmit={saveCardTask} />} /></CardToolPanel>}
                {cardPanel === 'signature' && listingsEnabled && <CardToolPanel tone="signature" icon={<FileSignature className="h-[23px] w-[23px]" strokeWidth={1.8} />} title={cardSignatureTitle ?? 'חתימה דיגיטלית'} onClose={() => setCardPanel(null)}><ClientSignaturePanelBody leadId={selectedVoter.id} form={<ClosingRoomDialog inline onTitleChange={setCardSignatureTitle} lead={selectedVoter as any} open onOpenChange={(v) => { if (!v) setCardPanel(null); }} defaultTemplate={defaultSignatureTemplate(selectedClientKind)} />} /></CardToolPanel>}

                <div className={`transition-opacity duration-500 ${cardPanel ? 'pointer-events-auto cursor-pointer opacity-35' : 'opacity-100'}`} onClickCapture={event => { if (!cardPanel) return; event.preventDefault(); event.stopPropagation(); setCardPanel(null); }} aria-hidden={cardPanel ? true : undefined}>

                <div className="-mt-[6px] w-full min-w-0 px-2 pt-0.5 text-center">
                  <LeadDescription key={selectedVoter.id} text={leadDescription} onSave={saveDescription} />
                </div>

                <div id="lead-full-timeline" className="scroll-mt-24"><SmartTimelineCard leadId={selectedVoter.id} title="היסטוריית פעילות" collapsible resizable forceOpenKey={timelineOpenKey} className="mt-4" /></div>


                <div className="mt-3 space-y-6">

                  {/* Contact details (phone, email, city, address, age, gender, socials) — top of the card */}
                  <LeadEnrichmentPanel lead={selectedVoter} hideEnrichmentButton {...(isClientPageKind(lockedKind) ? { lockedKind } : {})} />
                  <CallHistoryList key={selectedVoter.id} leadId={selectedVoter.id} latest={parseRitaCallSummary(selectedVoter.preferences?.rita_last_call)} />


                  {/* Real Estate Sales Closer Grid — editable dropdowns, high-contrast labels */}
                  {(() => {
                    const prefs = ((selectedVoter as any).preferences ?? {}) as Record<string, any>;
                    const dealType: string = (selectedVoter as any).deal_type ?? '';
                    // Rent/sale budget captured by the AI intake lands in
                    // preferences.budget_max — derive the dropdown token from it
                    // so the field is never left unselected.
                    const budgetRange: string = prefs.budget_range || budgetTokenFromAmount(
                      Number(prefs.budget_max ?? 0),
                      ((selectedVoter as any).deal_type ?? '') === 'rent',
                    ) || '';
                    const source: string = prefs.source || prefs.lead_source || (selectedVoter as any).source || '';
                    const stage: string = (selectedVoter as any).lead_stage || selectedVoter.status || '';
                    const area: string = (selectedVoter as any).neighborhood || selectedVoter.city || '';

                    const leadKindOpts = [
                      { v: 'buyer', l: 'קונה' }, { v: 'seller', l: 'מוכר' },
                      { v: 'renter', l: 'שוכר' }, { v: 'landlord', l: 'משכיר' },
                      { v: 'trader', l: 'משקיע' }, { v: 'broker', l: 'מתווך/ת' }, { v: 'affiliate', l: 'שותף' },
                    ];
                    const dealTypeOpts = [
                      { v: 'sale', l: 'קנייה' }, { v: 'rent', l: 'שכירות' },
                      { v: 'investment', l: 'השקעה' }, { v: 'sell', l: 'מכירה' },
                    ];
                    // Rental leads see monthly-rent ranges (₪/month); buyers see sale-price ranges.
                    const isRental = dealType === 'rent';
                    const budgetOpts = isRental
                      ? [
                          { v: '0-3500',        l: 'עד 3,500 ₪ / חודש' },
                          { v: '3500-5000',     l: '3,500–5,000 ₪ / חודש' },
                          { v: '5000-7000',     l: '5,000–7,000 ₪ / חודש' },
                          { v: '7000-10000',    l: '7,000–10,000 ₪ / חודש' },
                          { v: '10000-15000',   l: '10,000–15,000 ₪ / חודש' },
                          { v: '15000+',        l: 'מעל 15,000 ₪ / חודש' },
                        ]
                      : [
                          { v: '0-1500000',       l: 'עד 1.5M ₪' },
                          { v: '1500000-2500000', l: '1.5M–2.5M ₪' },
                          { v: '2500000-4000000', l: '2.5M–4M ₪' },
                          { v: '4000000-6000000', l: '4M–6M ₪' },
                          { v: '6000000-10000000',l: '6M–10M ₪' },
                          { v: '10000000+',       l: 'מעל 10M ₪' },
                        ];
                    const defaultStageOpts = [
                      { v: 'new', l: 'ליד חדש' },
                      { v: 'new_lead', l: 'ליד חדש' },
                      { v: 'contacted', l: resolveLeadGender(selectedVoter) === 'female' ? 'יצרה קשר' : 'יצר קשר' },
                      { v: 'engaging', l: 'בטיפול' },
                      { v: 'cold', l: 'ליד קר' }, { v: 'qualified', l: 'ליד מוסמך' },
                      // Property-stage options belong to property workspaces only.
                      ...(listingsEnabled
                        ? [
                            { v: 'touring', l: 'בסיור נכסים' },
                            { v: 'offer_pending', l: resolveLeadGender(selectedVoter) === 'female' ? 'ממתינה להצעה' : 'ממתין להצעה' },
                            { v: 'negotiation', l: 'במשא ומתן' },
                          ]
                        : []),
                      { v: 'closed', l: resolveLeadGender(selectedVoter) === 'female' ? 'סגרה עסקה' : 'סגר עסקה' },
                    ];
                    const sourceOpts = [
                      ...(homelyConnected ? [{ v: 'homely', l: 'הומלי' }] : []),
                      { v: 'shortlink', l: 'קמפיין פייסבוק' },
                      { v: 'facebook_groups', l: 'פייסבוק קבוצות' }, { v: 'facebook', l: 'פייסבוק' },
                      { v: 'instagram', l: 'אינסטגרם' }, { v: 'whatsapp', l: 'וואטסאפ' },
                      { v: 'inbound_call', l: 'שיחה נכנסת' }, { v: 'yad2', l: 'יד2' },
                      { v: 'website', l: 'אתר' },
                      { v: 'manual', l: 'ידנית' },
                    ];
                    const areaOpts = [
                      'תל אביב', 'רמת גן', 'גבעתיים', 'הרצליה', 'רמת השרון', 'רעננה', 'כפר סבא',
                      'נתניה', 'ראשון לציון', 'חיפה', 'ירושלים', 'באר שבע',
                    ];

                    const saveLead = async (patch: Record<string, any>) => {
                      const { error } = await supabase.from('leads').update(patch as any).eq('id', selectedVoter.id);
                      if (error) { toast.error('שגיאה בעדכון'); return; }
                      toast.success('עודכן');
                      queryClient.invalidateQueries({ queryKey: ['leads-infinite'] }); queryClient.invalidateQueries({ queryKey: ['incoming-leads-count'] });
                    };

                    const savePref = async (pref: Record<string, any>) => {
                      const { data: current, error } = await supabase.from('leads').select('preferences').eq('id', selectedVoter.id).eq('workspace_owner_id', activeWorkspaceId ?? selectedVoter.workspace_owner_id).single();
                      if (error) { toast.error('שגיאה בעדכון'); return; }
                      await saveLead({ preferences: { ...((current?.preferences ?? {}) as Record<string, unknown>), ...pref } });
                    };

                    // A compact menu: closed it reads "<prefix>: <value>"; what the field means shows only inside the open menu.
                    const SelectCell = ({
                      label, prefix, value, options, onChange, hint,
                    }: { icon?: JSX.Element; label: string; prefix?: string; value: string; options: { v: string; l: string }[]; onChange: (v: string) => void; hint?: string }) => {
                      // If AI/DB value is not in the preset list, inject it at top so the
                      // dropdown actually shows the selected value instead of going blank.
                      // The injected label uses the global Hebrew dictionaries so legacy
                      // tokens like `webtiv_stream` / `new_lead` never leak through.
                      const hasMatch = !!value && options.some((o) => o.v === value);
                      const dictLabel = value === 'homely' && !homelyConnected ? 'מקור חיצוני' : SOURCE_LABEL_HE[value] || STAGE_LABEL_HE[value] || value;
                      const mergedOptions = !value || hasMatch
                        ? options
                        : [{ v: value, l: dictLabel }, ...options];
                      const chosen = mergedOptions.find((o) => o.v === value)?.l;
                      return (
                        <Select value={value || undefined} onValueChange={onChange}>
                          <SelectTrigger aria-label={label} className="h-11 rounded-xl border-slate-200 bg-white text-sm text-slate-900">
                            <SelectValue placeholder={label}>{chosen ? <span className="truncate"><span className="text-slate-500">{prefix ?? label}: </span><span className="font-semibold">{chosen}</span></span> : label}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {hint && <p className="max-w-72 px-2 pb-2 pt-1 text-[11px] leading-snug text-slate-500">{hint}</p>}
                            {mergedOptions.map((o) => <SelectItem key={o.v} value={o.v}>{o.l}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      );
                    };

                    const ownerLead = isOwnerLead(selectedVoter);
                    const leadKind = String(prefs.lead_kind ?? '');
                    const stageOpts = leadKind === 'broker' ? BROKER_STAGE_OPTIONS : defaultStageOpts;
                    // Signature states live in their own menu, never in the general client status.
                    const SIGNATURE_STAGES = ['awaiting_signature', 'signature_sent', 'sent', 'viewed', 'signed'];
                    const displayedStage = SIGNATURE_STAGES.includes(stage) || (leadKind === 'broker' && !BROKER_STAGE_OPTIONS.some((option) => option.v === stage))
                      ? ''
                      : stage;
                    const isSeeker = leadKind === 'buyer' || leadKind === 'renter';
                    // Manual numeric inputs (no ranges); saved into preferences.
                    const NumberCell = ({ icon, label, field, suffix }: { icon: JSX.Element; label: string; field: string; suffix?: string }) => (
                      <div className="p-3 rounded-lg bg-slate-100 border border-slate-200">
                        <InlineLabeledField icon={icon} label={`${label}${suffix ? ` (${suffix})` : ''}`}>
                          <Input
                            key={`${selectedVoter.id}:${field}:${prefs[field] ?? ''}`}
                            id={`lead-${selectedVoter.id}-${field}`}
                            type="text"
                            inputMode="decimal"
                            dir="ltr"
                            className="h-8 text-sm font-semibold text-slate-900 bg-white text-right"
                            defaultValue={prefs[field] != null && prefs[field] !== '' ? Number(prefs[field]).toLocaleString('en-US') : ''}
                            onBlur={(e) => {
                              const raw = e.currentTarget.value.replace(/[^\d.]/g, '');
                              const next = raw === '' ? null : Number(raw);
                              if (next !== null && !Number.isFinite(next)) return;
                              if ((prefs[field] ?? null) === next) return;
                              savePref({ [field]: next, ...(field === 'budget_max' ? { budget_range: null } : {}) });
                            }}
                          />
                        </InlineLabeledField>
                      </div>
                    );
                    const typeFields: Record<string, Array<{ field: string; label: string; suffix?: string }>> = {
                      seller: [{ field: 'asking_price', label: 'מחיר מבוקש', suffix: '₪' }, { field: 'rooms', label: 'חדרים' }, { field: 'sqm', label: 'שטח', suffix: 'מ״ר' }],
                      landlord: [{ field: 'monthly_rent', label: 'שכר דירה מבוקש', suffix: '₪' }, { field: 'rooms', label: 'חדרים' }, { field: 'sqm', label: 'שטח', suffix: 'מ״ר' }],
                      trader: [{ field: 'investment_budget', label: 'תקציב השקעה', suffix: '₪' }, { field: 'target_yield', label: 'תשואה מבוקשת', suffix: '%' }, { field: 'units_count', label: 'מספר נכסים' }],
                      renter: [{ field: 'rooms', label: 'חדרים' }],
                    };
                    const isPropertyContact = isSeeker || ownerLead;

                    return (
                      <div className="space-y-3">
                        {/* Assigned properties come first; for a buyer or renter they live in the "איתור נכסים" panel instead. */}
                        {!selectedMatchKind && !(isPropertyContact && listingsEnabled && !(brokersOnlyMode && isSeeker)) && <ClientLinkedProperties key={`linked:${selectedVoter.id}`} leadId={selectedVoter.id} kind={leadKind} />}
                        <div className="grid grid-cols-2 gap-3">
                          {/* Contact type now lives next to the gender field in the details panel; deal type removed. */}

                          <SelectCell icon={<Radio className="h-3.5 w-3.5 text-slate-700" />} label="ערוץ הגעה" hint="מאיפה הלקוח הגיע. נקבע אוטומטית בכניסה, אפשר לתקן. משמש לסינון ולדוחות." value={source} options={sourceOpts} onChange={(v) => savePref({ source: v, lead_source: v })} />
                          <SelectCell icon={<Target className="h-3.5 w-3.5 text-slate-700" />} label="סטטוס לקוח" hint="השלב בטיפול. ריטה מעדכנת לפי השיחות, אפשר לשנות. משפיע על הסינון ועל מה שריטה מציעה." value={displayedStage} options={stageOpts} onChange={(v) => saveLead({ lead_stage: v })} />
                          {listingsEnabled && <LeadSignatureStatusSelect leadId={selectedVoter.id} />}
                          {/* Buyer/renter search preferences are irrelevant to brokers and owners. */}
                          {(typeFields[leadKind] ?? []).map((f) => <NumberCell key={f.field} icon={<Wallet className="h-3.5 w-3.5 text-slate-700" />} label={f.label} field={f.field} {...(f.suffix ? { suffix: f.suffix } : {})} />)}
                          {isSeeker && (
                            <>
                              {!(leadKind === 'buyer' && brokersOnlyMode) && <NumberCell icon={<Wallet className="h-3.5 w-3.5 text-slate-700" />} label={leadKind === 'renter' || isRental ? 'שכר דירה מקסימלי' : 'תקציב מבוקש'} field="budget_max" suffix="₪" />}
                              <SelectCell icon={<Compass className="h-3.5 w-3.5 text-slate-700" />} label="אזור ביקוש מועדף" prefix="אזור" hint="העיר או השכונה שהלקוח מחפש בה. נלקח מהדרישות, ואיתור הנכסים מחפש לפיו." value={area} options={areaOpts.map((c) => ({ v: c, l: c }))} onChange={(v) => saveLead({ neighborhood: v })} />
                            </>
                          )}
                         </div>
                         {/* Property relation — link any number of properties to this contact */}
                         {/* Properties assigned to this client (from the properties pages, found properties or a match), each a collapsed card that opens in one tap. */}
                         {isPropertyContact && listingsEnabled && !(brokersOnlyMode && isSeeker) && (
                           <div className="p-3 rounded-lg bg-slate-100 border border-slate-200">
                             <LinkedPropertiesField leadId={(selectedVoter as any).id} />
                           </div>
                         )}
                         {/* Digital signature moved to the inline action icons in the header */}
                         {/* Owner-only: 13 Homely-style property fields, backed by the linked listing */}
                         {ownerLead && listingsEnabled && (
                           <OwnerPropertyGrid lead={selectedVoter as any} />
                         )}
                      </div>
                    );
                  })()}

                  {/* Broker details — agency / operating area / notes */}
                  {(() => {
                    const lead: any = selectedVoter;
                    const isBroker = (lead?.preferences?.lead_kind ?? '') === 'broker';
                    if (!isBroker) return null;
                    const saveField = async (field: string, value: string) => {
                      const next = value.trim() || null;
                      if ((lead[field] ?? null) === next) return;
                      const { error } = await supabase.from('leads').update({ [field]: next } as any).eq('id', lead.id);
                      if (error) { toast.error('שגיאה בעדכון'); return; }
                      toast.success('עודכן');
                      queryClient.invalidateQueries({ queryKey: ['leads-infinite'] }); queryClient.invalidateQueries({ queryKey: ['incoming-leads-count'] });
                    };
                    return (
                      <div className="space-y-3">
                        <h3 className="text-sm font-semibold">פרטי מתווך</h3>
                        <div className="grid grid-cols-2 gap-3">
                          <div className="p-3 rounded-lg bg-slate-100 border border-slate-200 space-y-1.5">
                            <p className="text-xs font-bold text-slate-900">משרד</p>
                            <Input
                              defaultValue={lead.agency_name ?? ''}
                              placeholder="שם המשרד"
                              className="h-8 text-sm bg-white"
                              onBlur={(e) => saveField('agency_name', e.target.value)}
                            />
                          </div>
                          <div className="p-3 rounded-lg bg-slate-100 border border-slate-200 space-y-1.5">
                            <p className="text-xs font-bold text-slate-900">אזור פעילות</p>
                            <Input
                              defaultValue={lead.operating_area ?? ''}
                              placeholder="אזור הפעילות"
                              className="h-8 text-sm bg-white"
                              onBlur={(e) => saveField('operating_area', e.target.value)}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })()}









                  {/* Imported file columns — every column from the original
                      upload, including the ones we don't have a dedicated field
                      for, so the agent never loses context (budget, source, notes,
                      neighborhood, etc.). */}
                  {(() => {
                    const prefs = ((selectedVoter as any).preferences ?? {}) as Record<string, any>;
                    const extra = (prefs.extra_fields ?? {}) as Record<string, string>;
                    const entries = Object.entries(extra).filter(([, v]) => v != null && String(v).trim() !== '');
                    if (!entries.length) return null;
                    return (
                      <div>
                        <h3 className="text-sm font-semibold flex items-center gap-2 mb-3">
                          <FileSpreadsheet className="h-4 w-4" /> שדות מהקובץ שיובא
                          <Badge variant="outline" className="text-[10px] mr-auto">{entries.length}</Badge>
                        </h3>
                        <div className="rounded-lg border border-border/60 divide-y divide-border/60 text-xs">
                          {entries.map(([k, v]) => (
                            <div key={k} className="flex items-start gap-3 px-3 py-2">
                              <span className="font-medium text-muted-foreground min-w-[40%] break-words">{k}</span>
                              <span className="text-foreground break-words">{String(v)}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  



                </div>
                </div>
              </>
            );
          })()}
        </div>
      </div>
        );
      })()}

      {/* Import Dialog */}
      <Dialog open={importDialogOpen} onOpenChange={setImportDialogOpen}>
        <DialogContent className="sm:max-w-xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-primary" /> {typeCopy.importLabel}
            </DialogTitle>
            <DialogDescription>סקירת בריאות הנתונים לפני ייבוא</DialogDescription>
          </DialogHeader>

          {/* Lead-kind selector — agent tags the entire batch before import.
              Buyer/Seller stay on the sale pipeline; Renter/Landlord move to rent. */}
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-2">
            <div className="text-xs font-semibold">{lockedKind ? `הרשימה מיועדת ל${typeCopy.plural} בלבד` : 'סוג הרשימה'}</div>
            {!lockedKind && <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5" dir="rtl">
              {([
                { v: 'buyer', label: 'קונים' },
                { v: 'seller', label: 'מוכרים' },
                { v: 'renter', label: 'שוכרים' },
                { v: 'landlord', label: 'משכירים' },
                { v: 'broker', label: 'מתווכים' },
                { v: 'affiliate', label: 'שותפים' },
              ] as const).filter(opt => !brokersOnlyMode || opt.v !== 'affiliate').map((opt) => (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => setImportLeadKind(opt.v)}
                  className={`px-2 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                    importLeadKind === opt.v
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background text-muted-foreground border-border hover:text-foreground'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>}
            <p className="text-[11px] text-muted-foreground">{lockedKind ? `כל הרשומות שייובאו יסומנו כ${typeCopy.plural} ויופנו לצינור המתאים בלבד.` : 'כל הרשומות שייובאו יסומנו בסוג זה ויופנו לצינור המתאים (מכירה / השכרה). מתווכים מנוהלים בנפרד ומקבלים תבניות גיוס ל-TORAFF.'}</p>
          </div>

          {importStats && (
            <div className="space-y-4">
              {importStats.missingPhone ? (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-sm">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">עמודת טלפון חסרה</p>
                    <p className="text-xs mt-1">לא ניתן לייבא רשומות ללא עמודת טלפון. ודא שהקובץ כולל עמודה בשם: טלפון / סלולרי / Phone / Mobile.</p>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-lg bg-success/5 border border-success/20 text-xs">
                  <p>
                    מזוהות <span className="font-bold text-success">{importStats.valid.toLocaleString('he-IL')}</span> רשומות עם השדות:{' '}
                    <span className="font-medium text-foreground">{importStats.detectedFields.join(', ')}</span>
                  </p>
                </div>
              )}

              <div className="p-4 rounded-lg bg-muted/30 text-center space-y-2">
                <p className="text-sm font-medium">בריאות נתונים</p>
                <div className="flex items-center gap-3">
                  <Progress value={importStats.healthPct} className="flex-1 h-3" />
                  <span className={`text-lg font-bold ${importStats.healthPct >= 70 ? 'text-success' : importStats.healthPct >= 40 ? 'text-primary' : 'text-destructive'}`}>
                    {importStats.healthPct}%
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div className="text-center p-2 rounded-lg bg-muted/50">
                  <p className="text-lg font-bold">{importStats.total}</p>
                  <p className="text-[10px] text-muted-foreground">סה״כ שורות</p>
                </div>
                <div className="text-center p-2 rounded-lg bg-success/10 text-success">
                  <p className="text-lg font-bold">{importStats.valid}</p>
                  <p className="text-[10px]">חדשים</p>
                </div>
                <div className="text-center p-2 rounded-lg bg-primary/10 text-primary">
                  <p className="text-lg font-bold">{importStats.duplicates}</p>
                  <p className="text-[10px]">עדכון (כפילויות)</p>
                </div>
                <div className="text-center p-2 rounded-lg bg-destructive/10 text-destructive">
                  <p className="text-lg font-bold">{importStats.invalid}</p>
                  <p className="text-[10px]">לא תקינות</p>
                </div>
              </div>

              {importStats.invalid > 0 && (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-primary/10 border border-primary/20 text-primary text-xs">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <p>שורות לא תקינות נפסלו: חסר שם או מספר טלפון ישראלי לא תקין.</p>
                </div>
              )}

              {importPreview.length > 0 && (
                <Collapsible>
                  <CollapsibleTrigger asChild>
                    <Button variant="ghost" size="sm" className="gap-2 text-xs w-full justify-start">
                      <Eye className="h-3.5 w-3.5" />
                      תצוגה מקדימה ({importPreview.length} שורות)
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <div className="overflow-x-auto rounded border border-border/50 mt-2">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="text-xs">שם מלא</TableHead>
                            <TableHead className="text-xs">טלפון</TableHead>
                            <TableHead className="text-xs">עיר</TableHead>
                            <TableHead className="text-xs">נושא</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {importPreview.map((row, i) => (
                            <TableRow key={i}>
                              <TableCell className="text-xs">{row.full_name}</TableCell>
                              <TableCell className="text-xs font-mono" dir="ltr">{formatPhoneDisplay(row.phone_number)}</TableCell>
                              <TableCell className="text-xs">{row.city || '-'}</TableCell>
                              <TableCell className="text-xs">{row.interest_tag || '-'}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                      {importStats.valid > 50 && <p className="text-xs text-muted-foreground text-center py-2">מוצגות 50 מתוך {importStats.valid} שורות</p>}
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setImportDialogOpen(false)}>ביטול</Button>
            <Button onClick={handleImportConfirm} disabled={importing || !importStats?.valid} className="gap-2 relative overflow-hidden">
              {importing && (
                <span
                  className="absolute inset-0 bg-primary/20 transition-all duration-300 ease-out"
                  style={{ width: `${importProgress}%` }}
                />
              )}
              <span className="relative flex items-center gap-2">
                <Upload className="h-4 w-4" />
                {importing ? `${importProgress}%` : `ייבא ${importStats?.valid ?? 0} ${typeCopy.plural}`}
              </span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


      <AlertDialog open={!!singleDeleteId} onOpenChange={(o) => { if (!deletingSingle && !o) setSingleDeleteId(null); }}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-destructive">מחיקת ליד</AlertDialogTitle>
            <AlertDialogDescription className="text-right">
              האם אתה בטוח שברצונך למחוק ליד זה לצמיתות? הפעולה בלתי הפיכה.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingSingle}>ביטול</AlertDialogCancel>
            <AlertDialogAction
              disabled={deletingSingle}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => { e.preventDefault(); if (singleDeleteId) deleteSingleLead(singleDeleteId); }}
            >
              {deletingSingle ? 'מוחק…' : 'מחק לצמיתות'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {homelyConnected && <HomelyBulkSyncDialog
        open={homelyContactsSyncOpen}
        onOpenChange={setHomelyContactsSyncOpen}
        onImported={() => {
          queryClient.invalidateQueries({ queryKey: ['leads-infinite'] }); queryClient.invalidateQueries({ queryKey: ['incoming-leads-count'] });
          queryClient.invalidateQueries({ queryKey: ['leads-total'] });
          // Immediately pull WA profile pictures for the freshly synced contacts.
          supabase.functions.invoke('fetch-wa-avatars', { body: { limit: 2000, owner_id: activeWorkspaceId } }).catch(() => {});
        }}
        mode="contacts"
      />}


    </div>
  );
};

export function InboxLeadDetails({ leadId, onClose }: { leadId: string; onClose: () => void }) {
  return <LeadCRM key={leadId} embeddedLeadId={leadId} onEmbeddedClose={onClose} />;
}

export default function LeadCRMPage({ activityOnly = false, lockedKind, allClients = false }: { activityOnly?: boolean; lockedKind?: LeadKind; allClients?: boolean } = {}) {
  // Client-type pages render only their own category, without the mixed direction tabs.
  if (lockedKind) return <LeadCRM lockedKind={lockedKind} />;
  if (allClients) return <LeadCRM allClients />;
  return activityOnly ? <LeadCRM activityOnly /> : <><LeadScreeningSettings /><LeadDirectionTabs><LeadCRM /></LeadDirectionTabs></>;
}

type ListToolPanel = 'rita' | 'task' | 'signature' | 'matching' | 'clientMatching' | 'whatsappScan' | 'whatsapp' | 'activity';
/** The client list's expanded card: the same tools, colors and counters as the client card, each opening its panel right below. */
function ListCardTools({ lead, lockedKind, listingsEnabled, ritaSettings, saveTask, setRitaMode, onOpenCard, onDelete, openOn }: {
  openOn?: 'task';
  lead: any;
  lockedKind?: ClientPageKind | null;
  listingsEnabled: boolean;
  ritaSettings: unknown;
  saveTask: (values: TaskFormValues) => Promise<void>;
  setRitaMode: (id: string, mode: RitaMode) => Promise<void>;
  onOpenCard: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const [panel, setPanel] = useState<ListToolPanel | null>(openOn ?? null);
  const [more, setMore] = useState(false);
  const [taskType, setTaskType] = useState<string | null>(null);
  const [signatureTitle, setSignatureTitle] = useState<string | null>(null);
  const name = lead.full_name || 'ללא שם';
  const kinds: string[] = [...new Set([String(lead.preferences?.lead_kind ?? lead.lead_category ?? lockedKind ?? ''), ...(Array.isArray(lead.preferences?.lead_kinds) ? lead.preferences.lead_kinds.map(String) : [])].filter(Boolean))];
  const matchKind = (kinds.find(k => k === 'buyer' || k === 'renter') as 'buyer' | 'renter' | undefined) ?? resolveBuyerLeadKind(lead.preferences?.lead_kind, lead.lead_category, lockedKind);
  const ownerSide = kinds.some(k => k === 'seller' || k === 'landlord') || ['seller', 'landlord'].includes(String(lockedKind ?? ''));
  const ritaMode = resolveRitaMode(lead.rita_mode, lead.ai_autopilot, workspaceRitaMode(ritaSettings as any));
  const { data: tasks } = useClientTasks(lead.id);
  const { data: signatures } = useClientSignatures(lead.id);
  const { data: unread = 0 } = useClientUnreadCount(lead.id);
  const { data: linked = [] } = useClientLinkedProperties(lead.id);
  const matched = useBuyerMatchCount(matchKind ? lead.id : '');
  const phone = effectiveWhatsApp(lead) || String(lead.phone_number ?? '').replace(/\D/g, '');
  const toggle = (next: ListToolPanel) => setPanel(current => current === next ? null : next);
  const close = () => setPanel(null);
  const clientCard = { id: lead.id, full_name: lead.full_name, phone_number: lead.phone_number, city: lead.city, deal_type: lead.deal_type, profile_picture_url: lead.profile_picture_url } as any;

  // The tools in order of use; past 6 the rest (and the delete) fold into the three dots.
  const tools: { key: string; node: ReactNode }[] = [
    { key: 'card', node: <CardToolButton tone="profile" active={false} label={`הכרטיס של ${name}`} onClick={() => onOpenCard(lead.id)}><CircleUserRound className="h-[24px] w-[24px]" strokeWidth={1.8} /></CardToolButton> },
    ...(phone ? [{ key: 'chats', node: <CardToolButton tone="chats" active={panel === 'whatsapp'} label="צ׳אטים" title={`צ׳אטים עם ${name}`} onClick={() => toggle('whatsapp')}><ChatsIcon className="h-[24px] w-[24px]" strokeWidth={1.8} count={unread} /></CardToolButton> }] : []),
    { key: 'task', node: <CardToolButton tone="task" active={panel === 'task'} label={tasks?.open.length ? `${tasks.open.length} מטלות פתוחות` : 'הוספת מטלה ללקוח'} onClick={() => toggle('task')}><TaskBellIcon className="h-[23px] w-[23px]" strokeWidth={1.8} count={tasks?.open.length ?? 0} /></CardToolButton> },
    ...(matchKind ? [{ key: 'matching', node: <CardToolButton tone="matching" active={panel === 'matching'} label="איתור נכסים" onClick={() => toggle('matching')}><HousePlusIcon className="h-[23px] w-[23px]" strokeWidth={1.8} count={linked.length + matched} /></CardToolButton> }] : []),
    ...(ownerSide ? [{ key: 'clientMatching', node: <ClientMatchButton leadId={lead.id} inline open={panel === 'clientMatching'} onOpenChange={open => setPanel(open ? 'clientMatching' : null)} /> }] : []),
    { key: 'rita', node: <CardToolButton tone={RITA_TONE[ritaMode as RitaMode] ?? 'rita'} active={panel === 'rita'} label="מצב טיפול אוטומטי ללקוח זה" onClick={() => toggle('rita')}><RitaAutomationIcon showPlus mode={ritaMode} scopes={[`lead:${lead.id}`]} /></CardToolButton> },
    { key: 'activity', node: <CardToolButton tone="activity" active={panel === 'activity'} label="פעילות אחרונה" onClick={() => toggle('activity')}><Activity className="h-[23px] w-[23px]" strokeWidth={1.8} /></CardToolButton> },
    ...(phone ? [{ key: 'call', node: <a href={`tel:${String(lead.phone_number ?? phone).replace(/\D/g, '')}`} aria-label={`חיוג אל ${name}`} title="חיוג" className={cardToolButtonClass('call', false)}><Phone className="h-[22px] w-[22px]" strokeWidth={1.8} /></a> }] : []),
    ...(listingsEnabled ? [{ key: 'signature', node: <CardToolButton tone="signature" active={panel === 'signature'} label="חתימה דיגיטלית" onClick={() => toggle('signature')}><SignaturePlusIcon className="h-[23px] w-[23px]" strokeWidth={1.8} count={signatures?.open.length ?? 0} /></CardToolButton> }] : []),
    { key: 'scan', node: <CardToolButton tone="scan" active={panel === 'whatsappScan'} label="סריקת וואטסאפ" onClick={() => toggle('whatsappScan')}><WhatsAppScanIcon className="h-[25px] w-[25px]" /></CardToolButton> },
  ];
  const MAX = 6;
  const overflow = tools.length > MAX;
  const shown = overflow ? tools.slice(0, MAX) : tools;
  const extra = overflow ? tools.slice(MAX) : [];
  const deleteButton = <button type="button" aria-label={`מחיקת ${name}`} title="מחיקת הלקוח" onClick={() => onDelete(lead.id)} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"><Trash2 className="h-[18px] w-[18px]" strokeWidth={1.8} /></button>;

  return <div className="space-y-3" onClick={event => event.stopPropagation()}>
    <div role="toolbar" aria-label={`פעולות עבור ${name}`} className="relative flex items-center gap-1 pt-2">
      <div className="flex min-w-0 flex-1 items-center justify-center gap-1 sm:gap-2">{shown.map(tool => <span key={tool.key} className="inline-flex">{tool.node}</span>)}</div>
      {overflow
        ? <button type="button" aria-label="פעולות נוספות" title="פעולות נוספות" aria-expanded={more} onClick={() => setMore(v => !v)} className={cn('inline-flex h-10 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted', more && 'bg-muted text-foreground')}><MoreVertical className="h-5 w-5" /></button>
        : deleteButton}
    </div>
    {overflow && more && <div role="toolbar" aria-label="פעולות נוספות" className="flex items-center justify-center gap-1 rounded-lg bg-muted/40 py-1 sm:gap-2">
      {extra.map(tool => <span key={tool.key} className="inline-flex">{tool.node}</span>)}
      {deleteButton}
    </div>}
    {panel === 'whatsapp' && <CardToolPanel tone="chats" icon={<MessageSquare className="h-[23px] w-[23px]" strokeWidth={1.8} />} title={`צ׳אטים עם ${name}`} onClose={close}>
      <div className="h-[70dvh]"><Suspense fallback={<div className="flex h-full items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}><EmbeddedClientChat embeddedLeadId={lead.id} embeddedName={name} /></Suspense></div>
    </CardToolPanel>}
    {panel === 'task' && <CardToolPanel tone="task" icon={<TaskBellIcon className="h-[23px] w-[23px]" strokeWidth={1.8} />} title={taskType ? (TASK_TYPE_NEW_TITLE[taskType] ?? 'מטלה חדשה') : tasks?.open.length ? 'מטלות' : 'מטלה חדשה'} onClose={close}><ClientTaskPanelBody leadId={lead.id} form={<TaskFormDialog inline lockLead onTypeChange={setTaskType} open onOpenChange={(v) => { if (!v) close(); }} title={`משימה חדשה: ${name}`} submitLabel="שמור משימה" initial={{ lead: clientCard }} onSubmit={saveTask} />} /></CardToolPanel>}
    {panel === 'matching' && <CardToolPanel tone="matching" icon={<HousePlusIcon className="h-[23px] w-[23px]" strokeWidth={1.8} />} title={`איתור נכסים עבור ${name}`} onClose={close}><BrokerBuyerDetails lead={lead} {...(isClientPageKind(lockedKind) ? { lockedKind } : {})} linked={<ClientLinkedProperties leadId={lead.id} kind={matchKind ?? 'buyer'} />} /></CardToolPanel>}
    {panel === 'clientMatching' && <CardToolPanel tone="matching" icon={<PersonPlusIcon className="h-[23px] w-[23px]" strokeWidth={1.8} />} title="איתור קונים ושוכרים" onClose={close}><ClientMatchInlineResults leadId={lead.id} /></CardToolPanel>}
    {panel === 'rita' && <CardToolPanel tone={RITA_TONE[ritaMode as RitaMode] ?? 'rita'} icon={<RitaAutomationIcon mode={ritaMode} scopes={[`lead:${lead.id}`]} />} title={`מצב טיפול: ${ritaMode === 'semi' ? 'חצי אוטומטי' : RITA_MODE_LABEL[ritaMode as RitaMode]}`} onClose={close}><div className="p-3"><RitaModeSelector label="מצב טיפול אוטומטי ללקוח זה" identityScopes={[`lead:${lead.id}`]} value={ritaMode} onChange={mode => void setRitaMode(lead.id, mode)} /></div></CardToolPanel>}
    {panel === 'activity' && <CardToolPanel tone="activity" icon={<Activity className="h-[23px] w-[23px]" strokeWidth={1.8} />} title="פעילות אחרונה" onClose={close}><div className="p-2"><SmartTimelineCard leadId={lead.id} title="פעילות אחרונה" /></div></CardToolPanel>}
    {panel === 'signature' && listingsEnabled && <CardToolPanel tone="signature" icon={<FileSignature className="h-[23px] w-[23px]" strokeWidth={1.8} />} title={signatureTitle ?? 'חתימה דיגיטלית'} onClose={close}><ClientSignaturePanelBody leadId={lead.id} form={<ClosingRoomDialog inline onTitleChange={setSignatureTitle} lead={lead} open onOpenChange={(v) => { if (!v) close(); }} defaultTemplate={defaultSignatureTemplate(String(lockedKind ?? lead.preferences?.lead_kind ?? lead.lead_category ?? ''))} />} /></CardToolPanel>}
    {panel === 'whatsappScan' && <CardToolPanel tone="scan" icon={<WhatsAppScanIcon className="h-[25px] w-[25px]" />} title={`סריקת וואטסאפ (${name})`} onClose={close}><ClientWhatsAppScanPanel leadId={lead.id} workspaceId={lead.workspace_owner_id} fullName={name} phone={effectiveWhatsApp(lead) || null} ritaMode={ritaMode} onRitaModeChange={mode => void setRitaMode(lead.id, mode)} onClose={close} /></CardToolPanel>}
  </div>;
}
